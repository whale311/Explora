/* Rewards: Explora Passport (stamps, milestone rewards, weekly quests),
   check-in scanning (QR cashback), and the pixel companion closet. */
(function () {
  'use strict';
  const X = window.X;
  const { esc, $, $$, icon } = X;
  const B = X.backend;
  const R = (X.routes = X.routes || {});
  const ui = () => X.ui;
  const PX = () => X.pixel;

  const fmtD = d => new Date(String(d).length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-MY', { day: 'numeric', month: 'short' });
  function untilText(iso) {
    const ms = Math.max(0, new Date(iso) - Date.now());
    const d = Math.floor(ms / 86400000), h = Math.floor((ms % 86400000) / 3600000);
    if (d >= 1) return `${d} day${d === 1 ? '' : 's'}${h ? ` ${h} h` : ''}`;
    return `${Math.max(1, h)} hour${h === 1 ? '' : 's'}`;
  }
  const line = () => PX().LINES[Math.floor(Math.random() * PX().LINES.length)];
  const coinBadge = n => `<span class="badge badge-coin">${PX().icon('coin', 'px coin-px')}${n} coins</span>`;

  // The check-in QR holds a link, so a phone's normal camera app also opens Explora.
  // Accept that link, the raw EXPLORA-C:<token>, or a typed 6-character code.
  const TOKEN_RE = /(?:EXPLORA-C:|[#?&]c=)([0-9a-f]{64})/i;
  X.checkinLink = token => `${location.origin}${location.pathname}#/scan?c=${token}`;

  // ==================================================================
  // PASSPORT
  // ==================================================================
  R.passport = () => {
    const U = ui();
    U.title('Passport');
    U.setRefresh(() => U.rerender());
    const u = X.store.user();
    const head = `<div class="page-head"><div><span class="eyebrow">Rewards</span><h1>Explora Passport</h1>
        <p>Collect a stamp at every place you visit, finish weekly quests and dress up your companion.</p></div>
        <a class="btn btn-primary" href="#/scan">${icon('scan')} Scan to check in</a></div>`;
    if (!u || !B.configured) {
      U.main.innerHTML = `<div class="container">${head}
        <div class="how-steps">
          <div class="card how-step"><span class="how-n">1</span><strong>Pay at a partner store</strong><p class="small muted">Ask the staff for the Explora check-in QR.</p></div>
          <div class="card how-step"><span class="how-n">2</span><strong>Scan it in Explora</strong><p class="small muted">Get a Passport stamp, coins, and cashback if the store offers it.</p></div>
          <div class="card how-step"><span class="how-n">3</span><strong>Unlock rewards</strong><p class="small muted">More places means more coins and exclusive outfits for your companion.</p></div>
        </div>
        <section class="section">${U.signInPrompt('Sign in to start your Passport', 'Stamps, quests and coins belong to your account.', '/passport')}</section></div>`;
      return;
    }
    U.main.innerHTML = `<div class="container">${head}${U.loadingHTML('Opening your Passport…')}</div>`;
    const tok = U.token();
    Promise.all([B.rpc('my_passport'), B.rpc('my_quests'), B.refreshProfile()])
      .then(([pp, mq]) => { if (U.alive(tok)) renderPassport(head, pp, mq); })
      .catch(e => { if (U.alive(tok)) U.main.innerHTML = `<div class="container">${head}${U.errorHTML(e.message)}</div>`; });
  };

  function questCard(q) {
    const pct = Math.round((Math.min(q.progress, q.target) / q.target) * 100);
    const done = q.progress >= q.target;
    return `<div class="card quest ${q.claimed ? 'claimed' : ''} ${done && !q.claimed ? 'ready' : ''}">
      <div class="quest-top"><strong>${esc(q.title)}</strong><span class="badge badge-coin">+${q.reward_coins}</span></div>
      <p class="small muted">${esc(q.description)}</p>
      <div class="bar" role="progressbar" aria-label="${esc(q.title)} progress" aria-valuemin="0" aria-valuemax="${q.target}" aria-valuenow="${Math.min(q.progress, q.target)}"><span style="width:${pct}%"></span></div>
      <div class="quest-foot"><span class="small">${Math.min(q.progress, q.target)} / ${q.target}</span>
        ${q.claimed ? `<span class="small muted">${icon('check', 'icon-sm')} Claimed</span>` : done ? `<button class="btn btn-primary btn-sm" data-claim-quest="${esc(q.id)}">Claim ${q.reward_coins} coins</button>` : ''}</div>
    </div>`;
  }

  function renderPassport(head, pp, mq) {
    const U = ui();
    const u = X.store.user();
    const weekly = mq.quests.filter(q => q.period === 'weekly');
    const once = mq.quests.filter(q => q.period !== 'weekly');
    const weeklyDone = weekly.filter(q => q.claimed).length;
    const next = pp.rewards.find(r => !r.claimed);
    const emptySlots = Math.max(0, Math.min(6, (next ? next.places_needed : pp.places + 1) - pp.places));
    const stampsHTML = pp.stamps.map(s => {
      const inner = PX().stamp(s.category, s.name, `${s.visits} visit${s.visits === 1 ? '' : 's'} · ${fmtD(s.last_on)}`);
      return s.place_id ? `<a class="stamp-link" href="#/place/${s.place_id}">${inner}</a>` : inner;
    }).join('') + Array.from({ length: emptySlots }, () => `<div class="pstamp empty"><div class="pstamp-ring">?</div><span>Next place</span></div>`).join('');
    const rewardRow = r => {
      const pct = Math.round(Math.min(pp.places, r.places_needed) / r.places_needed * 100);
      return `<div class="reward ${r.claimed ? 'claimed' : ''} ${r.ready ? 'ready' : ''}">
        <div class="reward-art">${r.reward_item ? PX().itemArt(r.item_slot, r.reward_item) : PX().icon(r.places_needed >= 10 ? 'trophy' : 'gift')}</div>
        <div class="reward-main">
          <div class="quest-top"><strong>${esc(r.title)}</strong><span class="small muted">${r.places_needed} place${r.places_needed === 1 ? '' : 's'}</span></div>
          <div class="small">${r.reward_coins ? `+${r.reward_coins} coins` : ''}${r.item_name ? `${r.reward_coins ? ' and ' : ''}<strong>${esc(r.item_name)}</strong> <span class="rar rar-exclusive">Exclusive</span>` : ''}</div>
          <div class="bar" role="progressbar" aria-label="${esc(r.title)}" aria-valuemin="0" aria-valuemax="${r.places_needed}" aria-valuenow="${Math.min(pp.places, r.places_needed)}"><span style="width:${pct}%"></span></div>
        </div>
        <div class="reward-act">${r.claimed ? `<span class="small muted">${icon('check', 'icon-sm')} Claimed</span>`
          : r.ready ? `<button class="btn btn-primary btn-sm" data-claim-reward="${esc(r.id)}">Claim</button>`
          : `<span class="small muted">${icon('lock', 'icon-sm')} ${r.places_needed - pp.places} to go</span>`}</div>
      </div>`;
    };
    U.main.innerHTML = `<div class="container">${head}
      <div class="passport-top">
        <section class="card pad passport-pet">
          <a href="#/companion" class="pet-link" aria-label="Open your companion's closet">${PX().pet(u.species, u.equipped, u.petName, { size: 'sm', idle: true, bubble: pp.places ? line() : 'Scan a store\'s check-in QR to get our first stamp!' })}</a>
          <div>
            <h2 class="h3">${esc(u.petName)} &amp; ${esc(u.name.split(' ')[0])}</h2>
            <div class="chips" style="gap:6px;margin:6px 0 10px">${coinBadge(u.coins)}<span class="badge badge-muted">${X.fmtRM(u.cashback)} cashback</span></div>
            <div class="actions-row"><a class="btn btn-secondary btn-sm" href="#/companion">${icon('sparkle')} Closet</a><a class="btn btn-ghost btn-sm" href="#/friends">${icon('users')} Friends</a><a class="btn btn-ghost btn-sm" href="#/wallet">${icon('wallet')} Wallet</a></div>
          </div>
        </section>
        <div class="stat-row passport-stats">
          <div class="stat"><span>Places stamped</span><strong>${pp.places}</strong></div>
          <div class="stat"><span>Visits</span><strong>${pp.visits}</strong></div>
          <div class="stat"><span>Weekly quests</span><strong>${weeklyDone}/${weekly.length}</strong></div>
        </div>
      </div>

      <section class="section"><div class="section-head"><div><h2>Stamp book</h2><p>One stamp per place per day. Voucher redemptions count too.</p></div></div>
        ${pp.stamps.length ? '' : `<div class="note note-info" style="margin-bottom:14px">${icon('info')}<span>No stamps yet. When you pay at a partner store, ask for the <strong>Explora check-in QR</strong> and scan it with <a href="#/scan">Scan</a>.</span></div>`}
        <div class="stamp-book">${stampsHTML}</div></section>

      <section class="section"><div class="section-head"><div><h2>Passport rewards</h2><p>Collect stamps from different places to unlock these.</p></div></div>
        <div class="card rewards">${pp.rewards.map(rewardRow).join('')}</div></section>

      <section class="section"><div class="section-head"><div><h2>This week's quests</h2><p>New quests every Monday at 12am · resets in ${untilText(mq.resets_at)}</p></div>${coinBadge(u.coins)}</div>
        <div class="quests">${weekly.map(questCard).join('')}</div></section>

      <section class="section"><div class="section-head"><div><h2>Milestones</h2><p>One-time quests.</p></div></div>
        <div class="quests">${once.map(questCard).join('')}</div></section>
    </div>`;
  }

  document.addEventListener('click', async e => {
    const qb = e.target.closest('[data-claim-quest]');
    const rb = e.target.closest('[data-claim-reward]');
    if (!qb && !rb) return;
    const U = ui();
    const b = qb || rb;
    U.busy(b, true, 'Claiming…');
    try {
      if (qb) {
        const r = await B.rpc('claim_quest_reward', { p_quest: qb.dataset.claimQuest });
        U.toast(`+${r.coins} coins`, { icon: 'sparkle' });
      } else {
        const r = await B.rpc('claim_passport_reward', { p_reward: rb.dataset.claimReward });
        U.toast(r.item_name ? `+${r.coins} coins and ${r.item_name}! Find it in your closet.` : `+${r.coins} coins`, { icon: 'sparkle' });
      }
      await B.refreshProfile();
      U.rerender();
    } catch (err) { U.busy(b, false); U.toast(err.message, { icon: 'info' }); }
  });

  // ==================================================================
  // SCAN: check in at a store (QR cashback + stamp)
  // ==================================================================
  R.scan = (seg, q) => {
    const U = ui();
    U.title('Check in');
    U.setRefresh(() => {});
    const linkToken = (q.get('c') || '').match(/^[0-9a-f]{64}$/i) ? q.get('c') : null;
    const head = `<div class="page-head"><div><span class="eyebrow">Passport</span><h1>Check in</h1>
      <p>At a partner store, scan the Explora check-in QR the staff show you. You get a stamp and coins, plus cashback if the store offers it.</p></div></div>`;
    if (!X.store.user() || !B.configured) {
      U.main.innerHTML = `<div class="container narrow">${head}${U.signInPrompt('Sign in to check in', linkToken ? 'Sign in and your check-in finishes straight away.' : 'Stamps and cashback go to your account.', linkToken ? `/scan?c=${linkToken}` : '/scan')}</div>`;
      return;
    }
    const canScan = X.qrscan.supported();
    U.main.innerHTML = `<div class="container narrow">${head}
      <div class="card pad scan-card" id="scanCard">
        ${canScan ? `<button class="btn btn-primary btn-lg scan-btn" id="openCam">${icon('scan')} Scan the store's QR</button>
          <div class="or"><span>or type the code</span></div>` : ''}
        <form id="ciCode" novalidate>
          <div class="field"><label for="f-cicode">6-character code</label>
            <input id="f-cicode" class="code-input" maxlength="7" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC123" inputmode="text"><span class="err" id="e-cicode"></span></div>
          <div class="form-error" role="alert" tabindex="-1" hidden></div>
          <button class="btn ${canScan ? 'btn-secondary' : 'btn-primary'}" type="submit" style="margin-top:12px">${icon('stamp')} Check in</button>
        </form>
      </div>
      <p class="small muted" style="margin-top:14px">${icon('info', 'icon-sm')} One stamp per place per day. Codes work once and expire after 10 minutes. You can't check in at a store you own.</p>
    </div>`;
    const f = $('#ciCode');
    const run = async (code, btn) => {
      U.formError(f, '');
      if (btn) U.busy(btn, true, 'Checking in…');
      try { celebrate(await B.rpc('student_checkin', { p_code: code })); }
      catch (err) { if (btn) U.busy(btn, false); U.formError(f, err.message); }
    };
    f.addEventListener('submit', e => {
      e.preventDefault();
      const v = $('#f-cicode').value.replace(/[^A-Za-z0-9]/g, '');
      if (!U.fieldErr(f, 'cicode', v.length === 6 ? '' : 'Enter the 6-character code from the store.')) return;
      run(v, f.querySelector('button'));
    });
    if (canScan) $('#openCam').addEventListener('click', () => X.qrscan.open({
      title: 'Scan check-in QR',
      hint: "Point the camera at the store's Explora check-in QR.",
      match: TOKEN_RE,
      wrongText: "That isn't an Explora check-in QR. Ask the staff to show the check-in code.",
      onResult: text => run('EXPLORA-C:' + text.match(TOKEN_RE)[1], $('#openCam')),
    }));
    if (linkToken) {
      history.replaceState(null, '', '#/scan');
      run('EXPLORA-C:' + linkToken, null);
    }
  };

  function celebrate(r) {
    const U = ui();
    const u = X.store.user();
    B.refreshProfile().catch(() => {});
    history.replaceState(null, '', '#/scan?done=1'); // so tapping Scan again opens a fresh form
    U.main.innerHTML = `<div class="container narrow">
      <section class="card pad celebrate" aria-live="polite">
        <h1 class="h2">${r.first_visit ? 'New stamp!' : 'Welcome back!'}</h1>
        <div class="celebrate-stamp">${PX().stamp(r.category, r.merchant_name, r.first_visit ? 'First visit' : 'Another visit')}</div>
        <div class="celebrate-gains">
          <span class="gain">${PX().icon('coin', 'px coin-px')} +${r.coins} coins</span>
          ${Number(r.cashback_rm) ? `<span class="gain gain-cash">+${X.fmtRM(r.cashback_rm)} cashback</span>` : ''}
        </div>
        <p class="muted">${r.places} place${r.places === 1 ? '' : 's'} in your Passport${r.next_reward && !r.reward_ready ? ` · ${r.next_reward.places_needed - r.places} more for "${esc(r.next_reward.title)}"` : ''}.</p>
        ${r.reward_ready ? `<div class="note note-ok">${icon('gift')}<span><strong>Reward unlocked: ${esc(r.next_reward.title)}.</strong> Claim it in your Passport.</span></div>` : ''}
        <div class="celebrate-pet">${PX().pet(u.species, u.equipped, u.petName, { size: 'sm', idle: true, bubble: r.first_visit ? `${r.merchant_name}? Never been! Thanks for taking me.` : 'This place again? Good choice.' })}</div>
        <div class="actions-row" style="justify-content:center">
          <a class="btn btn-primary" href="#/passport">${icon('passport')} ${r.reward_ready ? 'Claim reward' : 'View Passport'}</a>
          ${r.place_id ? `<a class="btn btn-secondary" href="#/place/${r.place_id}">About ${esc(r.merchant_name)}</a>` : ''}
        </div>
      </section></div>`;
    U.toast(`Checked in at ${r.merchant_name}`, { icon: 'check' });
  }

  // ==================================================================
  // COMPANION closet (cosmetics bought with coins)
  // ==================================================================
  const SLOTS = [['hat', 'Hats'], ['glasses', 'Glasses'], ['outfit', 'Outfits'], ['background', 'Backgrounds']];
  const RARITY = { common: 'Common', rare: 'Rare', epic: 'Epic', exclusive: 'Exclusive' };
  let tryOn = null; // { slot, id } previewed but not owned

  R.companion = (seg, q) => {
    const U = ui();
    const slot = SLOTS.some(s => s[0] === q.get('slot')) ? q.get('slot') : 'hat';
    U.title('Companion');
    U.setRefresh(() => U.rerender());
    if (!X.store.user()) {
      U.main.innerHTML = `<div class="container"><div class="page-head"><div><h1>Your companion</h1><p>A pixel cat or dog that explores Sunway with you.</p></div></div>
        <div class="companion-guest">${PX().pet('cat', { hat: 'beanie', background: 'bg-campus' }, 'Mocha', { size: 'md', idle: true, bubble: 'Hi! Sign in and I can come exploring with you.' })}
        ${U.signInPrompt('Sign in to meet your companion', 'Dress it up with coins from vouchers, check-ins and quests.', '/companion')}</div></div>`;
      return;
    }
    U.main.innerHTML = `<div class="container">${U.loadingHTML()}</div>`;
    const tok = U.token();
    Promise.all([
      B.select('companion_items', { where: x => x.eq('is_active', true).order('sort') }),
      B.select('user_inventory', { where: x => x.eq('user_id', B.session.user.id) }),
      B.select('passport_rewards', { where: x => x.order('sort') }),
      B.refreshProfile(),
    ]).then(([items, inv, rewards]) => { if (U.alive(tok)) renderCompanion(slot, items, inv, rewards); })
      .catch(e => { if (U.alive(tok)) U.main.innerHTML = `<div class="container">${U.errorHTML(e.message)}</div>`; });
  };

  function renderCompanion(slot, items, inv, rewards) {
    const U = ui();
    const u = X.store.user();
    const owned = Object.fromEntries(inv.map(r => [r.item_id, r]));
    const byId = Object.fromEntries(items.map(i => [i.id, i]));
    const equipped = {};
    items.forEach(it => { if (owned[it.id] && owned[it.id].equipped) equipped[it.slot] = it.id; });
    if (tryOn && (!byId[tryOn.id] || owned[tryOn.id])) tryOn = null;
    const shown = tryOn ? { ...equipped, [tryOn.slot]: tryOn.id } : equipped;
    const unlockText = it => { const r = rewards.find(x => x.reward_item === it.id); return r ? `Passport: ${r.places_needed} places` : 'Passport reward'; };
    const ownedCount = items.filter(i => owned[i.id]).length;

    U.main.innerHTML = `<div class="container">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="#/passport">Passport</a>${icon('right', 'icon-sm')}<span aria-current="page">Companion</span></nav>
      <div class="companion">
        <section class="card pad pet-stage">
          <button class="pet-tap" id="petTap" aria-label="Tap ${esc(u.petName)}">${PX().pet(u.species, shown, u.petName, { size: 'lg', idle: true, bubble: line() })}</button>
          ${tryOn ? `<div class="note note-info try-note">${icon('sparkle')}<span>Trying on <strong>${esc(byId[tryOn.id].name)}</strong>${byId[tryOn.id].unlock ? ` · ${esc(unlockText(byId[tryOn.id]))}` : ` · ${byId[tryOn.id].price_coins} coins`}</span><button class="btn btn-ghost btn-sm" data-try-reset>Take off</button></div>` : ''}
          <form id="petForm" class="pet-form" novalidate>
            <div class="field"><label for="f-pet">Name</label><input id="f-pet" value="${esc(u.petName)}" maxlength="20" required><span class="err" id="e-pet"></span></div>
            <fieldset><legend class="small" style="font-weight:700">Companion</legend>
              <div class="segmented">${['cat', 'dog'].map(s => `<button type="button" data-species="${s}" aria-pressed="${u.species === s}">${s === 'cat' ? 'Cat' : 'Dog'}</button>`).join('')}</div></fieldset>
            <div class="form-error" role="alert" tabindex="-1" hidden></div>
            <button class="btn btn-secondary btn-sm" type="submit">Save</button>
          </form>
        </section>
        <section>
          <div class="section-head" style="margin-top:0"><div><h1 style="font-size:28px">Closet</h1><p>${ownedCount} of ${items.length} collected. Tap an item to try it on.</p></div>${coinBadge(u.coins)}</div>
          <div class="segmented tabs scroll-x" role="group" aria-label="Item type" style="margin-bottom:16px">
            ${SLOTS.map(([k, l]) => `<a href="#/companion?slot=${k}" ${slot === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}
          </div>
          <div class="shop">${items.filter(it => it.slot === slot).map(it => {
            const own = owned[it.id], on = own && own.equipped, trying = tryOn && tryOn.id === it.id;
            const locked = !own && it.unlock;
            return `<div class="card shop-item ${on ? 'on' : ''} ${trying ? 'trying' : ''} ${locked ? 'locked' : ''}">
              <button class="shop-art" data-try="${esc(it.id)}" data-slot="${esc(it.slot)}" aria-label="Try on ${esc(it.name)}">${PX().itemArt(it.slot, it.id)}</button>
              <strong>${esc(it.name)}</strong>
              <span class="rar rar-${esc(it.rarity || 'common')}">${RARITY[it.rarity] || 'Common'}</span>
              ${own ? `<button class="btn ${on ? 'btn-secondary' : 'btn-primary'} btn-sm" data-equip="${esc(it.id)}" data-on="${on ? 0 : 1}">${on ? 'Take off' : 'Wear'}</button>`
                : locked ? `<span class="small muted">${icon('lock', 'icon-sm')} ${esc(unlockText(it))}</span>`
                : `<button class="btn btn-primary btn-sm" data-buy-item="${esc(it.id)}">${it.price_coins} coins</button>
                   ${u.coins < it.price_coins ? `<span class="small muted">Need ${it.price_coins - u.coins} more</span>` : ''}`}
            </div>`;
          }).join('')}</div>
          <div class="card pad earn-card"><h2 class="h4">Ways to earn coins</h2>
            <ul class="small"><li>Check in at a store: +10 per visit</li><li>Weekly quests: up to 195 a week</li><li>Passport rewards and milestones</li><li>Paid vouchers: coins shown on each deal</li></ul></div>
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
    $('#petTap').addEventListener('click', () => {
      const scene = $('#petTap .pet-scene');
      const pet = scene.querySelector('.pet');
      pet.classList.remove('jump'); void pet.offsetWidth; pet.classList.add('jump');
      const bub = scene.querySelector('.pet-bubble'); if (bub) bub.textContent = line();
    });
  }

  document.addEventListener('click', async e => {
    const t = e.target.closest('[data-try]');
    if (t) { tryOn = { id: t.dataset.try, slot: t.dataset.slot }; ui().rerender(); return; }
    if (e.target.closest('[data-try-reset]')) { tryOn = null; ui().rerender(); return; }
    const buy = e.target.closest('[data-buy-item]');
    const eq = e.target.closest('[data-equip]');
    if (!buy && !eq) return;
    const U = ui();
    const b = buy || eq;
    U.busy(b, true, buy ? 'Buying…' : '');
    try {
      if (buy) { await B.rpc('purchase_companion_item', { p_item: buy.dataset.buyItem }); tryOn = null; await B.refreshProfile(); U.toast('Bought and equipped', { icon: 'sparkle' }); }
      else await B.rpc('equip_companion_item', { p_item: eq.dataset.equip, p_equip: eq.dataset.on === '1' });
      await B.refreshEquipped();
      U.rerender();
    } catch (err) { U.busy(b, false); U.toast(err.message, { icon: 'info' }); }
  });

  // ==================================================================
  // Home page card: your companion, this week's quests, quick check-in
  // ==================================================================
  function homeStrip(el) {
    const u = X.store.user();
    if (!el || !u || !B.configured) return;
    const tok = ui().token();
    Promise.all([B.rpc('my_quests'), B.rpc('my_passport')]).then(([mq, pp]) => {
      if (!ui().alive(tok)) return;
      const weekly = mq.quests.filter(q => q.period === 'weekly');
      const ready = mq.quests.filter(q => !q.claimed && q.progress >= q.target).length + pp.rewards.filter(r => r.ready).length;
      const done = weekly.filter(q => q.claimed).length;
      el.innerHTML = `<section class="card home-strip">
        <a href="#/companion" class="pet-link" aria-label="Your companion">${PX().pet(u.species, u.equipped, u.petName, { size: 'sm', idle: true, bubble: ready ? `You have ${ready} reward${ready === 1 ? '' : 's'} to claim!` : line() })}</a>
        <div class="home-strip-main">
          <h2 class="h3">Hi ${esc(u.name.split(' ')[0])}!</h2>
          <div class="chips" style="gap:6px">${coinBadge(u.coins)}<span class="badge badge-muted">${pp.places} place${pp.places === 1 ? '' : 's'} stamped</span><span class="badge badge-muted">Weekly quests ${done}/${weekly.length}</span></div>
          <div class="bar" aria-hidden="true"><span style="width:${weekly.length ? Math.round(done / weekly.length * 100) : 0}%"></span></div>
        </div>
        <div class="home-strip-act">
          <a class="btn btn-primary btn-sm" href="#/scan">${icon('scan')} Check in</a>
          <a class="btn btn-secondary btn-sm" href="#/passport">${icon('passport')} ${ready ? `Claim ${ready}` : 'Passport'}</a>
        </div></section>`;
    }).catch(() => { el.innerHTML = ''; });
  }

  X.rewards = { homeStrip };
})();
