/* Student views: checkout (QR transfer + receipt), wallet, passport/quests, companion. */
(function () {
  'use strict';
  const X = window.X;
  const { esc, $, $$, icon } = X;
  const B = X.backend;
  const pay = X.paymentsService;
  const R = (X.routes = X.routes || {});
  const ui = () => X.ui;

  const fmtDT = iso => new Date(iso).toLocaleString('en-MY', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

  // Render an async page: spinner first, then content, ignoring results if the user navigated away.
  function page(title, next, load, render) {
    const U = ui();
    U.title(title);
    U.setRefresh(() => U.rerender());
    if (!X.store.user()) {
      U.main.innerHTML = `<div class="container"><div class="page-head"><div><h1>${esc(title)}</h1></div></div>${U.signInPrompt(`Sign in to see your ${title.toLowerCase()}`, 'This belongs to your account.', next)}</div>`;
      return;
    }
    U.main.innerHTML = `<div class="container">${U.loadingHTML()}</div>`;
    const tok = U.token();
    load().then(data => { if (U.alive(tok)) render(data); })
      .catch(e => { if (U.alive(tok)) U.main.innerHTML = `<div class="container">${U.errorHTML(e.message)}</div>`; });
  }

  function copyBtn(text, label) {
    return `<button class="icon-btn copy-btn" data-action="copy" data-code="${esc(text)}" aria-label="Copy ${esc(label)}" title="Copy">${icon('copy', 'icon-sm')}</button>`;
  }

  // ==================================================================
  // CHECKOUT
  // ==================================================================
  R.checkout = seg => {
    const id = seg[1];
    page('Checkout', '/checkout/' + id, async () => {
      const order = await pay.getOrder(id);
      if (!order) throw new Error("We couldn't find that order. It may belong to another account.");
      const how = await pay.getInstructions();
      return { order, how };
    }, renderCheckout);
  };

  function renderCheckout({ order: o, how }) {
    const U = ui();
    const isDeal = o.order_type === 'student_deal';
    const deal = isDeal ? X.offerById[o.reference_id] : null;
    const open = o.status === 'awaiting_payment' || o.status === 'rejected';
    const back = isDeal ? '#/wallet?tab=orders' : '#/merchant?tab=billing';
    const statusBox = {
      awaiting_payment: `<div class="note note-info">${icon('info')}<span><strong>Waiting for your payment.</strong> Pay with the QR code, then upload your receipt below.</span></div>`,
      pending_verification: `<div class="note note-pending">${icon('clock')}<span><strong>Receipt received${o.submitted_at ? ' on ' + esc(fmtDT(o.submitted_at)) : ''}.</strong> The Explora team will check your transfer and approve it. This page updates by itself.</span></div>`,
      approved: `<div class="note note-ok">${icon('check')}<span><strong>Payment approved${o.verified_at ? ' on ' + esc(fmtDT(o.verified_at)) : ''}.</strong> ${isDeal ? (Number(o.amount_rm) > 0 ? 'Your voucher is in your Wallet.' : 'Free voucher: it is in your Wallet.') : 'Your promotion is live on its dates.'}</span></div>
        <a class="btn btn-primary" href="${isDeal ? '#/wallet' : '#/merchant?tab=promotions'}">${icon(isDeal ? 'ticket' : 'sparkle')} ${isDeal ? 'Open my vouchers' : 'View campaigns'}</a>`,
      rejected: `<div class="note note-bad">${icon('info')}<span><strong>Payment rejected:</strong> ${esc(o.rejection_reason || 'No reason given')}. If you did pay, upload a clearer receipt below. If you didn't, pay first.</span></div>`,
      cancelled: `<div class="note">${icon('info')}<span>This order was cancelled.</span></div>`,
    }[o.status];

    U.main.innerHTML = `<div class="container">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="${back}">${isDeal ? 'Wallet' : 'Billing'}</a>${icon('right', 'icon-sm')}<span aria-current="page">Checkout ${esc(o.payment_ref_code)}</span></nav>
      <div class="page-head"><div><h1>Checkout</h1><p>Order <strong>${esc(o.payment_ref_code)}</strong> · created ${esc(fmtDT(o.created_at))}</p></div>${U.statusChip(o.status)}</div>
      <div class="checkout">
        <div class="stack">
          <section class="card pad" aria-labelledby="sumTitle">
            <h2 id="sumTitle" class="h3">Order summary</h2>
            <table class="summary">
              <tbody>
                <tr><th scope="row">${isDeal ? 'Deal' : 'Promotion'}</th><td>${esc(o.item_label)}</td></tr>
                <tr><th scope="row">${isDeal ? 'Merchant' : 'Store'}</th><td>${esc(o.merchant_name)}</td></tr>
                ${isDeal && deal && deal.original ? `<tr><th scope="row">Usual price</th><td><s>${X.fmtRM(deal.original)}</s></td></tr>` : ''}
                ${isDeal && o.coins_to_earn ? `<tr><th scope="row">You earn</th><td>+${o.coins_to_earn} coins when approved</td></tr>` : ''}
                ${isDeal && deal && deal.cashbackPct ? `<tr><th scope="row">Cashback</th><td>${esc(U.cashbackText(deal))}</td></tr>` : ''}
                <tr class="total"><th scope="row">Total to pay</th><td>${X.fmtRM(o.amount_rm)}</td></tr>
              </tbody>
            </table>
            <div class="note note-warn" style="margin-top:14px">${icon('info')}<span><strong>Temporary payment method.</strong> Explora takes payment by manual QR transfer for now. Your ${isDeal ? 'voucher' : 'promotion'} unlocks only after the team matches your transfer to this order. Pay once, for the exact amount.</span></div>
          </section>
          <section class="card pad" aria-live="polite">${statusBox}</section>
          ${open ? proofForm(o) : ''}
        </div>
        ${open ? `<section class="card pad qr-panel" aria-labelledby="qrTitle">
          <h2 id="qrTitle" class="h3">Pay by QR transfer</h2>
          <ol class="steps small">
            <li>Scan the QR code with your banking app or e-wallet (DuitNow QR).</li>
            <li>Pay exactly <strong>${X.fmtRM(o.amount_rm)}</strong>.</li>
            <li>Type the payment reference below in the <strong>remark / reference</strong> field.</li>
          </ol>
          <figure class="qr-img"><img src="${esc(how.qrUrl)}" alt="Payment QR code${how.recipient ? ' for ' + esc(how.recipient) : ''}" id="payQr"><figcaption class="small muted" id="qrMissing" hidden>The payment QR code isn't set up yet. Ask the Explora team before paying.</figcaption></figure>
          ${how.recipient ? `<div class="kv"><span>Recipient</span><strong>${esc(how.recipient)}</strong></div>` : ''}
          <div class="kv"><span>Amount</span><strong>${X.fmtRM(o.amount_rm)}</strong>${copyBtn(Number(o.amount_rm).toFixed(2), 'amount')}</div>
          <div class="ref-box">
            <span class="small">Payment reference</span>
            <div class="ref-code"><code>${esc(o.payment_ref_code)}</code>${copyBtn(o.payment_ref_code, 'payment reference')}</div>
            <span class="small muted">Without this reference we can't match your transfer to the order.</span>
          </div>
          ${how.instructions ? `<p class="small muted">${esc(how.instructions)}</p>` : ''}
        </section>` : ''}
      </div></div>`;

    const img = $('#payQr');
    if (img) img.addEventListener('error', () => { img.hidden = true; $('#qrMissing').hidden = false; });
    if (open) bindProof(o);
    // live status: poll while the team is verifying
    if (o.status === 'pending_verification') {
      const tok = U.token();
      const timer = setInterval(async () => {
        if (!U.alive(tok)) return clearInterval(timer);
        try {
          const fresh = await pay.getOrder(o.id);
          if (fresh && fresh.status !== o.status && U.alive(tok)) {
            clearInterval(timer);
            if (fresh.status === 'approved') { U.toast('Payment approved!', { icon: 'check' }); B.refreshProfile(); }
            renderCheckout({ order: fresh, how });
          }
        } catch { /* keep polling */ }
      }, 15000);
      U.onLeave = () => clearInterval(timer);
    }
  }

  function proofForm(o) {
    return `<section class="card pad" aria-labelledby="proofTitle">
      <h2 id="proofTitle" class="h3">${o.status === 'rejected' ? 'Upload a new receipt' : 'Submit proof of payment'}</h2>
      <p class="small muted">After you've paid, upload a screenshot or PDF of the transfer receipt. PNG, JPG, WEBP or PDF, up to 5 MB. Only you and the Explora team can see it.</p>
      <form id="proofForm" novalidate>
        <div class="field"><label for="f-file">Receipt</label><input id="f-file" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" required><span class="err" id="e-file"></span></div>
        <div class="receipt-preview" id="rcptPreview" hidden></div>
        <div class="field"><label for="f-sender">Sender name <span class="muted">(optional)</span></label><input id="f-sender" maxlength="80" autocomplete="name" placeholder="Name on the bank or e-wallet account"><span class="err" id="e-sender"></span></div>
        <div class="field"><label for="f-note">Note <span class="muted">(optional)</span></label><input id="f-note" maxlength="300" placeholder="e.g. paid with Touch 'n Go at 2:15pm"><span class="err" id="e-note"></span></div>
        <div class="form-error" role="alert" tabindex="-1" hidden></div>
        <div class="form-actions">
          <button class="btn btn-primary" type="submit">${icon('cloud')} Submit Payment for Verification</button>
          <button class="btn btn-ghost" type="button" id="cancelOrder">Cancel order</button>
        </div>
      </form></section>`;
  }

  function bindProof(o) {
    const U = ui();
    const f = $('#proofForm');
    const file = $('#f-file');
    file.addEventListener('change', () => {
      const fl = file.files[0];
      const bad = fl ? B.checkFile(fl, true) : '';
      U.fieldErr(f, 'file', bad);
      const pv = $('#rcptPreview');
      if (!fl || bad) { pv.hidden = true; pv.innerHTML = ''; return; }
      pv.hidden = false;
      if (fl.type === 'application/pdf') pv.innerHTML = `<span class="small">${icon('info', 'icon-sm')} ${esc(fl.name)} (PDF, ${(fl.size / 1024).toFixed(0)} KB)</span>`;
      else { const url = URL.createObjectURL(fl); pv.innerHTML = `<img src="${url}" alt="Preview of your receipt">`; }
    });
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const fl = file.files[0];
      if (!U.fieldErr(f, 'file', fl ? B.checkFile(fl, true) : 'Choose your receipt file.')) { file.focus(); return; }
      U.formError(f, '');
      const btn = f.querySelector('button[type="submit"]');
      U.busy(btn, true, 'Uploading…');
      try {
        await pay.submitProof(o, fl, { senderName: $('#f-sender').value, note: $('#f-note').value });
        U.toast('Receipt submitted. We will verify it soon.', { icon: 'check' });
        U.rerender();
      } catch (err) { U.busy(btn, false); U.formError(f, err.message); }
    });
    $('#cancelOrder').addEventListener('click', () => {
      U.openDialog(`<div class="dlg-body"><div class="dlg-head"><h2>Cancel this order?</h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
        <p>Only cancel if you haven't paid. If you already transferred money, upload the receipt instead.</p>
        <div class="dlg-actions"><button class="btn btn-ghost" data-close>Keep order</button><button class="btn btn-primary" id="doCancel">Cancel order</button></div></div>`,
      d => d.querySelector('#doCancel').addEventListener('click', async ev => {
        U.busy(ev.currentTarget, true);
        try { await pay.cancel(o.id); U.closeDialog(); U.toast('Order cancelled', { icon: 'check' }); U.rerender(); }
        catch (err) { U.closeDialog(); U.toast(err.message, { icon: 'info' }); }
      }));
    });
  }

  // ==================================================================
  // WALLET
  // ==================================================================
  const V_STATUS = { active: ['Active', 'st-ok'], redeemed: ['Used', 'st-muted'], expired: ['Expired', 'st-bad'] };
  R.wallet = (seg, q) => {
    const tab = q.get('tab') || 'vouchers';
    page('Wallet', '/wallet', async () => {
      const [vouchers, orders, txns] = await Promise.all([
        B.rpc('my_vouchers'),
        pay.listMyOrders(),
        B.select('wallet_transactions', { where: x => x.eq('user_id', B.session.user.id).order('created_at', { ascending: false }).limit(50) }),
        B.refreshProfile(),
      ]);
      return { vouchers, orders, txns };
    }, data => renderWallet(tab, data, q.get('show') || 'active'));
  };

  function renderWallet(tab, { vouchers, orders, txns }, show) {
    const U = ui();
    const u = X.store.user();
    const counts = { active: 0, redeemed: 0, expired: 0 };
    vouchers.forEach(v => counts[v.status]++);
    const openOrders = orders.filter(o => ['awaiting_payment', 'pending_verification', 'rejected'].includes(o.status)).length;
    const tabs = [['vouchers', `Vouchers (${counts.active})`], ['orders', `Orders${openOrders ? ` (${openOrders} open)` : ''}`], ['balance', 'Coins & cashback']];
    let body = '';
    if (tab === 'vouchers') {
      const list = vouchers.filter(v => v.status === show);
      body = `<div class="chips" role="group" aria-label="Voucher status" style="margin-bottom:16px">
          ${['active', 'redeemed', 'expired'].map(k => `<a class="chip ${show === k ? 'on' : ''}" href="#/wallet?tab=vouchers&show=${k}" ${show === k ? 'aria-current="page"' : ''}>${V_STATUS[k][0]} (${counts[k]})</a>`).join('')}
        </div>
        <div class="stack">${list.length ? list.map(voucherCard).join('') : `<div class="card empty"><div class="empty-icon">${icon('ticket')}</div>
          <h3>${show === 'active' ? 'No active vouchers' : show === 'redeemed' ? 'No used vouchers yet' : 'No expired vouchers'}</h3>
          <p>${show === 'active' ? 'Buy or claim a deal and your voucher appears here once it is ready.' : ''}</p>
          ${show === 'active' ? `<div class="actions"><a class="btn btn-primary" href="#/deals">Find a deal</a></div>` : ''}</div>`}</div>`;
    } else if (tab === 'orders') {
      body = orders.length ? `<div class="stack">${orders.map(o => `
        <article class="card order-row">
          <div>
            <div class="small muted">${esc(o.payment_ref_code)} · ${esc(fmtDT(o.created_at))}</div>
            <h3 class="h4">${esc(o.item_label)}</h3>
            <div class="small">${esc(o.merchant_name)} · <strong>${X.fmtRM(o.amount_rm)}</strong></div>
            ${o.status === 'rejected' ? `<div class="small" style="margin-top:6px;color:var(--bad)"><strong>Reason:</strong> ${esc(o.rejection_reason || '')}</div>` : ''}
          </div>
          <div class="order-side">${U.statusChip(o.status)}
            ${['awaiting_payment', 'rejected'].includes(o.status) ? `<a class="btn btn-primary btn-sm" href="#/checkout/${o.id}">${o.status === 'rejected' ? 'Re-upload receipt' : 'Pay now'}</a>`
              : `<a class="btn btn-secondary btn-sm" href="#/checkout/${o.id}">Details</a>`}
          </div>
        </article>`).join('')}</div>`
        : `<div class="card empty"><div class="empty-icon">${icon('bag')}</div><h3>No orders yet</h3><p>Paid vouchers and free claims show up here with their payment status.</p></div>`;
    } else {
      body = `<div class="detail" style="margin-top:0">
        <div class="card pad"><h2 class="h3">History</h2>
          ${txns.length ? txns.map(t => `<div class="txn"><span>${esc(TXN_LABEL[t.kind] || t.kind)}${t.note ? ' · ' + esc(t.note) : ''}<br><span class="small muted">${esc(fmtDT(t.created_at))}</span></span>
            <span class="amt ${t.coins_delta < 0 ? 'neg' : ''}">${t.coins_delta ? (t.coins_delta > 0 ? '+' : '') + t.coins_delta + ' coins' : ''}${Number(t.cashback_delta_rm) ? ' +' + X.fmtRM(t.cashback_delta_rm) : ''}</span></div>`).join('')
            : '<p class="muted">No activity yet.</p>'}
        </div>
        <aside class="card pad"><h2 class="h3">How it works</h2>
          <p class="small">Earn <strong>coins</strong> when a paid voucher is approved and when you finish quests. Spend them on outfits for your companion.</p>
          <p class="small" style="margin-top:8px"><strong>Cashback</strong> is credited when a store redeems a cashback voucher. It is recorded in your Explora wallet; the team will announce how it can be used.</p>
          <a class="btn btn-secondary btn-sm" style="margin-top:12px" href="#/companion">${icon('sparkle')} Visit your companion</a>
        </aside></div>`;
    }
    U.main.innerHTML = `<div class="container">
      <div class="page-head"><div><h1>Wallet</h1><p>Your vouchers, orders and rewards.</p></div><a class="btn btn-secondary" href="#/deals">${icon('tag')} Browse deals</a></div>
      <div class="stat-row">
        <div class="stat"><span>Coins</span><strong>${u.coins}</strong></div>
        <div class="stat"><span>Cashback credit</span><strong>${X.fmtRM(u.cashback)}</strong></div>
        <div class="stat"><span>Active vouchers</span><strong>${counts.active}</strong></div>
      </div>
      <div class="segmented tabs" role="group" aria-label="Wallet sections" style="margin:22px 0 18px">
        ${tabs.map(([k, l]) => `<a href="#/wallet?tab=${k}" ${tab === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}
      </div>
      ${body}</div>`;
  }
  const TXN_LABEL = { welcome_bonus: 'Welcome bonus', purchase_bonus: 'Voucher coins', quest_reward: 'Quest reward', companion_purchase: 'Companion shop', cashback: 'Cashback' };

  function voucherCard(v) {
    const U = ui();
    const used = v.status !== 'active';
    return `<article class="card voucher ${used ? 'redeemed' : ''}">
      <div>
        <div class="chips" style="gap:6px">${U.statusChip(v.status, V_STATUS)}${Number(v.cashback_pct) ? `<span class="badge badge-muted">${+v.cashback_pct}% cashback</span>` : ''}</div>
        <h3 style="margin-top:8px"><a href="#/deal/${v.deal_id}">${esc(v.title)}</a></h3>
        <div class="small muted">${v.place_id ? `<a href="#/place/${v.place_id}" style="color:inherit">${esc(v.merchant_name)}</a>` : esc(v.merchant_name)}${v.zone ? ' · ' + esc(v.zone) : ''} · ${v.expires_at ? 'Until ' + X.fmtDate(v.expires_at) : 'No end date'}</div>
        <div class="code" aria-label="Voucher code ${esc(fmtCode(v.redemption_code))}">${esc(fmtCode(v.redemption_code))}</div>
        <div class="small muted" style="margin-top:8px">Issued ${X.fmtDate(v.created_at)}${v.redeemed_at ? ` · Used ${esc(fmtDT(v.redeemed_at))}` : ''}${Number(v.cashback_rm) ? ` · ${X.fmtRM(v.cashback_rm)} cashback credited` : ''}</div>
      </div>
      <div class="voucher-side">
        ${used ? '' : `<button class="btn btn-primary btn-sm" data-show-voucher="${v.id}">${icon('ticket', 'icon-sm')} Show at counter</button>`}
      </div></article>`;
  }
  const fmtCode = c => (c && c.length === 8 ? c.slice(0, 4) + '-' + c.slice(4) : c);

  function qrSvg(text) {
    const qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true, alt: 'Voucher QR code' });
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-show-voucher]');
    if (!b) return;
    const U = ui();
    let list;
    try { list = await B.rpc('my_vouchers'); } catch (err) { U.toast(err.message, { icon: 'info' }); return; }
    const v = list.find(x => x.id === b.dataset.showVoucher);
    if (!v) return;
    if (v.status !== 'active') { U.toast(`This voucher is ${v.status === 'redeemed' ? 'already used' : 'expired'}.`, { icon: 'info' }); U.rerender(); return; }
    U.openDialog(`<div class="dlg-body voucher-qr">
      <div class="dlg-head"><h2>${esc(v.title)}</h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
      <p class="muted" style="margin-top:-8px">${esc(v.merchant_name)}</p>
      <div class="qr-box">${qrSvg('EXPLORA-V:' + v.qr_token)}</div>
      <div class="code" style="justify-content:center">${esc(fmtCode(v.redemption_code))}</div>
      <p class="small" style="text-align:center">Show this to the staff. They scan the QR code or type the code to redeem it. It works once.</p>
      ${v.cashback_pct > 0 ? `<p class="small muted" style="text-align:center">Cashback (${+v.cashback_pct}%) is credited when the store redeems it.</p>` : ''}
    </div>`);
  });

  // ==================================================================
  // PASSPORT: rewards hub with quests
  // ==================================================================
  R.passport = () => {
    const U = ui();
    U.title('Passport');
    U.setRefresh(() => U.rerender());
    const u = X.store.user();
    const SITE = window.EXPLORA_SITE;
    const links = `<div class="link-cards">
        <a class="card link-card" href="#/saved"><span class="tip-icon">${icon('heart')}</span><span><strong>Saved Places</strong><span class="small muted">${X.store.savedIds().length} saved</span></span></a>
        <a class="card link-card" href="#/wallet"><span class="tip-icon">${icon('wallet')}</span><span><strong>My Vouchers</strong><span class="small muted">${u ? 'Vouchers, orders and rewards' : 'Sign in to view'}</span></span></a>
        <a class="card link-card" href="#/companion"><span class="tip-icon">${icon('sparkle')}</span><span><strong>Companion</strong><span class="small muted">${u ? `${esc(u.petName)} · ${u.coins} coins` : 'Dress up your pixel pet'}</span></span></a>
      </div>`;
    const stamps = `<section class="section"><div class="section-head"><div><h2>Passport stamps</h2><p>Check in at places to collect these. Coming in a later version.</p></div></div>
        <div class="stamps">${SITE.passport.upcoming.map(s => `<div class="stamp">${icon('stamp')}<br>${esc(s)}</div>`).join('')}</div></section>`;
    const head = `<div class="page-head"><div><span class="eyebrow">Rewards</span><h1>Explora Passport</h1><p>Your saved places, vouchers, quests and companion in one place.</p></div></div>`;
    if (!u || !B.configured) {
      U.main.innerHTML = `<div class="container">${head}${links}
        <section class="section"><div class="section-head"><div><h2>Quests</h2><p>Earn coins for buying, redeeming and saving.</p></div></div>
        ${U.signInPrompt('Sign in to track quests', 'Quests and coins belong to your account.', '/passport')}</section>${stamps}</div>`;
      return;
    }
    U.main.innerHTML = `<div class="container">${head}${links}<section class="section" id="questSec">${U.loadingHTML('Loading quests…')}</section>${stamps}</div>`;
    const tok = U.token();
    Promise.all([
      B.select('quests', { where: x => x.order('sort') }),
      B.select('user_quest_progress', { where: x => x.eq('user_id', u.id) }),
    ]).then(([quests, prog]) => {
      if (!U.alive(tok)) return;
      const P = Object.fromEntries(prog.map(r => [r.quest_id, r]));
      $('#questSec').innerHTML = `<div class="section-head"><div><h2>Quests</h2><p>Finish a quest, then claim its coins.</p></div><span class="badge badge-coin" style="font-size:15px">${u.coins} coins</span></div>
        <div class="quests">${quests.map(q => {
          const r = P[q.id] || { progress: 0 };
          const done = !!r.completed_at, claimed = !!r.claimed_at;
          const pct = Math.round((Math.min(r.progress, q.target) / q.target) * 100);
          return `<div class="card quest ${claimed ? 'claimed' : ''}">
            <div class="quest-top"><strong>${esc(q.title)}</strong><span class="badge badge-coin">+${q.reward_coins}</span></div>
            <p class="small muted">${esc(q.description)}</p>
            <div class="bar" role="progressbar" aria-label="${esc(q.title)} progress" aria-valuemin="0" aria-valuemax="${q.target}" aria-valuenow="${Math.min(r.progress, q.target)}"><span style="width:${pct}%"></span></div>
            <div class="quest-foot"><span class="small">${Math.min(r.progress, q.target)} / ${q.target}</span>
              ${claimed ? `<span class="small muted">${icon('check', 'icon-sm')} Claimed</span>` : done ? `<button class="btn btn-primary btn-sm" data-claim-quest="${esc(q.id)}">Claim ${q.reward_coins} coins</button>` : ''}</div>
          </div>`;
        }).join('')}</div>`;
    }).catch(e => { if (U.alive(tok)) $('#questSec').innerHTML = U.errorHTML(e.message); });
  };
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-claim-quest]');
    if (!b) return;
    const U = ui();
    U.busy(b, true, 'Claiming…');
    try {
      const r = await B.rpc('claim_quest_reward', { p_quest: b.dataset.claimQuest });
      await B.refreshProfile();
      U.toast(`+${r.coins} coins`, { icon: 'sparkle' });
      U.rerender();
    } catch (err) { U.busy(b, false); U.toast(err.message, { icon: 'info' }); }
  });

  // ==================================================================
  // COMPANION
  // ==================================================================
  const SLOTS = [['hat', 'Hats'], ['glasses', 'Glasses'], ['outfit', 'Outfits']];
  R.companion = (seg, q) => {
    const slot = SLOTS.some(s => s[0] === q.get('slot')) ? q.get('slot') : 'hat';
    page('Companion', '/companion', async () => {
      const [items, inv] = await Promise.all([
        B.select('companion_items', { where: x => x.eq('is_active', true).order('sort') }),
        B.select('user_inventory', { where: x => x.eq('user_id', B.session.user.id) }),
        B.refreshProfile(),
      ]);
      return { items, inv };
    }, d => renderCompanion(slot, d));
  };
  function renderCompanion(slot, { items, inv }) {
    const U = ui();
    const u = X.store.user();
    const owned = Object.fromEntries(inv.map(r => [r.item_id, r]));
    const equipped = {};
    items.forEach(it => { if (owned[it.id] && owned[it.id].equipped) equipped[it.slot] = it.id; });
    U.main.innerHTML = `<div class="container">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="#/passport">Passport</a>${icon('right', 'icon-sm')}<span aria-current="page">Companion</span></nav>
      <div class="companion">
        <section class="card pad pet-stage">
          ${X.pixel.pet(u.species, equipped, u.petName)}
          <form id="petForm" class="pet-form" novalidate>
            <div class="field"><label for="f-pet">Name</label><input id="f-pet" value="${esc(u.petName)}" maxlength="20" required><span class="err" id="e-pet"></span></div>
            <fieldset><legend class="small" style="font-weight:700">Companion</legend>
              <div class="segmented">${['cat', 'dog'].map(s => `<button type="button" data-species="${s}" aria-pressed="${u.species === s}">${s === 'cat' ? 'Cat' : 'Dog'}</button>`).join('')}</div></fieldset>
            <div class="form-error" role="alert" tabindex="-1" hidden></div>
            <button class="btn btn-secondary btn-sm" type="submit">Save</button>
          </form>
        </section>
        <section>
          <div class="section-head" style="margin-top:0"><div><h1 style="font-size:28px">Closet</h1><p>Spend coins on outfits. Coins come from vouchers and quests.</p></div><span class="badge badge-coin" style="font-size:15px">${u.coins} coins</span></div>
          <div class="segmented tabs" role="group" aria-label="Item type" style="margin-bottom:16px">
            ${SLOTS.map(([k, l]) => `<a href="#/companion?slot=${k}" ${slot === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}
          </div>
          <div class="shop">${items.filter(it => it.slot === slot).map(it => {
            const own = owned[it.id], on = own && own.equipped;
            return `<div class="card shop-item ${on ? 'on' : ''}">
              <div class="shop-art">${X.pixel.itemArt(it.slot, it.id)}</div>
              <strong>${esc(it.name)}</strong>
              ${own ? `<button class="btn ${on ? 'btn-secondary' : 'btn-primary'} btn-sm" data-equip="${esc(it.id)}" data-on="${on ? 0 : 1}">${on ? 'Take off' : 'Wear'}</button>`
                : `<button class="btn btn-primary btn-sm" data-buy-item="${esc(it.id)}" ${u.coins < it.price_coins ? 'aria-describedby="need-' + esc(it.id) + '"' : ''}>${it.price_coins} coins</button>
                   ${u.coins < it.price_coins ? `<span class="small muted" id="need-${esc(it.id)}">Need ${it.price_coins - u.coins} more</span>` : ''}`}
            </div>`;
          }).join('')}</div>
        </section>
      </div></div>`;
    let species = u.species;
    $$('[data-species]').forEach(b => b.addEventListener('click', () => {
      species = b.dataset.species;
      $$('[data-species]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    }));
    $('#petForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target, name = $('#f-pet').value.trim();
      if (!U.fieldErr(f, 'pet', name ? '' : 'Give your companion a name.')) return;
      const btn = f.querySelector('button[type="submit"]'); U.busy(btn, true, 'Saving…');
      try { await B.updateProfile({ companion_name: name, companion_species: species }); U.toast('Saved', { icon: 'check' }); U.rerender(); }
      catch (err) { U.busy(btn, false); U.formError(f, err.message); }
    });
  }
  document.addEventListener('click', async e => {
    const buy = e.target.closest('[data-buy-item]');
    const eq = e.target.closest('[data-equip]');
    if (!buy && !eq) return;
    const U = ui();
    const b = buy || eq;
    U.busy(b, true, buy ? 'Buying…' : '');
    try {
      if (buy) { await B.rpc('purchase_companion_item', { p_item: buy.dataset.buyItem }); await B.refreshProfile(); U.toast('Bought and equipped', { icon: 'sparkle' }); }
      else await B.rpc('equip_companion_item', { p_item: eq.dataset.equip, p_equip: eq.dataset.on === '1' });
      U.rerender();
    } catch (err) { U.busy(b, false); U.toast(err.message, { icon: 'info' }); }
  });
})();
