/* Merchant views: onboarding, dashboard, deals, voucher check-in, promotions, billing, store profile. */
(function () {
  'use strict';
  const X = window.X;
  const { esc, $, $$, icon } = X;
  const B = X.backend;
  const pay = X.paymentsService;
  const R = (X.routes = X.routes || {});
  const ui = () => X.ui;
  const fmtDT = iso => new Date(iso).toLocaleString('en-MY', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const fmtD = d => new Date(d + (String(d).length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' });
  const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const num = v => (v === '' || v == null ? null : Number(v));

  const PROMO_STATUS = {
    pending_payment: ['Awaiting payment', 'st-wait'], pending_verification: ['Pending verification', 'st-pending'],
    active: ['Active', 'st-ok'], rejected: ['Payment rejected', 'st-bad'], expired: ['Ended', 'st-muted'], cancelled: ['Cancelled', 'st-muted'],
  };
  // review state of a deal, as the vendor sees it
  function dealState(d) {
    if (d.review_status === 'pending') return '<span class="status st-pending">Waiting for review</span>';
    if (d.review_status === 'rejected') return '<span class="status st-bad">Not approved</span>';
    return d.is_active ? '<span class="status st-ok">Live</span>' : '<span class="status st-muted">Paused</span>';
  }
  const TABS = [['overview', 'Overview'], ['deals', 'Deals'], ['redeem', 'Check in voucher'], ['checkin', 'Check-in QR'], ['promotions', 'Promotions'], ['billing', 'Billing'], ['profile', 'Store profile']];

  R.merchant = (seg, q) => {
    const U = ui();
    U.title('For vendors');
    U.setRefresh(() => U.rerender());
    const u = X.store.user();
    if (!u || !B.configured) {
      U.main.innerHTML = `<div class="container">${intro()}
        ${B.configured ? `<div class="vendor-landing">
          <ol class="vendor-steps">
            <li><span class="step-n">1</span><div><strong>Create your vendor account</strong><p class="small muted">Use your work email. It takes a minute.</p></div></li>
            <li><span class="step-n">2</span><div><strong>Tell us about your store</strong><p class="small muted">Name, area and a contact number. Only the Explora team sees your contact details.</p></div></li>
            <li><span class="step-n">3</span><div><strong>We verify you</strong><p class="small muted">The team checks every vendor, usually within a day.</p></div></li>
            <li><span class="step-n">4</span><div><strong>Create student deals</strong><p class="small muted">Each new deal is checked by the team before students see it.</p></div></li>
          </ol>
          <div class="card pad vendor-cta">
            <h2 class="h3">Become an Explora vendor</h2>
            <p class="small muted">Live now at Sunway Pyramid, Sunway Square, Sunway Geo Avenue and Monash. Other areas: apply and we'll add you to the waitlist.</p>
            <a class="btn btn-primary btn-block" href="#/signup?as=vendor&next=${encodeURIComponent('/merchant')}">${icon('bag')} Register as a vendor</a>
            <a class="btn btn-secondary btn-block" style="margin-top:8px" href="#/signin?next=${encodeURIComponent('/merchant')}">I already have an account</a>
          </div></div>` : U.signInPrompt('', '', '/merchant')}</div>`;
      return;
    }
    if (X.store.vendorIntent()) X.store.setVendorIntent(false);
    const m = B.merchant;
    if (!m) return renderApply(null);
    if (m.status === 'pending') {
      U.main.innerHTML = `<div class="container narrow">${intro()}<div class="card pad"><div class="chips">${U.statusChip('pending', { pending: ['Under review', 'st-pending'] })}</div>
        <h2 style="margin-top:10px">Thanks, ${esc(m.name)} is under review</h2>
        <p class="muted" style="margin-top:6px">The Explora team will check your details and may call the contact number you gave. You'll get your vendor dashboard here once you're approved, and can then create student deals.</p></div></div>`;
      return;
    }
    if (m.status === 'rejected') return renderApply(m);
    if (m.status === 'suspended') {
      U.main.innerHTML = `<div class="container narrow">${intro()}<div class="card pad"><h2>Your store is suspended</h2><p class="muted">Your deals are hidden from students. Contact the Explora team to resolve this.</p></div></div>`;
      return;
    }
    const tab = TABS.some(t => t[0] === q.get('tab')) ? q.get('tab') : 'overview';
    U.title(m.name + ' · Merchant');
    U.main.innerHTML = `<div class="container">
      <div class="page-head"><div><span class="eyebrow">Vendor dashboard</span><h1>${esc(m.name)}</h1><p>${esc(X.CAT_LABEL[m.category] || m.category)} · ${esc(m.zone)}</p></div>
        <div class="head-actions"><a class="btn btn-secondary" href="#/merchant?tab=checkin">${icon('stamp')} Show check-in QR</a><a class="btn btn-primary" href="#/merchant?tab=redeem">${icon('ticket')} Check in a voucher</a></div></div>
      <nav class="segmented tabs scroll-x" aria-label="Dashboard sections" style="margin-bottom:20px">
        ${TABS.map(([k, l]) => `<a href="#/merchant?tab=${k}" ${tab === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}
      </nav>
      <div id="mBody">${U.loadingHTML()}</div></div>`;
    const tok = U.token();
    const show = html => { if (U.alive(tok)) $('#mBody').innerHTML = html; };
    const fail = e => show(U.errorHTML(e.message));
    ({ overview, deals, redeem, checkin, promotions, billing, profile })[tab](m, show, fail, tok);
  };

  function intro() {
    return `<div class="page-head"><div><span class="eyebrow">For vendors</span><h1>Reach Monash students near your store</h1>
      <p>List student deals, check in vouchers at the counter, and buy featured spots on Explora.</p></div></div>`;
  }

  // ------------------------------------------------------------------
  // Apply / re-apply
  // ------------------------------------------------------------------
  function renderApply(prev) {
    const U = ui();
    const placeOpts = X.places.filter(p => !p.soon).map(p => `<option value="${esc(p.name)} · ${esc(p.area)}"></option>`).join('');
    const WAIT = 'Bandar Sunway';
    const zones = [...X.LIVE_AREAS.map(a => [a, a]), [WAIT, 'Elsewhere in Sunway (waitlist)']];
    const prevPlace = prev && prev.place_id && X.byId[prev.place_id];
    U.main.innerHTML = `<div class="container narrow">${intro()}
      ${prev ? `<div class="note note-bad" style="margin-bottom:16px">${icon('info')}<span id="rejNote">Your last application was not approved.</span></div>` : ''}
      <form class="card pad" id="applyForm" novalidate>
        <h2 class="h3">${prev ? 'Apply again' : 'Register your store'}</h2>
        <p class="small muted">Explora is live at Sunway Pyramid, Sunway Square, Sunway Geo Avenue and Monash. Stores elsewhere can join the waitlist.</p>
        <div class="field"><label for="f-name">Store name</label><input id="f-name" maxlength="80" required value="${esc(prev ? prev.name : '')}"><span class="err" id="e-name"></span></div>
        <div class="field"><label for="f-place">Find your store in our directory <span class="muted">(optional)</span></label>
          <input id="f-place" list="placeList" autocomplete="off" placeholder="Start typing the store name" value="${prevPlace ? esc(prevPlace.name + ' · ' + prevPlace.area) : ''}"><datalist id="placeList">${placeOpts}</datalist>
          <span class="hint">Linking your listing shows your deals on your place page and the map.</span><span class="err" id="e-place"></span></div>
        <div class="grid-2">
          <div class="field"><label for="f-cat">Category</label><select id="f-cat" class="select">${Object.entries(X.CAT_LABEL).map(([k, l]) => `<option value="${k}" ${prev && prev.category === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          <div class="field"><label for="f-zone">Area</label><select id="f-zone" class="select">${zones.map(([v, l]) => `<option value="${esc(v)}" ${prev && prev.zone === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        </div>
        <div class="field"><label for="f-addr">Address</label><input id="f-addr" maxlength="200" value="${esc(prev ? prev.address : '')}"></div>
        <div class="field"><label for="f-desc">Short description</label><textarea id="f-desc" maxlength="600" rows="3">${esc(prev ? prev.description : '')}</textarea></div>
        <h3 class="h4" style="margin-top:20px">Contact for verification</h3>
        <p class="small muted">Only the Explora team sees these.</p>
        <div class="grid-2">
          <div class="field"><label for="f-cname">Contact name</label><input id="f-cname" maxlength="80" required autocomplete="name"><span class="err" id="e-cname"></span></div>
          <div class="field"><label for="f-phone">Phone</label><input id="f-phone" maxlength="30" required type="tel" autocomplete="tel" placeholder="+60 12-345 6789"><span class="err" id="e-phone"></span></div>
        </div>
        <div class="field"><label for="f-reg">SSM registration number <span class="muted">(optional)</span></label><input id="f-reg" maxlength="40"></div>
        <div class="form-error" role="alert" tabindex="-1" hidden></div>
        <button class="btn btn-primary" style="margin-top:18px" type="submit">Submit application</button>
      </form></div>`;
    if (prev) B.select('merchant_private', { where: q => q.eq('merchant_id', prev.id) }).then(r => {
      if (r[0]) {
        if (r[0].review_note) $('#rejNote').innerHTML = `<strong>Not approved:</strong> ${esc(r[0].review_note)}`;
        $('#f-cname').value = r[0].contact_name; $('#f-phone').value = r[0].contact_phone; $('#f-reg').value = r[0].business_reg_no;
      }
    }).catch(() => {});
    const placeInput = $('#f-place');
    placeInput.addEventListener('change', () => {
      const p = placeFromInput(placeInput.value);
      if (p) { $('#f-cat').value = p.cat; $('#f-zone').value = X.LIVE_AREAS.includes(p.area) ? p.area : WAIT; if (!$('#f-name').value) $('#f-name').value = p.name; if (!$('#f-addr').value) $('#f-addr').value = p.unit ? `${p.area}, unit ${p.unit}` : (p.address || p.area); }
    });
    $('#applyForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      const p = placeFromInput(placeInput.value);
      let ok = U.fieldErr(f, 'name', $('#f-name').value.trim().length >= 2 ? '' : 'Enter your store name.');
      ok = U.fieldErr(f, 'place', !placeInput.value.trim() || p ? '' : 'Pick a store from the list, or leave this empty.') && ok;
      ok = U.fieldErr(f, 'cname', $('#f-cname').value.trim().length >= 2 ? '' : 'Enter a contact name.') && ok;
      ok = U.fieldErr(f, 'phone', /^[+\d][\d\s-]{5,}$/.test($('#f-phone').value.trim()) ? '' : 'Enter a phone number.') && ok;
      if (!ok) { f.querySelector('[aria-invalid="true"]').focus(); return; }
      const btn = f.querySelector('button[type="submit"]'); U.busy(btn, true, 'Submitting…');
      try {
        await B.rpc('request_merchant', {
          p_name: $('#f-name').value.trim(), p_category: $('#f-cat').value, p_zone: $('#f-zone').value,
          p_place_id: p ? p.id : null, p_walk_time_mins: p ? p.walk : null,
          p_description: $('#f-desc').value, p_address: $('#f-addr').value,
          p_contact_name: $('#f-cname').value, p_contact_phone: $('#f-phone').value, p_business_reg_no: $('#f-reg').value,
        });
        await B.refreshMerchant();
        X.store.setVendorIntent(false);
        U.toast('Application sent', { icon: 'check' });
        U.rerender();
      } catch (err) { U.busy(btn, false); U.formError(f, err.message); }
    });
  }
  function placeFromInput(v) {
    v = v.trim();
    if (!v) return null;
    return X.places.find(p => `${p.name} · ${p.area}` === v) || null;
  }

  // ------------------------------------------------------------------
  // Overview
  // ------------------------------------------------------------------
  function overview(m, show, fail) {
    Promise.all([B.rpc('merchant_stats'), B.select('promotions', { where: q => q.eq('merchant_id', m.id) })]).then(([s, promos]) => {
      const t = s.deals.reduce((a, d) => ({ paid: a.paid + d.orders_paid, rev: a.rev + Number(d.revenue_rm), vou: a.vou + d.vouchers, red: a.red + d.redeemed, cb: a.cb + Number(d.cashback_rm) }), { paid: 0, rev: 0, vou: 0, red: 0, cb: 0 });
      const imp = promos.reduce((a, p) => a + p.impressions, 0), clk = promos.reduce((a, p) => a + p.clicks, 0);
      show(`<div class="stat-row">
          <div class="stat"><span>Vouchers issued</span><strong>${t.vou}</strong></div>
          <div class="stat"><span>Redeemed at your counter</span><strong>${t.red}</strong></div>
          <div class="stat"><span>Paid voucher sales</span><strong>${X.fmtRM(t.rev)}</strong><small>${t.paid} orders</small></div>
          <div class="stat"><span>Promotion views / clicks</span><strong>${imp} / ${clk}</strong><small>${imp ? ((clk / imp) * 100).toFixed(1) + '% click rate' : 'No views yet'}</small></div>
        </div>
        <div class="detail" style="margin-top:22px">
          <section class="card pad"><h2 class="h3">Deals</h2>
            ${s.deals.length ? `<div class="table-wrap"><table class="table"><thead><tr><th scope="col">Deal</th><th scope="col">Status</th><th scope="col" class="num">Issued</th><th scope="col" class="num">Redeemed</th><th scope="col" class="num">Sales</th></tr></thead><tbody>
              ${s.deals.map(d => `<tr><td>${esc(d.title)}</td><td>${dealState(d)}</td><td class="num">${d.vouchers}</td><td class="num">${d.redeemed}</td><td class="num">${X.fmtRM(d.revenue_rm)}</td></tr>`).join('')}
              </tbody></table></div>` : `<p class="muted">No deals yet. <a class="link" href="#/merchant?tab=deals">Create your first deal</a>.</p>`}
          </section>
          <aside class="card pad"><h2 class="h3">Recent check-ins</h2>
            ${s.recent_redemptions.length ? s.recent_redemptions.map(r => `<div class="txn"><span>${esc(r.deal_title)}<br><span class="small muted">${esc(fmtDT(r.redeemed_at))}</span></span><span class="small">${r.bill_rm ? 'Bill ' + X.fmtRM(r.bill_rm) : ''}</span></div>`).join('')
              : '<p class="small muted">Vouchers you check in appear here.</p>'}
            <p class="small muted" style="margin-top:10px">Sales are paid voucher orders approved by the Explora team. Payouts to your store are arranged with the team separately.</p>
          </aside>
        </div>`);
    }).catch(fail);
  }

  // ------------------------------------------------------------------
  // Deals: list + create/edit
  // ------------------------------------------------------------------
  function deals(m, show, fail) {
    B.select('deals', { where: q => q.eq('merchant_id', m.id).order('created_at', { ascending: false }) }).then(list => {
      const waiting = list.filter(d => d.review_status === 'pending').length, rejected = list.filter(d => d.review_status === 'rejected').length;
      show(`<div class="section-head" style="margin-top:0"><div><h2>Your deals</h2><p>Paid vouchers are bought by QR transfer; set the price to 0 for a free voucher. The Explora team checks each new deal before students see it.</p></div>
          <button class="btn btn-primary" data-deal-new>${icon('plus')} New deal</button></div>
        ${waiting || rejected ? `<div class="note ${rejected ? 'note-bad' : ''}" style="margin-bottom:14px">${icon('info')}<span>${waiting ? `${waiting} deal${waiting === 1 ? ' is' : 's are'} waiting for review.` : ''}${rejected ? ` ${rejected} deal${rejected === 1 ? ' was' : 's were'} not approved: read the note, edit and save to send it again.` : ''}</span></div>` : ''}
        ${list.length ? `<div class="stack">${list.map(d => `<article class="card order-row">
            <div><h3 class="h4">${esc(d.title)}</h3>
              <div class="small muted">${Number(d.deal_price_rm) > 0 ? X.fmtRM(d.deal_price_rm) : 'Free'}${Number(d.cashback_pct) ? ` · ${+d.cashback_pct}% cashback` : ''}${d.coins_reward ? ` · +${d.coins_reward} coins` : ''}${d.stock_limit ? ` · limit ${d.stock_limit}` : ''} · ${d.expires_at ? 'until ' + X.fmtDate(d.expires_at) : 'no end date'}</div>
              ${d.review_status === 'rejected' && d.review_note ? `<div class="small" style="margin-top:6px;color:var(--bad)"><strong>Explora team:</strong> ${esc(d.review_note)}</div>` : ''}
              ${d.review_status === 'pending' ? '<div class="small muted" style="margin-top:6px">Students will see this deal once the Explora team approves it.</div>' : ''}</div>
            <div class="order-side">${dealState(d)}
              ${d.review_status === 'approved' ? `<a class="btn btn-ghost btn-sm" href="#/deal/${d.id}">View</a>` : ''}
              <button class="btn btn-secondary btn-sm" data-deal-edit="${d.id}">${d.review_status === 'rejected' ? 'Edit and resend' : 'Edit'}</button></div>
          </article>`).join('')}</div>` : `<div class="card empty"><div class="empty-icon">${icon('tag')}</div><h3>No deals yet</h3><p>Create a deal. Once the Explora team approves it, it appears on the Student Deals page.</p></div>`}`);
      $('[data-deal-new]').addEventListener('click', () => dealForm(m, null));
      $$('[data-deal-edit]').forEach(b => b.addEventListener('click', () => dealForm(m, list.find(d => d.id === b.dataset.dealEdit))));
    }).catch(fail);
  }
  function dealForm(m, d) {
    const U = ui();
    const v = (k, def = '') => (d && d[k] != null ? d[k] : def);
    U.openDialog(`<form class="dlg-body" id="dealForm" novalidate>
      <div class="dlg-head"><h2>${d ? 'Edit deal' : 'New deal'}</h2><button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
      <div class="field"><label for="f-title">Title</label><input id="f-title" maxlength="90" required value="${esc(v('title'))}" placeholder="e.g. RM10 lunch set (worth RM14)"><span class="err" id="e-title"></span></div>
      <div class="field"><label for="f-desc">Description</label><textarea id="f-desc" rows="2" maxlength="800">${esc(v('description'))}</textarea></div>
      <div class="grid-2">
        <div class="field"><label for="f-price">Voucher price (RM)</label><input id="f-price" type="number" min="0" max="2000" step="0.01" inputmode="decimal" value="${esc(v('deal_price_rm', 0))}"><span class="hint">0 = free voucher</span><span class="err" id="e-price"></span></div>
        <div class="field"><label for="f-orig">Usual price (RM, optional)</label><input id="f-orig" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(v('original_price_rm'))}"><span class="err" id="e-orig"></span></div>
        <div class="field"><label for="f-cb">Cashback (%)</label><input id="f-cb" type="number" min="0" max="50" step="0.5" value="${esc(v('cashback_pct', 0))}"><span class="hint">You fund it; 0 for none</span><span class="err" id="e-cb"></span></div>
        <div class="field"><label for="f-cap">Cashback cap (RM, optional)</label><input id="f-cap" type="number" min="0" step="0.01" value="${esc(v('cashback_cap_rm'))}"><span class="err" id="e-cap"></span></div>
        <div class="field"><label for="f-coins">Bonus coins</label><input id="f-coins" type="number" min="0" max="100" step="1" value="${esc(v('coins_reward', 10))}"><span class="err" id="e-coins"></span></div>
        <div class="field"><label for="f-stock">Stock limit (optional)</label><input id="f-stock" type="number" min="1" step="1" value="${esc(v('stock_limit'))}"><span class="err" id="e-stock"></span></div>
      </div>
      <div class="field"><label for="f-exp">Ends on (optional)</label><input id="f-exp" type="date" min="${today()}" value="${d && d.expires_at ? d.expires_at.slice(0, 10) : ''}"><span class="err" id="e-exp"></span></div>
      <div class="field"><label for="f-elig">Who can use it</label><input id="f-elig" maxlength="200" value="${esc(v('eligibility', 'Monash University Malaysia students'))}"></div>
      <div class="field"><label for="f-terms">Terms</label><textarea id="f-terms" rows="2" maxlength="800" placeholder="e.g. Dine-in only. One per visit.">${esc(v('terms'))}</textarea></div>
      <label class="check"><input type="checkbox" id="f-active" ${!d || d.is_active ? 'checked' : ''}> Live (students can see and get it once approved)</label>
      <p class="small muted" style="margin-top:8px">${icon('shield', 'icon-sm')} ${d ? 'Changes to the title, description, prices, cashback, coins or terms are checked by the Explora team again before students see them. Pausing, stock and end date take effect straight away.' : 'The Explora team checks new deals before students see them, usually within a day.'}</p>
      <div class="form-error" role="alert" tabindex="-1" hidden></div>
      <div class="dlg-actions"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">${d ? 'Save changes' : 'Create deal'}</button></div>
    </form>`, dlg => dlg.querySelector('#dealForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      const row = {
        title: $('#f-title', f).value.trim(), description: $('#f-desc', f).value.trim(),
        deal_price_rm: num($('#f-price', f).value) || 0, original_price_rm: num($('#f-orig', f).value),
        cashback_pct: num($('#f-cb', f).value) || 0, cashback_cap_rm: num($('#f-cap', f).value),
        coins_reward: num($('#f-coins', f).value) || 0, stock_limit: num($('#f-stock', f).value),
        expires_at: $('#f-exp', f).value ? $('#f-exp', f).value + 'T23:59:59+08:00' : null,
        eligibility: $('#f-elig', f).value.trim(), terms: $('#f-terms', f).value.trim(), is_active: $('#f-active', f).checked,
      };
      let ok = U.fieldErr(f, 'title', row.title.length >= 3 ? '' : 'Write a title (at least 3 characters).');
      ok = U.fieldErr(f, 'price', row.deal_price_rm >= 0 && row.deal_price_rm <= 2000 ? '' : 'Between RM0 and RM2000.') && ok;
      ok = U.fieldErr(f, 'orig', row.original_price_rm == null || row.original_price_rm >= row.deal_price_rm ? '' : 'Must be at least the voucher price.') && ok;
      ok = U.fieldErr(f, 'cb', row.cashback_pct >= 0 && row.cashback_pct <= 50 ? '' : 'Between 0 and 50%.') && ok;
      ok = U.fieldErr(f, 'coins', Number.isInteger(row.coins_reward) && row.coins_reward >= 0 && row.coins_reward <= 100 ? '' : 'Whole number from 0 to 100.') && ok;
      ok = U.fieldErr(f, 'stock', row.stock_limit == null || (Number.isInteger(row.stock_limit) && row.stock_limit > 0) ? '' : 'Whole number above 0, or empty.') && ok;
      if (!ok) { f.querySelector('[aria-invalid="true"]').focus(); return; }
      const btn = f.querySelector('button[type="submit"]'); U.busy(btn, true, 'Saving…');
      try {
        const { error } = d ? await B.sb.from('deals').update(row).eq('id', d.id) : await B.sb.from('deals').insert({ ...row, merchant_id: m.id });
        if (error) throw new Error(B.friendly(error));
        U.closeDialog();
        const { data: now } = await B.sb.from('deals').select('review_status').eq('merchant_id', m.id).order('updated_at', { ascending: false }).limit(1);
        const waiting = now && now[0] && now[0].review_status === 'pending';
        U.toast(waiting ? 'Saved and sent to the Explora team for review' : 'Deal saved', { icon: 'check' });
        B.loadPublic().catch(() => {});
        U.rerender();
      } catch (err) { U.busy(btn, false); U.formError(f, err.message); }
    }));
  }

  // ------------------------------------------------------------------
  // Voucher check-in: scan the QR or type the code
  // ------------------------------------------------------------------
  function redeem(m, show) {
    const canScan = X.qrscan.supported();
    show(`<div class="detail" style="margin-top:0">
      <section class="card pad">
        <h2 class="h3">Check in a student's voucher</h2>
        <p class="small muted">Ask the student to open the voucher in their Explora Wallet. Scan its QR code or type the 8-character code.</p>
        ${canScan ? `<button class="btn btn-secondary" id="scanBtn" style="margin-top:12px">${icon('search')} Scan QR with camera</button>` : `<p class="small muted" style="margin-top:8px">This browser can't scan QR codes. Type the code instead.</p>`}
        <form id="codeForm" novalidate style="margin-top:12px">
          <div class="field"><label for="f-code">Voucher code</label><input id="f-code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-EFGH" maxlength="120"><span class="err" id="e-code"></span></div>
          <button class="btn btn-primary" style="margin-top:12px" type="submit">Check voucher</button>
        </form>
      </section>
      <section class="card pad" id="vResult" aria-live="polite"><p class="muted">The voucher details appear here.</p></section>
    </div>`);
    const f = $('#codeForm');
    f.addEventListener('submit', e => { e.preventDefault(); const c = $('#f-code').value.trim(); if (!ui().fieldErr(f, 'code', c.length >= 6 ? '' : 'Enter the voucher code.')) return; lookup(c); });
    if (canScan) $('#scanBtn').addEventListener('click', openScanner);
  }
  async function lookup(code) {
    const U = ui();
    const box = $('#vResult');
    box.innerHTML = U.loadingHTML('Checking…');
    try {
      const v = await B.rpc('merchant_lookup_voucher', { p_code: code });
      const active = v.status === 'active';
      box.innerHTML = `<h2 class="h3">${esc(v.deal_title)}</h2>
        <div class="chips" style="margin:8px 0">${U.statusChip(v.status, { active: ['Valid', 'st-ok'], redeemed: ['Already used', 'st-bad'], expired: ['Expired', 'st-bad'] })}
          ${v.student_verified ? `<span class="badge badge-ok">${icon('check', 'icon-sm')}Verified Monash student</span>` : '<span class="badge badge-muted">Student not verified</span>'}</div>
        <dl class="info-list">
          <div><dt>Student</dt><dd>${esc(v.student_first_name)}</dd></div>
          <div><dt>Code</dt><dd>${esc(v.code.slice(0, 4) + '-' + v.code.slice(4))}</dd></div>
          <div><dt>Issued</dt><dd>${esc(fmtDT(v.created_at))}</dd></div>
          ${v.redeemed_at ? `<div><dt>Used</dt><dd>${esc(fmtDT(v.redeemed_at))}</dd></div>` : ''}
          ${Number(v.cashback_pct) ? `<div><dt>Cashback</dt><dd>${+v.cashback_pct}%${v.cashback_cap_rm != null ? ` (max ${X.fmtRM(v.cashback_cap_rm)})` : ''}, paid to the student's Explora wallet</dd></div>` : ''}
        </dl>
        ${active ? `<form id="redeemForm" novalidate>
          ${Number(v.cashback_pct) ? `<div class="field"><label for="f-bill">Bill amount (RM)${Number(v.deal_price_rm) > 0 ? ' <span class="muted">(optional)</span>' : ''}</label><input id="f-bill" type="number" min="0.01" max="5000" step="0.01" inputmode="decimal"><span class="hint">Cashback is worked out from this.</span><span class="err" id="e-bill"></span></div>` : ''}
          <div class="form-error" role="alert" tabindex="-1" hidden></div>
          <button class="btn btn-primary" style="margin-top:14px" type="submit">${icon('check')} Confirm redemption</button>
        </form>` : ''}`;
      const rf = $('#redeemForm');
      if (rf) rf.addEventListener('submit', async e => {
        e.preventDefault();
        const billEl = $('#f-bill');
        const bill = billEl && billEl.value ? Number(billEl.value) : null;
        if (billEl && !U.fieldErr(rf, 'bill', bill == null ? (Number(v.deal_price_rm) > 0 ? '' : 'Enter the bill amount for the cashback.') : bill > 0 && bill <= 5000 ? '' : 'Between RM0.01 and RM5000.')) return;
        const btn = rf.querySelector('button'); U.busy(btn, true, 'Redeeming…');
        try {
          const r = await B.rpc('merchant_redeem_voucher', { p_code: code, p_bill_rm: bill });
          box.innerHTML = `<div class="note note-ok">${icon('check')}<span><strong>Redeemed.</strong> ${esc(r.deal_title)}${Number(r.cashback_rm) ? ` · ${X.fmtRM(r.cashback_rm)} cashback credited to the student` : ''}.</span></div>
            <button class="btn btn-secondary" style="margin-top:12px" id="nextV">Check another voucher</button>`;
          $('#nextV').addEventListener('click', () => { box.innerHTML = '<p class="muted">The voucher details appear here.</p>'; $('#f-code').value = ''; $('#f-code').focus(); });
          U.toast('Voucher redeemed', { icon: 'check' });
        } catch (err) { U.busy(btn, false); U.formError(rf, err.message); }
      });
    } catch (err) {
      box.innerHTML = `<div class="note note-bad">${icon('info')}<span>${esc(err.message)}</span></div>`;
    }
  }
  function openScanner() {
    X.qrscan.open({
      title: 'Scan voucher QR',
      hint: "Point the camera at the QR code on the student's phone.",
      match: /^EXPLORA-V:/i,
      wrongText: "That isn't an Explora voucher QR. Ask the student to open the voucher in their Wallet.",
      onResult: text => { $('#f-code').value = 'QR scanned'; lookup(text); },
    });
  }

  // ------------------------------------------------------------------
  // Check-in QR: the student scans it for a Passport stamp (+ cashback)
  // ------------------------------------------------------------------
  function qrSvg(text, alt) {
    const qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true, alt });
  }
  function checkin(m, show, fail, tok) {
    const U = ui();
    B.rpc('merchant_recent_checkins').then(stats => {
      const pct = Number(m.checkin_cashback_pct || 0);
      show(`<div class="detail" style="margin-top:0">
        <section class="card pad" id="ciMain">
          <h2 class="h3">Show a check-in QR</h2>
          <p class="small muted">When a student pays at your counter, create a code and let them scan it in Explora. They get a Passport stamp and 10 coins${pct ? `, plus ${pct}% cashback on the bill you enter` : ''}. Each code works once and expires after 10 minutes.</p>
          <form id="ciForm" novalidate style="margin-top:12px">
            <div class="field"><label for="f-cibill">Bill amount (RM) <span class="muted">(optional${pct ? ', needed for cashback' : ''})</span></label>
              <input id="f-cibill" type="number" min="0.01" max="5000" step="0.01" inputmode="decimal" placeholder="e.g. 18.50"><span class="err" id="e-cibill"></span></div>
            <div class="form-error" role="alert" tabindex="-1" hidden></div>
            <button class="btn btn-primary" style="margin-top:12px" type="submit">${icon('stamp')} Create check-in QR</button>
          </form>
        </section>
        <aside class="stack">
          <section class="card pad">
            <h2 class="h3">Check-in rewards</h2>
            <p class="small muted">Optional cashback on check-ins, recorded in the student's Explora wallet. Explora limits it to RM20 per check-in.</p>
            <form id="ciSet" novalidate>
              <div class="grid-2">
                <div class="field"><label for="f-cipct">Cashback %</label><input id="f-cipct" type="number" min="0" max="30" step="0.5" value="${pct}"><span class="err" id="e-cipct"></span></div>
                <div class="field"><label for="f-cicap">Max per check-in (RM)</label><input id="f-cicap" type="number" min="0" max="20" step="0.5" value="${m.checkin_cashback_cap_rm ?? ''}" placeholder="RM20"><span class="err" id="e-cicap"></span></div>
              </div>
              <div class="form-error" role="alert" tabindex="-1" hidden></div>
              <button class="btn btn-secondary btn-sm" style="margin-top:12px" type="submit">Save</button>
            </form>
          </section>
          <section class="card pad">
            <h2 class="h3">Check-ins</h2>
            <div class="stat-row" style="margin:10px 0">
              <div class="stat"><span>Today</span><strong>${stats.today}</strong></div>
              <div class="stat"><span>All time</span><strong>${stats.total}</strong></div>
              <div class="stat"><span>Cashback</span><strong>${X.fmtRM(stats.cashback_rm)}</strong></div>
            </div>
            ${stats.recent.length ? stats.recent.map(r => `<div class="txn"><span>${esc(r.student_first_name)}${r.bill_rm != null ? ` · bill ${X.fmtRM(r.bill_rm)}` : ''}<br><span class="small muted">${esc(fmtDT(r.claimed_at))}</span></span><span class="amt">${Number(r.cashback_rm) ? '+' + X.fmtRM(r.cashback_rm) : ''}</span></div>`).join('') : '<p class="small muted">No check-ins yet.</p>'}
          </section>
        </aside></div>`);
      const f = $('#ciForm');
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const v = $('#f-cibill').value.trim();
        const bill = v ? Number(v) : null;
        if (!U.fieldErr(f, 'cibill', bill == null || (bill > 0 && bill <= 5000) ? '' : 'Between RM0.01 and RM5000, or leave it empty.')) return;
        const btn = f.querySelector('button'); U.busy(btn, true, 'Creating…');
        try { showCode(await B.rpc('merchant_create_checkin', { p_bill_rm: bill }), tok); }
        catch (err) { U.busy(btn, false); U.formError(f, err.message); }
      });
      const sf = $('#ciSet');
      sf.addEventListener('submit', async e => {
        e.preventDefault();
        const p = Number($('#f-cipct').value || 0), capV = $('#f-cicap').value.trim(), cap = capV === '' ? null : Number(capV);
        let ok = U.fieldErr(sf, 'cipct', p >= 0 && p <= 30 ? '' : 'Between 0 and 30.');
        ok = U.fieldErr(sf, 'cicap', cap == null || (cap >= 0 && cap <= 20) ? '' : 'Between RM0 and RM20.') && ok;
        if (!ok) return;
        const btn = sf.querySelector('button'); U.busy(btn, true, 'Saving…');
        const r = await B.sb.from('merchants').update({ checkin_cashback_pct: p, checkin_cashback_cap_rm: cap }).eq('id', m.id);
        if (r.error) { U.busy(btn, false); U.formError(sf, B.friendly(r.error)); return; }
        await B.refreshMerchant();
        U.toast('Check-in rewards saved', { icon: 'check' });
        U.rerender();
      });
    }).catch(fail);
  }
  function showCode(c, tok) {
    const U = ui();
    const box = $('#ciMain');
    const end = new Date(c.expires_at).getTime();
    box.innerHTML = `<div class="ci-card">
      <div class="dlg-head" style="margin:0"><h2 class="h3">Ask the student to scan</h2>${U.statusChip('wait', { wait: ['Waiting', 'st-pending'] })}</div>
      <div class="qr-box">${qrSvg(X.checkinLink(c.token), 'Check-in QR code')}</div>
      <p class="small muted" style="text-align:center">Or type this code in Explora → Scan:</p>
      <div class="code" style="justify-content:center">${esc(c.code)}</div>
      <p class="small" style="text-align:center">${c.bill_rm != null ? `Bill ${X.fmtRM(c.bill_rm)}` : 'No bill entered'}${Number(c.cashback_rm) ? ` · ${X.fmtRM(c.cashback_rm)} cashback` : ''} · +${c.coins} coins · <span id="ciLeft"></span></p>
      <div class="dlg-actions" style="justify-content:center"><button class="btn btn-ghost btn-sm" id="ciCancel">Cancel code</button></div>
    </div>`;
    let stopped = false;
    const finish = html => { stopped = true; clearInterval(t1); clearTimeout(t2); box.innerHTML = html + `<button class="btn btn-primary" style="margin-top:14px" id="ciNext">${icon('stamp')} Next customer</button>`; $('#ciNext').addEventListener('click', () => U.rerender()); };
    const t1 = setInterval(() => {
      const s = Math.max(0, Math.round((end - Date.now()) / 1000));
      const el = $('#ciLeft'); if (el) el.textContent = `expires in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }, 1000);
    let t2;
    const poll = async () => {
      if (stopped || !U.alive(tok)) return;
      try {
        const st = await B.rpc('merchant_checkin_status', { p_id: c.id });
        if (st.claimed) return finish(`<div class="note note-ok">${icon('check')}<span><strong>${esc(st.student_first_name)} checked in.</strong> ${st.student_verified ? 'Verified Monash student. ' : ''}${Number(st.cashback_rm) ? X.fmtRM(st.cashback_rm) + ' cashback credited.' : 'Passport stamp given.'}</span></div>`);
        if (st.expired) return finish(`<div class="note">${icon('clock')}<span>This code expired before it was used.</span></div>`);
      } catch { /* try again */ }
      t2 = setTimeout(poll, 2500);
    };
    t2 = setTimeout(poll, 2500);
    U.onLeave = () => { stopped = true; clearInterval(t1); clearTimeout(t2); };
    $('#ciCancel').addEventListener('click', async () => {
      try { await B.rpc('merchant_cancel_checkin', { p_id: c.id }); } catch { /* expired anyway */ }
      finish(`<div class="note">${icon('info')}<span>Code cancelled.</span></div>`);
    });
  }

  // ------------------------------------------------------------------
  // Promotions
  // ------------------------------------------------------------------
  function promotions(m, show, fail) {
    Promise.all([
      B.select('promotions', { where: q => q.eq('merchant_id', m.id).order('created_at', { ascending: false }) }),
      B.select('deals', { where: q => q.eq('merchant_id', m.id).eq('is_active', true) }),
      pay.listMyOrders(),
      B.loadSettings(),
    ]).then(([promos, myDeals, orders, s]) => {
      const U = ui();
      const orderFor = id => orders.find(o => o.order_type === 'merchant_promotion' && o.reference_id === id);
      const t = today();
      show(`<div class="detail" style="margin-top:0">
        <div>
          <div class="section-head" style="margin-top:0"><div><h2>Campaigns</h2><p>Views and clicks are counted on the Explore page.</p></div></div>
          ${promos.length ? `<div class="stack">${promos.map(p => {
            const o = orderFor(p.id);
            const st = p.status === 'active' && p.end_date < t ? 'expired' : p.status;
            return `<article class="card order-row">
              <div><div class="small muted">${p.placement_type === 'featured_banner' ? 'Featured banner' : 'Sponsored card'} · ${fmtD(p.start_date)} – ${fmtD(p.end_date)}</div>
                <h3 class="h4">${esc(p.headline)}</h3>
                <div class="small">${X.fmtRM(p.fee_rm)} · ${p.impressions} views · ${p.clicks} clicks${p.impressions ? ` · ${((p.clicks / p.impressions) * 100).toFixed(1)}% click rate` : ''}</div></div>
              <div class="order-side">${U.statusChip(st, PROMO_STATUS)}
                ${o && ['awaiting_payment', 'rejected'].includes(o.status) ? `<a class="btn btn-primary btn-sm" href="#/checkout/${o.id}">${o.status === 'rejected' ? 'Re-upload receipt' : 'Pay now'}</a>` : o ? `<a class="btn btn-ghost btn-sm" href="#/checkout/${o.id}">Payment</a>` : ''}</div>
            </article>`;
          }).join('')}</div>` : `<div class="card empty"><p>No campaigns yet.</p></div>`}
        </div>
        <form class="card pad" id="promoForm" novalidate>
          <h2 class="h3">Book a promotion</h2>
          <fieldset><legend class="small" style="font-weight:700">Placement</legend>
            <label class="check"><input type="radio" name="pl" value="featured_banner" checked> Featured banner: top of the home page carousel · ${X.fmtRM(s.featured_banner_rate_rm)}/day</label>
            <label class="check"><input type="radio" name="pl" value="sponsored_card" ${m.place_id ? '' : 'disabled'}> Sponsored card: first in “Your recommendations” · ${X.fmtRM(s.sponsored_card_rate_rm)}/day</label>
            ${m.place_id ? '' : '<p class="small muted">Sponsored cards need your store linked to a directory place (Store profile).</p>'}
          </fieldset>
          <div class="grid-2">
            <div class="field"><label for="f-start">Start</label><input id="f-start" type="date" min="${t}" max="${addDays(t, 90)}" value="${addDays(t, 1)}"><span class="err" id="e-start"></span></div>
            <div class="field"><label for="f-end">End</label><input id="f-end" type="date" min="${t}" value="${addDays(t, 7)}"><span class="err" id="e-end"></span></div>
          </div>
          <div class="field"><label for="f-head">Headline</label><input id="f-head" maxlength="80" placeholder="e.g. Lunch sets from RM10, 5 min from campus"><span class="err" id="e-head"></span></div>
          <div class="field"><label for="f-deal">Link to a deal <span class="muted">(optional)</span></label><select id="f-deal" class="select"><option value="">No deal: link to my place</option>${myDeals.map(d => `<option value="${d.id}">${esc(d.title)}</option>`).join('')}</select></div>
          <div class="fee" id="feeBox" aria-live="polite"></div>
          <div class="form-error" role="alert" tabindex="-1" hidden></div>
          <button class="btn btn-primary" type="submit" style="margin-top:12px">Continue to payment</button>
          <p class="small muted" style="margin-top:8px">Your campaign goes live on its start date once the Explora team confirms your QR transfer.</p>
        </form></div>`);
      const f = $('#promoForm');
      const calc = () => {
        const pl = f.querySelector('[name="pl"]:checked').value;
        const a = $('#f-start').value, b = $('#f-end').value;
        const days = a && b ? Math.round((new Date(b) - new Date(a)) / 864e5) + 1 : 0;
        const rate = Number(pl === 'featured_banner' ? s.featured_banner_rate_rm : s.sponsored_card_rate_rm);
        $('#feeBox').innerHTML = days > 0 && days <= 60 ? `<span>${days} day${days === 1 ? '' : 's'} × ${X.fmtRM(rate)}</span><strong>${X.fmtRM(days * rate)}</strong>` : '<span class="muted">Pick 1 to 60 days.</span>';
        return days;
      };
      f.addEventListener('input', calc); f.addEventListener('change', calc); calc();
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const days = calc();
        const a = $('#f-start').value, b = $('#f-end').value, head = $('#f-head').value.trim();
        let ok = U.fieldErr(f, 'start', a && a >= t ? '' : "Pick a start date from today.");
        ok = U.fieldErr(f, 'end', b && b >= a && days <= 60 ? '' : 'The end must be after the start, within 60 days.') && ok;
        ok = U.fieldErr(f, 'head', head.length >= 3 ? '' : 'Write a short headline.') && ok;
        if (!ok) return;
        const btn = f.querySelector('button[type="submit"]'); U.busy(btn, true, 'Creating order…');
        try {
          const o = await pay.startPromotionCheckout({ placement: f.querySelector('[name="pl"]:checked').value, start: a, end: b, headline: head, dealId: $('#f-deal').value || null });
          U.go('#/checkout/' + o.id);
        } catch (err) { U.busy(btn, false); U.formError(f, err.message); }
      });
    }).catch(fail);
  }

  // ------------------------------------------------------------------
  // Billing
  // ------------------------------------------------------------------
  function billing(m, show, fail) {
    pay.listMyOrders().then(all => {
      const U = ui();
      const list = all.filter(o => o.order_type === 'merchant_promotion');
      show(list.length ? `<div class="stack">${list.map(o => `<article class="card order-row">
          <div><div class="small muted">${esc(o.payment_ref_code)} · ${esc(fmtDT(o.created_at))}</div><h3 class="h4">${esc(o.item_label)}</h3>
            <div class="small"><strong>${X.fmtRM(o.amount_rm)}</strong>${o.verified_at && o.status === 'approved' ? ` · approved ${esc(fmtDT(o.verified_at))}` : ''}</div>
            ${o.status === 'rejected' ? `<div class="small" style="margin-top:6px;color:var(--bad)"><strong>Reason:</strong> ${esc(o.rejection_reason || '')}</div>` : ''}</div>
          <div class="order-side">${U.statusChip(o.status)}
            <a class="btn ${['awaiting_payment', 'rejected'].includes(o.status) ? 'btn-primary' : 'btn-secondary'} btn-sm" href="#/checkout/${o.id}">${o.status === 'rejected' ? 'Re-upload receipt' : o.status === 'awaiting_payment' ? 'Pay now' : 'Details'}</a></div>
        </article>`).join('')}</div>`
        : `<div class="card empty"><div class="empty-icon">${icon('wallet')}</div><h3>No invoices yet</h3><p>Promotion orders and their payment status appear here.</p></div>`);
    }).catch(fail);
  }

  // ------------------------------------------------------------------
  // Store profile + logo
  // ------------------------------------------------------------------
  function profile(m, show, fail) {
    B.select('merchant_private', { where: q => q.eq('merchant_id', m.id) }).then(rows => {
      const U = ui();
      const pv = rows[0] || {};
      const place = m.place_id && X.byId[m.place_id];
      show(`<form class="card pad narrow-form" id="profForm" novalidate>
        <div class="logo-row">${m.logo_url ? `<img class="store-logo" src="${esc(m.logo_url)}" alt="${esc(m.name)} logo">` : `<div class="store-logo empty-logo">${icon('bag')}</div>`}
          <div class="field" style="margin:0"><label for="f-logo">Logo <span class="muted">(PNG, JPG or WEBP, max 5 MB)</span></label><input id="f-logo" type="file" accept="image/png,image/jpeg,image/webp"><span class="err" id="e-logo"></span></div></div>
        <div class="field"><label for="f-name">Store name</label><input id="f-name" maxlength="80" value="${esc(m.name)}"><span class="err" id="e-name"></span></div>
        <div class="field"><label for="f-place">Directory place</label><input id="f-place" list="placeList2" autocomplete="off" value="${place ? esc(place.name + ' · ' + place.area) : ''}" placeholder="Not linked"><datalist id="placeList2">${X.places.map(p => `<option value="${esc(p.name)} · ${esc(p.area)}"></option>`).join('')}</datalist><span class="err" id="e-place"></span></div>
        <div class="grid-2">
          <div class="field"><label for="f-cat">Category</label><select id="f-cat" class="select">${Object.entries(X.CAT_LABEL).map(([k, l]) => `<option value="${k}" ${m.category === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          <div class="field"><label for="f-zone">Area</label><select id="f-zone" class="select">${X.AREAS.map(a => `<option ${m.zone === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></div>
          <div class="field"><label for="f-tier">Price level</label><select id="f-tier" class="select"><option value="">Not set</option>${[1, 2, 3, 4].map(n => `<option value="${n}" ${m.price_tier === n ? 'selected' : ''}>${['Under RM15', 'RM15–30', 'RM30–60', 'RM60+'][n - 1]}</option>`).join('')}</select></div>
          <div class="field"><label for="f-walk">Walk from Monash (min)</label><input id="f-walk" type="number" min="0" max="240" value="${m.walk_time_mins ?? ''}"></div>
        </div>
        <fieldset><legend class="small" style="font-weight:700">Practical tags</legend><div class="chips">${X.TAGS.map(t => `<label class="check" style="margin:0 10px 0 0"><input type="checkbox" value="${t.k}" ${m.tags.includes(t.k) ? 'checked' : ''} data-tag> ${t.label}</label>`).join('')}</div></fieldset>
        <div class="field"><label for="f-addr">Address</label><input id="f-addr" maxlength="200" value="${esc(m.address)}"></div>
        <div class="field"><label for="f-desc">Description</label><textarea id="f-desc" rows="3" maxlength="600">${esc(m.description)}</textarea></div>
        <h3 class="h4" style="margin-top:18px">Private contact</h3>
        <div class="grid-2">
          <div class="field"><label for="f-cname">Contact name</label><input id="f-cname" maxlength="80" value="${esc(pv.contact_name || '')}"></div>
          <div class="field"><label for="f-phone">Phone</label><input id="f-phone" maxlength="30" value="${esc(pv.contact_phone || '')}"></div>
        </div>
        <div class="form-error" role="alert" tabindex="-1" hidden></div>
        <button class="btn btn-primary" style="margin-top:16px" type="submit">Save profile</button>
      </form>`);
      const f = $('#profForm');
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const pl = $('#f-place').value.trim();
        const p = placeFromInput(pl);
        let ok = U.fieldErr(f, 'name', $('#f-name').value.trim().length >= 2 ? '' : 'Enter your store name.');
        ok = U.fieldErr(f, 'place', !pl || p ? '' : 'Pick a place from the list, or clear it.') && ok;
        const logo = $('#f-logo').files[0];
        ok = U.fieldErr(f, 'logo', logo ? B.checkFile(logo, false) : '') && ok;
        if (!ok) return;
        const btn = f.querySelector('button[type="submit"]'); U.busy(btn, true, 'Saving…');
        try {
          const row = {
            name: $('#f-name').value.trim(), place_id: p ? p.id : null, category: $('#f-cat').value, zone: $('#f-zone').value,
            price_tier: num($('#f-tier').value), walk_time_mins: num($('#f-walk').value), address: $('#f-addr').value.trim(),
            description: $('#f-desc').value.trim(), tags: $$('[data-tag]', f).filter(c => c.checked).map(c => c.value),
          };
          if (logo) {
            const path = `merchants/${m.id}/logo-${Date.now()}.${B.extFor(logo)}`;
            await B.upload('public-assets', path, logo);
            row.logo_url = B.publicUrl('public-assets', path);
          }
          let r = await B.sb.from('merchants').update(row).eq('id', m.id);
          if (r.error) throw new Error(B.friendly(r.error));
          r = await B.sb.from('merchant_private').update({ contact_name: $('#f-cname').value.trim(), contact_phone: $('#f-phone').value.trim() }).eq('merchant_id', m.id);
          if (r.error) throw new Error(B.friendly(r.error));
          await B.refreshMerchant();
          B.loadPublic().catch(() => {});
          U.toast('Profile saved', { icon: 'check' });
          U.rerender();
        } catch (err) { U.busy(btn, false); U.formError(f, err.message); }
      });
    }).catch(fail);
  }
  B.on(what => {
    if (what !== 'auth' || !X.store.vendorIntent() || !X.store.user()) return;
    if (B.merchant) { X.store.setVendorIntent(false); return; }
    if (!/^#\/merchant/.test(location.hash) && !/^#\/(signin|signup)/.test(location.hash)) location.hash = '#/merchant';
  });
})();
