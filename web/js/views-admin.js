/* Admin views: payment verification queue, all orders, merchants, revenue, settings, users.
   Every action here is re-checked on the server (public.is_admin() in each function). */
(function () {
  'use strict';
  const X = window.X;
  const { esc, $, $$, icon } = X;
  const B = X.backend;
  const pay = X.paymentsService;
  const R = (X.routes = X.routes || {});
  const ui = () => X.ui;
  const fmtDT = iso => (iso ? new Date(iso).toLocaleString('en-MY', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '–');
  const TABS = [['queue', 'Payment queue'], ['orders', 'All orders'], ['merchants', 'Vendors'], ['deals', 'Deal review'], ['revenue', 'Revenue'], ['settings', 'Payment settings'], ['users', 'Users'], ['reports', 'Chat reports']];
  // which notification count belongs on which tab
  const TAB_COUNT = { queue: 'payments', merchants: 'merchants', deals: 'deals', reports: 'reports' };
  const TYPE = { student_deal: 'Student deal', merchant_promotion: 'Merchant promotion' };

  R.admin = (seg, q) => {
    const U = ui();
    U.title('Admin');
    U.setRefresh(() => U.rerender());
    const u = X.store.user();
    if (!u) { U.main.innerHTML = `<div class="container">${U.signInPrompt('Sign in', 'The admin area is for the Explora team.', '/admin')}</div>`; return; }
    if (u.role !== 'admin') {
      U.main.innerHTML = `<div class="container"><div class="card empty" style="margin-top:40px"><div class="empty-icon">${icon('shield')}</div><h1 style="font-size:26px">Admins only</h1><p>This area is for the Explora team.</p></div></div>`;
      return;
    }
    const tab = TABS.some(t => t[0] === q.get('tab')) ? q.get('tab') : 'queue';
    U.main.innerHTML = `<div class="container wide">
      <div class="page-head"><div><span class="eyebrow">Explora team</span><h1>Admin</h1></div><span id="pendingPill"></span></div>
      <nav class="segmented tabs scroll-x" aria-label="Admin sections" style="margin-bottom:20px">
        ${TABS.map(([k, l]) => `<a href="#/admin?tab=${k}" ${tab === k ? 'aria-current="page"' : ''}>${l}${TAB_COUNT[k] ? N.badge(TAB_COUNT[k]) : ''}</a>`).join('')}
      </nav>
      <div id="aSummary"></div>
      <div id="aBody">${U.loadingHTML()}</div></div>`;
    N.paint();
    N.refresh();
    const tok = U.token();
    const show = html => { if (U.alive(tok)) $('#aBody').innerHTML = html; };
    const fail = e => show(U.errorHTML(e.message));
    ({ queue, orders, merchants, deals, revenue, settings, users, reports })[tab](q, show, fail, tok);
  };

  // Reported chat messages. Admins never read chats; they see only the
  // reported text as it was when reported, plus who sent and reported it.
  async function reports(q, show, fail, tok) {
    const U = ui();
    const all = q.get('all') === '1';
    let list;
    try { list = await B.rpc('admin_list_reports', { p_open_only: !all }); } catch (e) { return fail(e); }
    if (!U.alive(tok)) return;
    show(`<div class="section-head" style="margin-top:0"><div><h2>Chat reports</h2><p>Only the reported message is shown. Admins can't open chats.</p></div>
        <div class="segmented" role="group" aria-label="Show"><a href="#/admin?tab=reports" ${all ? '' : 'aria-current="page"'}>Open</a><a href="#/admin?tab=reports&all=1" ${all ? 'aria-current="page"' : ''}>All</a></div></div>
      ${list.length ? `<div class="stack">${list.map(r => `<article class="card pad report-card">
          <div class="report-meta small muted">Reported ${esc(fmtDT(r.created_at))} by ${esc(r.reporter.name)}${r.reporter.email ? ` (${esc(r.reporter.email)})` : ''}</div>
          <blockquote class="report-body">${esc(r.body)}</blockquote>
          <p class="small"><strong>Reason:</strong> ${esc(r.reason)}</p>
          <p class="small"><strong>Sent by:</strong> ${esc(r.sender.name || 'Deleted account')}${r.sender.username ? ` @${esc(r.sender.username)}` : ''}${r.sender.email ? ` · ${esc(r.sender.email)}` : ''}
            ${r.sender_reports > 1 ? `<span class="badge badge-warn">${r.sender_reports} reports about this person</span>` : ''}</p>
          ${r.resolved_at ? `<p class="small muted">${r.action === 'deleted' ? 'Message removed' : 'Dismissed'} ${esc(fmtDT(r.resolved_at))}</p>`
            : `<div class="actions-row"><button class="btn btn-primary btn-sm" data-rep-del="${esc(r.id)}">${icon('trash', 'icon-sm')} Remove message</button>
               <button class="btn btn-ghost btn-sm" data-rep-ok="${esc(r.id)}">Dismiss</button></div>`}
        </article>`).join('')}</div>`
        : `<div class="card empty"><div class="empty-icon">${icon('check')}</div><h3>No ${all ? '' : 'open '}reports</h3><p>Reported chat messages show up here.</p></div>`}`);
    $$('[data-rep-del],[data-rep-ok]').forEach(b => b.addEventListener('click', async () => {
      const del = !!b.dataset.repDel;
      U.busy(b, true);
      try { await B.rpc('admin_resolve_report', { p_report: b.dataset.repDel || b.dataset.repOk, p_delete_message: del }); U.toast(del ? 'Message removed' : 'Report dismissed', { icon: 'check' }); N.refresh(); U.rerender(); }
      catch (e) { U.busy(b, false); U.toast(e.message, { icon: 'info' }); }
    }));
  }

  async function withPayers(list) {
    const ids = [...new Set(list.map(o => o.user_id))];
    if (!ids.length) return {};
    const rows = await B.select('profiles', { cols: 'id,email,full_name,role,student_verified', where: q => q.in('id', ids) });
    return Object.fromEntries(rows.map(r => [r.id, r]));
  }

  // ------------------------------------------------------------------
  // Verification queue: list on the left, order + receipt side by side
  // ------------------------------------------------------------------
  function queue(q, show, fail, tok) {
    pay.queue().then(async list => {
      const payers = await withPayers(list);
      if (!ui().alive(tok)) return;
      if (!list.length) { show(`<div class="card empty"><div class="empty-icon">${icon('check')}</div><h2>All caught up</h2><p>No payments are waiting for verification.</p></div>`); return; }
      const sel = list.find(o => o.id === q.get('order')) || list[0];
      show(`<div class="queue">
        <nav class="card queue-list" aria-label="Pending payments">
          <div class="small muted" style="padding:12px 14px 4px">${list.length} waiting · oldest first</div>
          ${list.map(o => `<a href="#/admin?tab=queue&order=${o.id}" class="${o.id === sel.id ? 'sel' : ''}" ${o.id === sel.id ? 'aria-current="true"' : ''}>
            <strong>${esc(o.payment_ref_code)}</strong><span>${X.fmtRM(o.amount_rm)}</span>
            <small>${esc(TYPE[o.order_type])} · ${esc(fmtDT(o.submitted_at))}</small></a>`).join('')}
        </nav>
        <div id="orderPane"></div></div>`);
      renderOrderPane(sel, payers[sel.user_id]);
    }).catch(fail);
  }

  function renderOrderPane(o, payer) {
    const U = ui();
    const box = $('#orderPane');
    const canAct = ['pending_verification', 'awaiting_payment'].includes(o.status);
    box.innerHTML = `<div class="verify">
      <section class="card pad">
        <div class="chips" style="justify-content:space-between">${U.statusChip(o.status)}<span class="small muted">${esc(TYPE[o.order_type])}</span></div>
        <div class="expect"><span>Expected amount</span><strong>${X.fmtRM(o.amount_rm)}</strong></div>
        <div class="expect"><span>Reference to find in the transfer remark</span><strong class="mono">${esc(o.payment_ref_code)}</strong></div>
        <dl class="info-list">
          <div><dt>Item</dt><dd>${esc(o.item_label)}</dd></div>
          <div><dt>Merchant</dt><dd>${esc(o.merchant_name)}</dd></div>
          <div><dt>Payer account</dt><dd>${payer ? `${esc(payer.full_name || '–')}<br><span class="small muted">${esc(payer.email)}${payer.student_verified ? ' · verified student' : ''}</span>` : '–'}</dd></div>
          <div><dt>Sender name</dt><dd>${esc(o.sender_name || '–')}</dd></div>
          <div><dt>Payer note</dt><dd>${esc(o.payer_note || '–')}</dd></div>
          <div><dt>Submitted</dt><dd>${esc(fmtDT(o.submitted_at))}</dd></div>
          <div><dt>Created</dt><dd>${esc(fmtDT(o.created_at))}</dd></div>
          ${o.rejection_reason ? `<div><dt>Last rejection</dt><dd>${esc(o.rejection_reason)}</dd></div>` : ''}
          ${o.verified_at ? `<div><dt>Verified</dt><dd>${esc(fmtDT(o.verified_at))}</dd></div>` : ''}
        </dl>
        ${canAct ? `<p class="small muted">Approve only after you see ${X.fmtRM(o.amount_rm)} with reference ${esc(o.payment_ref_code)} arrive in the account.</p>
          <div class="form-actions">
            <button class="btn btn-primary" data-approve="${o.id}">${icon('check')} Approve</button>
            <button class="btn btn-secondary" data-reject="${o.id}">Reject</button>
          </div>` : ''}
      </section>
      <section class="card pad receipt-pane" aria-label="Receipt">
        <div class="receipt-tools"><strong>Receipt</strong>
          <span><button class="icon-btn" data-zoom="-1" aria-label="Zoom out">${icon('minus')}</button><button class="icon-btn" data-zoom="0" aria-label="Fit to width">${icon('grid')}</button><button class="icon-btn" data-zoom="1" aria-label="Zoom in">${icon('plus')}</button></span></div>
        <div class="receipt-view" id="rcpt">${o.receipt_path ? U.loadingHTML('Loading receipt…') : '<p class="muted">No receipt uploaded. You can still approve if the transfer is in the account.</p>'}</div>
      </section></div>`;
    if (o.receipt_path) {
      pay.receiptUrl(o.receipt_path).then(url => {
        const v = $('#rcpt'); if (!v) return;
        if (/\.pdf$/i.test(o.receipt_path)) v.innerHTML = `<p>PDF receipt.</p><a class="btn btn-secondary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon('external')} Open PDF (link valid 10 minutes)</a>`;
        else v.innerHTML = `<img src="${esc(url)}" alt="Payment receipt for ${esc(o.payment_ref_code)}" style="width:100%" data-z="1">`;
      }).catch(e => { const v = $('#rcpt'); if (v) v.innerHTML = `<p class="muted">${esc(e.message)}</p>`; });
    }
  }

  // zoom the receipt
  document.addEventListener('click', e => {
    const z = e.target.closest('[data-zoom]');
    const img = $('#rcpt img');
    if (z && img) {
      const cur = Number(img.dataset.z);
      const next = z.dataset.zoom === '0' ? 1 : Math.min(4, Math.max(1, cur + Number(z.dataset.zoom) * 0.5));
      img.dataset.z = next; img.style.width = next * 100 + '%';
    } else if (e.target.matches && e.target.matches('#rcpt img')) {
      const nz = Number(e.target.dataset.z) > 1 ? 1 : 2;
      e.target.dataset.z = nz; e.target.style.width = nz * 100 + '%';
    }
  });

  // approve / reject (queue and orders tabs)
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-approve]');
    const r = e.target.closest('[data-reject]');
    if (!a && !r) return;
    const U = ui();
    if (a) {
      U.openDialog(`<div class="dlg-body"><div class="dlg-head"><h2>Approve this payment?</h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
        <p>This marks the order as paid and immediately delivers the voucher or activates the promotion. It can't be undone here.</p>
        <div class="form-error" role="alert" tabindex="-1" hidden></div>
        <div class="dlg-actions"><button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" id="doApprove" autofocus>${icon('check')} Approve</button></div></div>`,
      d => d.querySelector('#doApprove').addEventListener('click', async ev => {
        U.busy(ev.currentTarget, true, 'Approving…');
        try { await pay.approve(a.dataset.approve); U.closeDialog(); U.toast('Payment approved', { icon: 'check' }); N.refresh(); U.rerender(); }
        catch (err) { U.busy(ev.currentTarget, false); U.formError(d.querySelector('.dlg-body'), err.message); }
      }));
    } else {
      U.openDialog(`<form class="dlg-body" id="rejForm" novalidate><div class="dlg-head"><h2>Reject this payment</h2><button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
        <p class="small muted">The payer sees this reason and can upload a new receipt.</p>
        <div class="chips">${['Amount does not match', 'Reference missing from the transfer', 'Receipt is unclear', 'No transfer received yet'].map(t => `<button type="button" class="chip" data-reason="${esc(t)}">${esc(t)}</button>`).join('')}</div>
        <div class="field"><label for="f-reason">Reason</label><textarea id="f-reason" rows="2" maxlength="300" required></textarea><span class="err" id="e-reason"></span></div>
        <div class="form-error" role="alert" tabindex="-1" hidden></div>
        <div class="dlg-actions"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">Reject payment</button></div></form>`,
      d => {
        d.querySelectorAll('[data-reason]').forEach(c => c.addEventListener('click', () => { $('#f-reason').value = c.dataset.reason; }));
        d.querySelector('#rejForm').addEventListener('submit', async ev => {
          ev.preventDefault();
          const f = ev.target, reason = $('#f-reason').value.trim();
          if (!U.fieldErr(f, 'reason', reason.length >= 3 ? '' : 'Write a short reason.')) return;
          const btn = f.querySelector('button[type="submit"]'); U.busy(btn, true, 'Rejecting…');
          try { await pay.reject(r.dataset.reject, reason); U.closeDialog(); U.toast('Payment rejected', { icon: 'check' }); N.refresh(); U.rerender(); }
          catch (err) { U.busy(btn, false); U.formError(f, err.message); }
        });
      });
    }
  });

  // ------------------------------------------------------------------
  // All orders: search by reference, filter by status
  // ------------------------------------------------------------------
  function orders(q, show, fail, tok) {
    const status = q.get('status') || 'all', ref = q.get('ref') || '';
    pay.search({ status, ref }).then(async list => {
      const payers = await withPayers(list);
      if (!ui().alive(tok)) return;
      const U = ui();
      show(`<form class="toolbar" id="ordSearch" role="search">
          <label class="sr-only" for="f-ref">Payment reference</label><input id="f-ref" class="input" placeholder="Search reference, e.g. EXP-26-4F9K" value="${esc(ref)}">
          <label class="sr-only" for="f-st">Status</label><select id="f-st" class="select">${['all', 'awaiting_payment', 'pending_verification', 'approved', 'rejected', 'cancelled'].map(s => `<option value="${s}" ${s === status ? 'selected' : ''}>${s === 'all' ? 'All statuses' : esc(U.ORDER_STATUS[s][0])}</option>`).join('')}</select>
          <button class="btn btn-secondary btn-sm" type="submit">Search</button></form>
        ${list.length ? `<div class="table-wrap card"><table class="table"><thead><tr><th scope="col">Reference</th><th scope="col">Type</th><th scope="col">Item</th><th scope="col">Payer</th><th scope="col" class="num">Amount</th><th scope="col">Status</th><th scope="col">Created</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead><tbody>
          ${list.map(o => `<tr><td class="mono">${esc(o.payment_ref_code)}</td><td>${esc(TYPE[o.order_type])}</td><td>${esc(o.item_label)}<br><span class="small muted">${esc(o.merchant_name)}</span></td>
            <td>${esc((payers[o.user_id] || {}).email || '')}</td><td class="num">${X.fmtRM(o.amount_rm)}</td><td>${U.statusChip(o.status)}</td><td class="small">${esc(fmtDT(o.created_at))}</td>
            <td>${['pending_verification', 'awaiting_payment'].includes(o.status) ? `<button class="btn btn-secondary btn-sm" data-open-order="${o.id}">Review</button>` : ''}</td></tr>`).join('')}
          </tbody></table></div>` : `<div class="card empty"><p>No orders match.</p></div>`}
        <div id="orderPane" style="margin-top:18px"></div>`);
      $('#ordSearch').addEventListener('submit', e => {
        e.preventDefault();
        const p = new URLSearchParams({ tab: 'orders' });
        if ($('#f-ref').value.trim()) p.set('ref', $('#f-ref').value.trim());
        if ($('#f-st').value !== 'all') p.set('status', $('#f-st').value);
        U.go('#/admin?' + p);
      });
      $$('[data-open-order]').forEach(b => b.addEventListener('click', () => {
        const o = list.find(x => x.id === b.dataset.openOrder);
        renderOrderPane(o, payers[o.user_id]);
        $('#orderPane').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }));
    }).catch(fail);
  }

  // ------------------------------------------------------------------
  // Merchants
  // ------------------------------------------------------------------
  function merchants(q, show, fail, tok) {
    Promise.all([
      B.select('merchants', { where: x => x.eq('is_demo', false).order('created_at', { ascending: false }) }),
      B.select('merchant_private'),
    ]).then(async ([list, priv]) => {
      const owners = await withPayers(list.map(m => ({ user_id: m.owner_id })).filter(x => x.user_id));
      if (!ui().alive(tok)) return;
      const U = ui();
      const P = Object.fromEntries(priv.map(p => [p.merchant_id, p]));
      const MS = { pending: ['Pending review', 'st-pending'], approved: ['Approved', 'st-ok'], rejected: ['Rejected', 'st-bad'], suspended: ['Suspended', 'st-muted'] };
      const pending = list.filter(m => m.status === 'pending');
      const rest = list.filter(m => m.status !== 'pending');
      const row = m => {
        const p = P[m.id] || {}, o = owners[m.owner_id] || {};
        const place = m.place_id && X.byId[m.place_id];
        return `<article class="card order-row">
          <div><h3 class="h4">${esc(m.name)}</h3>
            <div class="small muted">${esc(X.CAT_LABEL[m.category] || m.category)} · ${esc(m.zone)}${place ? ` · directory: ${esc(place.name)}` : ''}</div>
            <div class="small" style="margin-top:6px">Contact: ${esc(p.contact_name || '–')} · ${esc(p.contact_phone || '–')}${p.business_reg_no ? ` · SSM ${esc(p.business_reg_no)}` : ''}<br>Account: ${esc(o.email || '–')}</div>
            ${m.description ? `<p class="small muted" style="margin-top:6px">${esc(m.description)}</p>` : ''}
            ${p.review_note ? `<div class="small" style="margin-top:6px"><strong>Note:</strong> ${esc(p.review_note)}</div>` : ''}</div>
          <div class="order-side">${U.statusChip(m.status, MS)}
            ${m.status === 'pending' ? `<button class="btn btn-primary btn-sm" data-m-approve="${m.id}">Approve</button><button class="btn btn-secondary btn-sm" data-m-reject="${m.id}">Reject</button>` : ''}
            ${m.status === 'approved' ? `<button class="btn btn-ghost btn-sm" data-m-status="${m.id}" data-to="suspended">Suspend</button>` : ''}
            ${m.status === 'suspended' ? `<button class="btn btn-secondary btn-sm" data-m-status="${m.id}" data-to="approved">Reinstate</button>` : ''}
          </div></article>`;
      };
      show(`<h2 class="h3">Vendor applications (${pending.length})</h2>
        <div class="stack" style="margin:10px 0 26px">${pending.length ? pending.map(row).join('') : '<p class="muted">No applications waiting.</p>'}</div>
        <h2 class="h3">All vendors (${rest.length})</h2>
        <div class="stack" style="margin-top:10px">${rest.map(row).join('') || '<p class="muted">None yet.</p>'}</div>
        <p class="small muted" style="margin-top:14px">Seeded preview listings aren't shown here. Approving a store linked to a directory place hides that place's preview deals.</p>`);
      const act = async (btn, fn, msg) => { U.busy(btn, true); try { await fn(); U.toast(msg, { icon: 'check' }); B.loadPublic().catch(() => {}); N.refresh(); U.rerender(); } catch (err) { U.busy(btn, false); U.toast(err.message, { icon: 'info' }); } };
      $$('[data-m-approve]').forEach(b => b.addEventListener('click', () => act(b, () => B.rpc('admin_review_merchant', { p_merchant_id: b.dataset.mApprove, p_approve: true, p_note: null }), 'Merchant approved')));
      $$('[data-m-status]').forEach(b => b.addEventListener('click', () => act(b, () => B.rpc('admin_set_merchant_status', { p_merchant_id: b.dataset.mStatus, p_status: b.dataset.to }), 'Merchant updated')));
      $$('[data-m-reject]').forEach(b => b.addEventListener('click', () => {
        U.openDialog(`<form class="dlg-body" id="mRej" novalidate><div class="dlg-head"><h2>Reject application</h2><button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
          <div class="field"><label for="f-note">Reason shown to the applicant</label><textarea id="f-note" rows="3" maxlength="300"></textarea><span class="err" id="e-note"></span></div>
          <div class="form-error" role="alert" tabindex="-1" hidden></div>
          <div class="dlg-actions"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">Reject</button></div></form>`,
        d => d.querySelector('#mRej').addEventListener('submit', async e => {
          e.preventDefault();
          const f = e.target, note = $('#f-note').value.trim();
          if (!U.fieldErr(f, 'note', note.length >= 3 ? '' : 'Write a short reason.')) return;
          const btn = f.querySelector('button[type="submit"]'); U.busy(btn, true);
          try { await B.rpc('admin_review_merchant', { p_merchant_id: b.dataset.mReject, p_approve: false, p_note: note }); U.closeDialog(); U.toast('Application rejected', { icon: 'check' }); N.refresh(); U.rerender(); }
          catch (err) { U.busy(btn, false); U.formError(f, err.message); }
        }));
      }));
    }).catch(fail);
  }

  // ------------------------------------------------------------------
  // Revenue
  // ------------------------------------------------------------------
  function revenue(q, show, fail) {
    B.rpc('admin_overview').then(o => {
      const users = o.users || {};
      show(`<div class="stat-row">
          <div class="stat"><span>Approved revenue</span><strong>${X.fmtRM(o.revenue_total)}</strong><small>${X.fmtRM(o.revenue_this_month)} this month</small></div>
          <div class="stat"><span>From student deals</span><strong>${X.fmtRM(o.revenue_deals)}</strong></div>
          <div class="stat"><span>From promotions</span><strong>${X.fmtRM(o.revenue_promotions)}</strong></div>
          <div class="stat"><span>Waiting for verification</span><strong>${o.pending_count}</strong><small>${X.fmtRM(o.pending_amount)} · ${o.awaiting_count} unpaid orders</small></div>
        </div>
        <div class="detail" style="margin-top:22px">
          <section class="card pad"><h2 class="h3">Approved revenue by month</h2>
            ${o.monthly.length ? `<div class="table-wrap"><table class="table"><thead><tr><th scope="col">Month</th><th scope="col" class="num">Student deals</th><th scope="col" class="num">Promotions</th><th scope="col" class="num">Total</th></tr></thead><tbody>
              ${o.monthly.map(r => `<tr><td>${esc(new Date(r.month + '-01T00:00:00').toLocaleDateString('en-MY', { month: 'long', year: 'numeric' }))}</td><td class="num">${X.fmtRM(r.deals || 0)}</td><td class="num">${X.fmtRM(r.promotions || 0)}</td><td class="num"><strong>${X.fmtRM(Number(r.deals || 0) + Number(r.promotions || 0))}</strong></td></tr>`).join('')}
              </tbody></table></div>` : '<p class="muted">No approved payments in the last 6 months.</p>'}
          </section>
          <aside class="card pad"><h2 class="h3">Platform</h2>
            <dl class="info-list">
              <div><dt>Students</dt><dd>${users.student || 0}</dd></div>
              <div><dt>Merchants</dt><dd>${users.merchant || 0}</dd></div>
              <div><dt>Admins</dt><dd>${users.admin || 0}</dd></div>
              <div><dt>Merchant applications</dt><dd>${o.merchants_pending} waiting</dd></div>
              <div><dt>Cashback owed to students</dt><dd>${X.fmtRM(o.cashback_liability)}</dd></div>
            </dl>
            <p class="small muted" style="margin-top:10px">Revenue counts approved QR transfers. Paid student vouchers include the merchant's share; settle payouts to stores outside Explora.</p>
          </aside></div>`);
    }).catch(fail);
  }

  // ------------------------------------------------------------------
  // Payment settings: QR image, recipient name, instructions, ad rates
  // ------------------------------------------------------------------
  function settings(q, show, fail) {
    B.loadSettings().then(s => {
      const U = ui();
      const qr = s.payment_qr_url || 'assets/payment-qr.png';
      show(`<form class="card pad narrow-form" id="setForm" novalidate>
        <div class="settings-qr">
          <figure><img src="${esc(qr)}" alt="Current payment QR code" id="qrNow"><figcaption class="small muted">${s.payment_qr_url ? 'Uploaded image' : 'Using the default file web/assets/payment-qr.png'}</figcaption></figure>
          <div>
            <div class="field" style="margin-top:0"><label for="f-qr">Replace the QR image</label><input id="f-qr" type="file" accept="image/png,image/jpeg,image/webp"><span class="hint">PNG, JPG or WEBP, up to 5 MB. Students see it on every checkout.</span><span class="err" id="e-qr"></span></div>
            ${s.payment_qr_url ? `<label class="check" style="margin-top:10px"><input type="checkbox" id="f-reset"> Go back to the default file</label>` : ''}
          </div>
        </div>
        <div class="field"><label for="f-rec">Recipient name shown at checkout</label><input id="f-rec" maxlength="80" value="${esc(s.recipient_name || '')}" placeholder="Name the payer's banking app will show"></div>
        <div class="field"><label for="f-ins">Payment instructions</label><textarea id="f-ins" rows="3" maxlength="600">${esc(s.payment_instructions || '')}</textarea></div>
        <div class="grid-2">
          <div class="field"><label for="f-r1">Featured banner (RM per day)</label><input id="f-r1" type="number" min="0" step="0.5" value="${esc(s.featured_banner_rate_rm)}"></div>
          <div class="field"><label for="f-r2">Sponsored card (RM per day)</label><input id="f-r2" type="number" min="0" step="0.5" value="${esc(s.sponsored_card_rate_rm)}"></div>
        </div>
        <div class="form-error" role="alert" tabindex="-1" hidden></div>
        <button class="btn btn-primary" style="margin-top:16px" type="submit">Save settings</button>
        <p class="small muted" style="margin-top:10px">Last updated ${esc(fmtDT(s.updated_at))}.</p>
      </form>`);
      const f = $('#setForm');
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const file = $('#f-qr').files[0];
        if (!U.fieldErr(f, 'qr', file ? B.checkFile(file, false) : '')) return;
        const btn = f.querySelector('button[type="submit"]'); U.busy(btn, true, 'Saving…');
        try {
          let url = s.payment_qr_url;
          if ($('#f-reset') && $('#f-reset').checked) url = null;
          if (file) {
            const path = `settings/payment-qr-${Date.now()}.${B.extFor(file)}`;
            await B.upload('public-assets', path, file);
            url = B.publicUrl('public-assets', path);
          }
          await B.rpc('admin_update_settings', {
            p_qr_url: url, p_recipient: $('#f-rec').value, p_instructions: $('#f-ins').value,
            p_banner_rate: Number($('#f-r1').value), p_card_rate: Number($('#f-r2').value),
          });
          U.toast('Payment settings saved', { icon: 'check' });
          U.rerender();
        } catch (err) { U.busy(btn, false); U.formError(f, err.message); }
      });
    }).catch(fail);
  }

  // ------------------------------------------------------------------
  // Users: find by email, change role
  // ------------------------------------------------------------------
  function users(q, show, fail) {
    const term = q.get('q') || '';
    B.select('profiles', { cols: 'id,email,full_name,role,student_verified,coin_balance,cashback_credit_rm,created_at', where: x => (term ? x.ilike('email', `%${term}%`) : x).order('created_at', { ascending: false }).limit(50) })
      .then(list => {
        const U = ui();
        const me = X.store.user();
        show(`<form class="toolbar" id="uSearch" role="search"><label class="sr-only" for="f-q">Email</label><input id="f-q" class="input" placeholder="Search by email" value="${esc(term)}"><button class="btn btn-secondary btn-sm" type="submit">Search</button></form>
          <div class="table-wrap card"><table class="table"><thead><tr><th scope="col">User</th><th scope="col">Joined</th><th scope="col" class="num">Coins</th><th scope="col" class="num">Cashback</th><th scope="col">Role</th></tr></thead><tbody>
          ${list.map(p => `<tr><td>${esc(p.full_name || '–')}${p.student_verified ? ` <span class="badge badge-ok">${icon('check', 'icon-sm')}verified</span>` : ''}<br><span class="small muted">${esc(p.email)}</span></td>
            <td class="small">${esc(X.fmtDate(p.created_at))}</td><td class="num">${p.coin_balance}</td><td class="num">${X.fmtRM(p.cashback_credit_rm)}</td>
            <td>${p.id === me.id ? '<span class="small muted">admin (you)</span>' : `<label class="sr-only" for="role-${p.id}">Role for ${esc(p.email)}</label><select class="select select-sm" id="role-${p.id}" data-role-for="${p.id}">${['student', 'merchant', 'admin'].map(r => `<option ${p.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select>`}</td></tr>`).join('')}
          </tbody></table></div>
          <p class="small muted" style="margin-top:10px">Merchant dashboards also need an approved merchant application (Merchants tab).</p>`);
        $('#uSearch').addEventListener('submit', e => { e.preventDefault(); U.go('#/admin?tab=users' + ($('#f-q').value.trim() ? '&q=' + encodeURIComponent($('#f-q').value.trim()) : '')); });
        $$('[data-role-for]').forEach(sel => sel.addEventListener('change', async () => {
          const prev = list.find(p => p.id === sel.dataset.roleFor).role;
          if (!confirm(`Change this user's role to ${sel.value}?`)) { sel.value = prev; return; }
          try { await B.rpc('admin_set_role', { p_user_id: sel.dataset.roleFor, p_role: sel.value }); U.toast('Role updated', { icon: 'check' }); list.find(p => p.id === sel.dataset.roleFor).role = sel.value; }
          catch (err) { sel.value = prev; U.toast(err.message, { icon: 'info' }); }
        }));
      }).catch(fail);
  }
  // ------------------------------------------------------------------
  // Deal review: vendors' new and changed deals wait here
  // ------------------------------------------------------------------
  const DEAL_REVIEW = { pending: ['Waiting for review', 'st-pending'], approved: ['Approved', 'st-ok'], rejected: ['Not approved', 'st-bad'] };
  function deals(q, show, fail, tok) {
    const past = q.get('show') === 'done';
    Promise.all([
      B.select('deals', { where: x => (past ? x.neq('review_status', 'pending').not('reviewed_at', 'is', null).order('reviewed_at', { ascending: false }).limit(40)
        : x.eq('review_status', 'pending').order('submitted_at', { ascending: true })).eq('is_demo', false) }),
      B.select('merchants', { cols: 'id,name,zone,category,status,place_id' }),
    ]).then(([list, ms]) => {
      if (!ui().alive(tok)) return;
      const U = ui();
      const M = Object.fromEntries(ms.map(m => [m.id, m]));
      const rows = list.filter(d => M[d.merchant_id] && (past || M[d.merchant_id].status === 'approved'));
      const money = v => (v == null ? '–' : X.fmtRM(v));
      show(`<div class="section-head" style="margin-top:0"><div><h2>Deal review</h2><p>New deals, and changes to a deal's price, cashback or terms, stay hidden from students until you approve them.</p></div>
          <div class="segmented" role="group" aria-label="Show"><a href="#/admin?tab=deals" ${past ? '' : 'aria-current="page"'}>Waiting</a><a href="#/admin?tab=deals&show=done" ${past ? 'aria-current="page"' : ''}>Recently reviewed</a></div></div>
        ${rows.length ? `<div class="stack">${rows.map(d => {
          const m = M[d.merchant_id];
          const place = m.place_id && X.byId[m.place_id];
          return `<article class="card pad deal-review" data-deal-row="${esc(d.id)}">
            <div class="deal-review-head"><div><span class="small muted">${esc(m.name)} · ${esc(m.zone)}${place ? ` · ${esc(place.name)}` : ''}</span>
              <h3 class="h4" style="margin-top:2px">${esc(d.title)}</h3></div>${U.statusChip(d.review_status, DEAL_REVIEW)}</div>
            ${d.description ? `<p class="small">${esc(d.description)}</p>` : ''}
            <dl class="info-list deal-facts">
              <div><dt>Voucher price</dt><dd>${Number(d.deal_price_rm) > 0 ? X.fmtRM(d.deal_price_rm) : 'Free'}</dd></div>
              <div><dt>Usual price</dt><dd>${money(d.original_price_rm)}</dd></div>
              <div><dt>Cashback</dt><dd>${Number(d.cashback_pct) ? `${+d.cashback_pct}%${d.cashback_cap_rm != null ? ` (max ${X.fmtRM(d.cashback_cap_rm)})` : ''}` : 'None'}</dd></div>
              <div><dt>Bonus coins</dt><dd>${d.coins_reward}</dd></div>
              <div><dt>Stock</dt><dd>${d.stock_limit || 'No limit'}</dd></div>
              <div><dt>Ends</dt><dd>${d.expires_at ? esc(X.fmtDate(d.expires_at)) : 'No end date'}</dd></div>
              <div><dt>Who can use it</dt><dd>${esc(d.eligibility || '–')}</dd></div>
              <div><dt>Terms</dt><dd>${esc(d.terms || '–')}</dd></div>
              <div><dt>${past ? 'Reviewed' : 'Submitted'}</dt><dd>${esc(fmtDT(past ? d.reviewed_at : d.submitted_at))}</dd></div>
              ${d.review_note ? `<div><dt>Note to vendor</dt><dd>${esc(d.review_note)}</dd></div>` : ''}
            </dl>
            ${past ? '' : `<div class="actions-row"><button class="btn btn-primary btn-sm" data-deal-ok="${esc(d.id)}">${icon('check', 'icon-sm')} Approve</button>
              <button class="btn btn-secondary btn-sm" data-deal-no="${esc(d.id)}">Reject</button></div>`}
          </article>`;
        }).join('')}</div>`
        : `<div class="card empty"><div class="empty-icon">${icon('check')}</div><h3>${past ? 'Nothing reviewed yet' : 'No deals waiting'}</h3><p>${past ? 'Approved and rejected deals show up here.' : 'When a vendor creates or changes a deal, it shows up here.'}</p></div>`}`);
      const done = msg => { U.toast(msg, { icon: 'check' }); B.loadPublic().catch(() => {}); N.refresh(); U.rerender(); };
      $$('[data-deal-ok]').forEach(b => b.addEventListener('click', async () => {
        U.busy(b, true);
        try { await B.rpc('admin_review_deal', { p_deal: b.dataset.dealOk, p_approve: true, p_note: null }); done('Deal approved. Students can see it now.'); }
        catch (e) { U.busy(b, false); U.toast(e.message, { icon: 'info' }); }
      }));
      $$('[data-deal-no]').forEach(b => b.addEventListener('click', () => {
        U.openDialog(`<form class="dlg-body" id="dRej" novalidate><div class="dlg-head"><h2>Reject this deal</h2><button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
          <p class="small muted">The vendor sees this note and can edit the deal to send it again.</p>
          <div class="chips">${['Add the usual price so students can see the saving', 'Terms are missing or unclear', 'This is not a student deal', 'Looks like a duplicate deal'].map(t => `<button type="button" class="chip" data-reason="${esc(t)}">${esc(t)}</button>`).join('')}</div>
          <div class="field"><label for="f-dnote">Note to the vendor</label><textarea id="f-dnote" rows="3" maxlength="300"></textarea><span class="err" id="e-dnote"></span></div>
          <div class="form-error" role="alert" tabindex="-1" hidden></div>
          <div class="dlg-actions"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">Reject deal</button></div></form>`,
        d => {
          d.querySelectorAll('[data-reason]').forEach(c => c.addEventListener('click', () => { $('#f-dnote').value = c.dataset.reason; }));
          d.querySelector('#dRej').addEventListener('submit', async e => {
            e.preventDefault();
            const f = e.target, note = $('#f-dnote').value.trim();
            if (!U.fieldErr(f, 'dnote', note.length >= 3 ? '' : 'Write a short note.')) return;
            const btn = f.querySelector('button[type="submit"]'); U.busy(btn, true);
            try { await B.rpc('admin_review_deal', { p_deal: b.dataset.dealNo, p_approve: false, p_note: note }); U.closeDialog(); done('Deal rejected. The vendor can see your note.'); }
            catch (err) { U.busy(btn, false); U.formError(f, err.message); }
          });
        });
      }));
    }).catch(fail);
  }

  // ------------------------------------------------------------------
  // Notifications for admins: a red count on the header bell, the account
  // menu and the admin tabs whenever something waits (payments to verify,
  // vendor applications, deals to review, chat reports). Checks every 20 s
  // and, where Supabase Realtime is available, the moment an order changes.
  // ------------------------------------------------------------------
  const N = X.adminNotify = {
    counts: null,
    timer: null,
    channel: null,
    debounce: null,
    isAdmin: () => !!(B.configured && X.store.user() && X.store.user().role === 'admin'),
    total: () => (N.counts ? N.counts.payments + N.counts.merchants + N.counts.deals + N.counts.reports : 0),
    get(kind) { return kind === 'total' ? N.total() : (N.counts && N.counts[kind]) || 0; },
    badge(kind) { const n = N.get(kind); return `<span class="count-pill" data-admin-count="${kind}" ${n ? '' : 'hidden'}>${n > 99 ? '99+' : n}</span>`; },
    paint() {
      const n = N.total();
      const btn = $('#adminBtn');
      if (btn) {
        btn.hidden = !N.isAdmin();
        btn.classList.toggle('has-alert', n > 0);
        btn.setAttribute('aria-label', n ? `Admin: ${n} waiting for you` : 'Admin');
        const c = $('#adminCount'); c.hidden = !n; c.textContent = n > 99 ? '99+' : n;
      }
      $$('[data-admin-count]').forEach(el => { const k = N.get(el.dataset.adminCount); el.hidden = !k; el.textContent = k > 99 ? '99+' : k; });
      const acct = $('#acctBtn'); if (acct) acct.classList.toggle('has-alert', n > 0);
      const sum = $('#aSummary');
      if (sum && N.counts) {
        const c = N.counts, parts = [];
        if (c.payments) parts.push(`<a href="#/admin?tab=queue"><strong>${c.payments}</strong> payment${c.payments === 1 ? '' : 's'} to verify</a>`);
        if (c.merchants) parts.push(`<a href="#/admin?tab=merchants"><strong>${c.merchants}</strong> vendor application${c.merchants === 1 ? '' : 's'}</a>`);
        if (c.deals) parts.push(`<a href="#/admin?tab=deals"><strong>${c.deals}</strong> deal${c.deals === 1 ? '' : 's'} to review</a>`);
        if (c.reports) parts.push(`<a href="#/admin?tab=reports"><strong>${c.reports}</strong> chat report${c.reports === 1 ? '' : 's'}</a>`);
        sum.innerHTML = parts.length || c.awaiting ? `<div class="admin-summary" role="status">${icon('bell')}<span>${parts.join(' · ') || 'Nothing needs you right now.'}${c.awaiting ? `<span class="muted"> · ${c.awaiting} order${c.awaiting === 1 ? '' : 's'} started, waiting for the student to pay</span>` : ''}</span></div>` : '';
      }
    },
    async refresh() {
      if (!N.isAdmin()) { N.counts = null; N.paint(); return; }
      let c;
      try { c = await B.rpc('admin_pending_counts'); } catch { return; } // offline or the migration isn't run yet
      const prev = N.counts;
      N.counts = c;
      N.paint();
      if (!prev) return;
      const U = ui();
      if (c.payments > prev.payments && c.latest_payment) {
        const lp = c.latest_payment;
        U.toast(`New payment to verify: ${X.fmtRM(lp.amount_rm)} for ${lp.item}`, { icon: 'bell', ms: 9000, link: { label: 'Review', href: '#/admin?tab=queue&order=' + lp.id } });
      }
      if (c.merchants > prev.merchants) U.toast('New vendor application', { icon: 'bell', ms: 9000, link: { label: 'Review', href: '#/admin?tab=merchants' } });
      if (c.deals > prev.deals) U.toast('A vendor sent a deal for review', { icon: 'bell', ms: 9000, link: { label: 'Review', href: '#/admin?tab=deals' } });
    },
    start() {
      N.stop();
      if (!N.isAdmin()) { N.paint(); return; }
      N.refresh();
      N.timer = setInterval(() => { if (!document.hidden) N.refresh(); }, 20000);
      if (B.realtime && B.sb && B.sb.channel) {
        N.channel = B.sb.channel('admin-orders')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_orders' }, () => { clearTimeout(N.debounce); N.debounce = setTimeout(N.refresh, 600); })
          .subscribe();
      }
    },
    stop() {
      clearInterval(N.timer); N.timer = null;
      if (N.channel) { try { B.sb.removeChannel(N.channel); } catch { /* already gone */ } N.channel = null; }
      if (!N.isAdmin()) N.counts = null;
    },
  };
  B.on(what => { if (what === 'auth' || what === 'ready' || what === 'profile') { if (N.isAdmin() !== !!N.timer) N.start(); else N.paint(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && N.timer) N.refresh(); });
})();
