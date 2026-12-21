/* Explora app: router, views, interactions. Depends on core.js and map.js. */
(function () {
  'use strict';
  const X = window.X;
  const { esc, $, $$, icon } = X;
  const store = X.store;
  const SITE = window.EXPLORA_SITE;
  const main = $('#main');

  // ==================================================================
  // Theme
  // ==================================================================
  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    $$('[data-action="theme"]').forEach(b => {
      b.innerHTML = icon(t === 'dark' ? 'sun' : 'moon');
      b.setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
      b.title = b.getAttribute('aria-label');
    });
    $('meta[name="theme-color"]').content = t === 'dark' ? '#132A1F' : '#FAF6EE';
  }
  const initialTheme = store.theme() || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(initialTheme);

  // topographic contour lines behind everything
  (function topo() {
    const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    const centers = [[260, 220, 9], [1250, 160, 8], [980, 820, 10], [180, 900, 6]];
    let paths = '';
    centers.forEach(([cx, cy, n]) => {
      const ph = [rnd() * 6, rnd() * 6, rnd() * 6];
      for (let i = 1; i <= n; i++) {
        const R = i * 46;
        let d = '';
        for (let a = 0; a <= 64; a++) {
          const t = (a / 64) * Math.PI * 2;
          const r = R * (1 + 0.13 * Math.sin(3 * t + ph[0]) + 0.08 * Math.sin(5 * t + ph[1] + i * 0.3) + 0.05 * Math.sin(2 * t + ph[2]));
          d += `${a ? 'L' : 'M'}${(cx + r * Math.cos(t)).toFixed(1)},${(cy + r * 0.8 * Math.sin(t)).toFixed(1)}`;
        }
        paths += `<path d="${d}Z"/>`;
      }
    });
    $('#topo').innerHTML = `<svg viewBox="0 0 1500 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4">${paths}</g></svg>`;
  })();

  // ==================================================================
  // Toasts & dialogs
  // ==================================================================
  function toast(msg, opts = {}) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = `${icon(opts.icon || 'check')}<span>${esc(msg)}</span>${opts.link ? `<a href="${opts.link.href}">${esc(opts.link.label)}</a>` : ''}`;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), opts.ms || 3800);
  }
  const dlg = $('#dialog');
  function openDialog(html, onBind) {
    dlg.innerHTML = html;
    if (!dlg.open) dlg.showModal();
    onBind && onBind(dlg);
    const f = dlg.querySelector('[autofocus]') || dlg.querySelector('button, a, input');
    f && f.focus();
  }
  function closeDialog() { if (dlg.open) dlg.close(); }
  dlg.addEventListener('click', e => {
    if (e.target === dlg) closeDialog(); // backdrop click
    if (e.target.closest('[data-close]')) closeDialog();
  });

  // ==================================================================
  // Router
  // ==================================================================
  function parseHash() {
    const h = location.hash.replace(/^#/, '') || '/';
    const [path, qs] = h.split('?');
    return { path: path || '/', query: new URLSearchParams(qs || '') };
  }
  const go = href => { if (location.hash === href) route(); else location.hash = href; };

  function filtersFromQuery(q) {
    const keys = ['q', 'cat', 'price', 'walk', 'rating', 'deals', 'saved', 'tags', 'sort'];
    if (!keys.some(k => q.has(k))) return false;
    const F = X.defaultFilters();
    if (q.get('q')) F.q = q.get('q');
    if (q.get('cat')) F.cat = q.get('cat');
    if (q.get('price')) F.price = q.get('price');
    if (q.get('walk')) F.walk = q.get('walk');
    if (q.get('rating')) F.rating = q.get('rating');
    if (q.get('sort')) F.sort = q.get('sort');
    F.deals = q.get('deals') === '1';
    F.saved = q.get('saved') === '1';
    F.tags = (q.get('tags') || '').split(',').filter(t => X.TAG[t]);
    X.F = F;
    return true;
  }
  function filtersToQuery(F = X.F) {
    const q = new URLSearchParams();
    if (F.q) q.set('q', F.q);
    if (F.cat !== 'all') q.set('cat', F.cat);
    if (F.price !== 'any') q.set('price', F.price);
    if (F.walk !== 'any') q.set('walk', F.walk);
    if (F.rating !== 'any') q.set('rating', F.rating);
    if (F.deals) q.set('deals', '1');
    if (F.saved) q.set('saved', '1');
    if (F.tags.length) q.set('tags', F.tags.join(','));
    if (F.sort !== 'rec') q.set('sort', F.sort);
    return q.toString();
  }
  function syncUrl(path) {
    const qs = filtersToQuery();
    history.replaceState(null, '', `#${path}${qs ? '?' + qs : ''}`);
  }

  let current = { path: '', view: null };
  let routeSeq = 0; // bumps on every navigation so async views can drop stale results
  let mapCtl = null;

  function route() {
    const { path, query } = parseHash();
    const seg = path.split('/').filter(Boolean);
    closeMenus();
    routeSeq++;
    if (window.X.ui && X.ui.onLeave) { X.ui.onLeave(); X.ui.onLeave = null; }
    if (mapCtl) { mapCtl.destroy(); mapCtl = null; }
    const samePage = current.path === path;
    current.path = path;

    let view;
    switch (seg[0]) {
      case undefined: view = viewHome; break;
      case 'explore': filtersFromQuery(query); view = viewExplore; break;
      case 'eat': X.F = { ...X.defaultFilters(), cat: 'eat' }; return go('#/explore?cat=eat');
      case 'things': X.F = { ...X.defaultFilters(), cat: 'things' }; return go('#/explore?cat=things');
      case 'map': filtersFromQuery(query); view = () => { viewMap(query.get('focus'), sharedPinFrom(query)); if (query.get('pin')) { syncUrl('/map'); requestAnimationFrame(() => startAddPin()); } }; break;
      case 'place': view = () => viewPlace(+seg[1]); break;
      case 'deals': view = () => viewDeals(query.get('type') || 'all'); break;
      case 'deal': view = () => viewDeal(seg[1]); break;
      case 'new': view = viewNew; break;
      case 'guide': view = () => viewGuide(seg[1]); break;
      case 'saved': view = viewSaved; break;
      case 'vouchers': return go('#/wallet');
      case 'signin': case 'signup': case 'forgot': case 'reset': view = () => viewAuth(seg[0], query); break;
      case 'account': view = viewAccount; break;
      default: view = X.routes[seg[0]] ? () => X.routes[seg[0]](seg, query) : viewNotFound;
    }
    current.view = view;
    view();
    updateChrome();
    if (!samePage) {
      window.scrollTo(0, 0);
      main.focus({ preventScroll: true });
    }
    runPendingAfterRoute();
  }
  window.addEventListener('hashchange', route);
  const rerender = () => { if (!current.view) return; const y = window.scrollY; current.view(); updateChrome(); window.scrollTo(0, y); };

  // ==================================================================
  // Header, menus, bottom nav
  // ==================================================================
  function navState() {
    const p = current.path;
    return {
      eat: p === '/explore' && X.F.cat === 'eat',
      things: p === '/explore' && X.F.cat === 'things',
      new: p.startsWith('/new') || p.startsWith('/guide'),
      deals: p.startsWith('/deals') || p.startsWith('/deal/') || p.startsWith('/checkout'),
    };
  }
  function updateChrome() {
    const s = navState();
    $$('[data-nav]').forEach(a => { if (s[a.dataset.nav]) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const p = current.path;
    const tab = p === '/map' ? 'map' : p === '/scan' ? 'scan' : (p.startsWith('/deal') || p.startsWith('/checkout') ? 'deals' : (['/passport', '/saved', '/wallet', '/companion', '/account', '/friends', '/chats', '/chat/'].some(x => p.startsWith(x)) ? 'passport' : 'explore'));
    $$('.bottom-nav a').forEach(a => { if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });

    const u = store.user();
    const n = store.savedIds().length;
    $('#savedCount').hidden = !n;
    $('#savedCount').textContent = n;
    const cb = $('#chatBtn');
    if (cb) cb.hidden = !(u && X.backend.configured);
    $('#accountSlot').innerHTML = u
      ? `<div class="account">
          <button class="avatar avatar-pet" id="acctBtn" aria-haspopup="true" aria-expanded="false" aria-label="Account menu for ${esc(u.name)}">${X.pixel ? X.pixel.face(u.species, u.equipped) : esc(u.name.trim()[0] || '?').toUpperCase()}</button>
          <div class="menu" id="acctMenu" hidden>
            <div class="menu-head"><strong>${esc(u.name)}</strong><span class="small muted">${u.username ? '@' + esc(u.username) + ' · ' : ''}${esc(u.email)}</span>
              <div class="chips" style="margin-top:6px;gap:6px">${roleBadges(u)}<span class="badge badge-coin">${u.coins} coins</span></div></div>
            ${accountLinks(u)}
            <button data-action="signout">${icon('logout')} Sign out</button>
          </div></div>`
      : `<a class="btn btn-secondary btn-sm" href="#/signin">Sign in</a>`;
    // keep search boxes in sync with the current query
    $$('.js-search').forEach(i => { if (document.activeElement !== i) i.value = X.F.q; });
    $$('.search-clear').forEach(b => { b.hidden = !X.F.q; });
    document.title = (main.dataset.title ? main.dataset.title + ' · ' : '') + 'explora';
    if (X.adminNotify) X.adminNotify.paint();
  }
  function roleBadges(u) {
    return (u.role === 'admin' ? `<span class="badge badge-role">${icon('shield', 'icon-sm')}Admin</span>` : '')
      + (u.role === 'merchant' ? `<span class="badge badge-role">${icon('bag', 'icon-sm')}Merchant</span>` : '')
      + (u.verified ? `<span class="badge badge-ok">${icon('check', 'icon-sm')}Verified student</span>` : '');
  }
  function accountLinks(u) {
    const B = X.backend;
    return `<a href="#/wallet">${icon('wallet')} Wallet</a>
      <a href="#/saved">${icon('heart')} Saved Places</a>
      <a href="#/scan">${icon('scan')} Scan to check in</a>
      <a href="#/passport">${icon('passport')} Passport &amp; quests</a>
      <a href="#/spin">${icon('wheel')} Spin the wheel</a>
      <a href="#/companion">${icon('sparkle')} Companion closet</a>
      <a href="#/friends">${icon('users')} Friends</a>
      <a href="#/chats">${icon('chat')} Chats</a>
      <a href="#/merchant">${icon('bag')} ${B.merchant ? 'Vendor dashboard' : 'Become a vendor'}</a>
      ${u.role === 'admin' ? `<a href="#/admin" class="menu-admin">${icon('shield')} Admin${X.adminNotify ? X.adminNotify.badge('total') : ''}</a>` : ''}
      <a href="#/account">${icon('user')} Account</a>`;
  }
  function closeMenus() {
    const m = $('#acctMenu'); if (m) { m.hidden = true; $('#acctBtn').setAttribute('aria-expanded', 'false'); }
    closeDrawer();
  }
  function openDrawer() {
    const u = store.user();
    const s = navState();
    const cur = k => (s[k] ? ' aria-current="page"' : '');
    $('#drawerSlot').innerHTML = `
      <div class="drawer-backdrop" data-action="close-drawer"></div>
      <nav class="drawer" aria-label="Menu">
        <div class="drawer-head"><a class="logo" href="#/">${X.logo()}<span class="logo-word">explora</span></a>
          <button class="icon-btn" data-action="close-drawer" aria-label="Close menu">${icon('x')}</button></div>
        <a href="#/">${icon('compass')} Explore</a>
        <a href="#/explore?cat=eat"${cur('eat')}>${icon('food')} Eat &amp; Drink</a>
        <a href="#/explore?cat=things"${cur('things')}>${icon('sparkle')} Things to Do</a>
        <a href="#/new"${cur('new')}>${icon('info')} New to Sunway</a>
        <a href="#/deals"${cur('deals')}>${icon('tag')} Student Deals</a>
        <hr>
        <a href="#/map">${icon('map')} Map</a>
        ${u ? '' : `<a href="#/scan">${icon('scan')} Scan to check in</a><a href="#/spin">${icon('wheel')} Spin the wheel</a>`}
        ${u ? accountLinks(u) : `<a href="#/saved">${icon('heart')} Saved Places</a><a href="#/wallet">${icon('wallet')} Wallet</a><a href="#/passport">${icon('passport')} Passport</a><a href="#/merchant">${icon('bag')} Become a vendor</a>`}
        <hr>
        ${u ? `<p class="small muted" style="padding:0 12px">Signed in as <strong>${esc(u.name)}</strong></p>
               <button class="drawer-link" data-action="signout">${icon('logout')} Sign out</button>`
            : `<a href="#/signin">${icon('user')} Sign in</a><a href="#/signup">${icon('plus')} Create an account</a>`}
      </nav>`;
    $('#menuBtn').setAttribute('aria-expanded', 'true');
    $('.drawer a, .drawer button', $('#drawerSlot')).focus();
  }
  function closeDrawer() {
    if (!$('#drawerSlot').innerHTML) return;
    $('#drawerSlot').innerHTML = '';
    $('#menuBtn').setAttribute('aria-expanded', 'false');
  }

  // search (desktop and mobile inputs share X.F.q)
  let searchTimer;
  document.addEventListener('input', e => {
    if (!e.target.classList.contains('js-search')) return;
    const v = e.target.value;
    $$('.js-search').forEach(i => { if (i !== e.target) i.value = v; });
    $$('.search-clear').forEach(b => { b.hidden = !v; });
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => applySearch(v, false), 220);
  });
  document.addEventListener('submit', e => {
    if (e.target.classList.contains('js-search-form')) {
      e.preventDefault();
      clearTimeout(searchTimer);
      applySearch(e.target.querySelector('input').value, true);
    }
  });
  function applySearch(v, submitted) {
    X.F.q = v;
    if (current.path === '/explore' || current.path === '/map') { syncUrl(current.path); refreshResults(); }
    else if (submitted || v.trim().length >= 2) go('#/explore?' + filtersToQuery());
  }

  // ==================================================================
  // Global click handling
  // ==================================================================
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-action]');
    // close account menu on outside click
    const menu = $('#acctMenu');
    if (menu && !menu.hidden && !e.target.closest('.account')) { menu.hidden = true; $('#acctBtn').setAttribute('aria-expanded', 'false'); }
    if (e.target.closest('#acctBtn')) {
      const open = menu.hidden; menu.hidden = !open; $('#acctBtn').setAttribute('aria-expanded', String(open));
      if (open) menu.querySelector('a').focus();
      return;
    }
    if (e.target.closest('.drawer a')) closeDrawer();
    const sv = e.target.closest('[data-save]');
    if (sv) { e.preventDefault(); toggleSave(+sv.dataset.save); return; }
    const pr = e.target.closest('[data-promo]');
    if (pr) X.backend.trackPromo(pr.dataset.promo, 'click');
    if (!a) return;
    const act = a.dataset.action;
    if (act === 'theme') { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; store.setTheme(t); applyTheme(t); if (mapCtl) mapCtl.render(); }
    else if (act === 'menu') openDrawer();
    else if (act === 'close-drawer') closeDrawer();
    else if (act === 'signout') { closeMenus(); X.backend.signOut().then(() => toast('Signed out.', { icon: 'logout' }), e => toast(e.message, { icon: 'info' })); }
    else if (act === 'clear-search') { $$('.js-search').forEach(i => (i.value = '')); applySearch('', false); updateChrome(); }
    else if (act === 'buy') startBuy(a.dataset.deal);
    else if (act === 'retry') rerender();
    else if (act === 'copy') copyCode(a.dataset.code);
    else if (act === 'spin') go('#/spin?from=results');
    else if (act === 'add-pin') startAddPin();
    else if (act === 'save-shared' && sharedPin) {
      const sp = sharedPin;
      X.pinsUI.form({ lat: sp.lat, lng: sp.lng, label: sp.label, icon: sp.icon, color: sp.color }, saved => { sharedPin = null; syncUrl('/map'); X.pinsUI.host.render(); X.pinsUI.host.focus(saved); });
    }
    else if (act === 'my-pins') X.pinsUI.list();
    else if (act === 'cancel-pin') stopAddPin();
    else if (act === 'drop-centre') { if (mapCtl) mapCtl.dropAtCentre(); }
    else if (act === 'filters') openFilterSheet();
    else if (act === 'sync') startSync();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closeMenus(); }
  });

  function toggleSave(id) {
    const p = X.byId[id];
    const nowSaved = store.toggleSave(id);
    $$(`[data-save="${id}"]`).forEach(b => {
      b.setAttribute('aria-pressed', String(nowSaved));
      const lbl = (nowSaved ? 'Remove ' : 'Save ') + p.name + (nowSaved ? ' from Saved Places' : ' to Saved Places');
      b.setAttribute('aria-label', lbl);
      if (b.classList.contains('save-toggle')) b.innerHTML = `${icon('heart')} ${nowSaved ? 'Saved' : 'Save'}`;
    });
    toast(nowSaved ? `Saved ${p.name}` : `Removed ${p.name} from Saved Places`, { icon: 'heart', link: nowSaved ? { href: '#/saved', label: 'View saved' } : null });
    if (mapCtl) { mapCtl.render(); renderMapList(); }
    if (current.path === '/saved' || X.F.saved) refreshResults(true);
    updateChrome();
  }

  function copyCode(code) {
    const done = () => toast(`Copied ${code}`, { icon: 'copy' });
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(code).then(done, () => toast('Copy failed: select the code and copy it manually.', { icon: 'info' }));
    else {
      const ta = document.createElement('textarea'); ta.value = code; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch { toast('Copy failed: select the code manually.', { icon: 'info' }); }
      ta.remove();
    }
  }

  // ==================================================================
  // Shared bits: cards, filters
  // ==================================================================
  function saveBtn(p, cls = 'save-btn') {
    const s = store.isSaved(p.id);
    return `<button class="${cls}" data-save="${p.id}" aria-pressed="${s}" aria-label="${s ? 'Remove ' + esc(p.name) + ' from' : 'Save ' + esc(p.name) + ' to'} Saved Places">${icon('heart')}</button>`;
  }
  function ratingHTML(p) {
    return p.rating != null
      ? `<span class="rating">${icon('star', 'fill')}${p.rating.toFixed(1)}<span class="muted" style="font-weight:500">&nbsp;demo</span></span>`
      : `<span class="muted">No rating yet</span>`;
  }
  function tagChip(k, demo) {
    const t = X.TAG[k];
    const label = t.label + (k === 'halal' ? ' (demo)' : '');
    return `<span class="tag" ${demo ? 'title="Demo tag: not verified"' : ''}>${icon(t.icon)}${esc(label)}</span>`;
  }
  function dealBadge(o) {
    return `<span class="badge badge-deal">${icon('tag', 'icon-sm')}${esc(o.badge)}${o.demo ? '<span class="badge-demo-suffix" style="font-weight:600;opacity:.8"> · preview</span>' : ''}</span>`;
  }
  function card(p, o = {}) {
    const off = p.offers[0];
    const reason = o.reason ? X.reasonFor(p) : '';
    const promo = o.promo;
    return `<article class="card pcard${promo ? ' sponsored' : ''}${p.soon ? ' soon' : ''}">
      <a class="pcard-link" href="#/place/${p.id}" aria-label="${esc(p.name)}, ${esc(X.CAT_LABEL[p.cat])} in ${esc(p.area)}${p.soon ? ' (coming soon to Explora)' : ''}${promo ? ' (sponsored)' : ''}" ${promo ? `data-promo="${esc(promo.id)}"` : ''}></a>
      <div class="pcard-media">
        <img src="${p.photo}" alt="" loading="lazy" decoding="async">
        ${p.soon ? `<span class="badge badge-soon">${icon('clock', 'icon-sm')}Coming soon</span>` : off ? dealBadge(off) : ''}${promo ? '<span class="badge badge-sponsored">Sponsored</span>' : ''}
        <span class="photo-label">Illustrative photo</span>
      </div>
      ${saveBtn(p)}
      <div class="pcard-body">
        <h3 class="pcard-title">${esc(p.name)}</h3>
        <div class="pcard-sub">${esc(X.CAT_LABEL[p.cat])} · ${esc(p.area)}</div>
        <div class="meta-row"><span>${icon('walk')}${p.walk} min · ${X.distText(p)}</span></div>
        <div class="meta-row"><span>${icon('wallet')}${X.priceText(p)}</span>${ratingHTML(p)}</div>
        ${!o.compact && p.tags.length ? `<div class="tags-row">${p.tags.slice(0, 3).map(t => tagChip(t, p.tagsDemo.has(t))).join('')}</div>` : ''}
        ${promo ? `<div class="reason">${icon('sparkle', 'icon-sm')}${esc(promo.headline)}</div>` : reason ? `<div class="reason">${icon('sparkle', 'icon-sm')}${esc(reason)}</div>` : ''}
      </div>
    </article>`;
  }
  function catChips(extraCls = '', active = X.F.cat) {
    return `<div class="chips scroll ${extraCls}" role="group" aria-label="Category">${X.CATS.map(c =>
      `<button class="chip" data-f="cat" data-v="${c.k}" aria-pressed="${active === c.k}">${icon(c.icon)}${c.label}</button>`).join('')}</div>`;
  }
  function filterForm(F = X.F) {
    const radio = (key, opts) => opts.map(o => `<button class="chip" data-f="${key}" data-v="${o.k}" aria-pressed="${String(F[key]) === o.k}">${o.label}</button>`).join('');
    return `
      <fieldset><legend>Category</legend><div class="chips">
        ${X.CATS.map(c => `<button class="chip" data-f="cat" data-v="${c.k}" aria-pressed="${F.cat === c.k}">${c.label}</button>`).join('')}
        ${Object.entries(X.GROUPS).map(([k, g]) => `<button class="chip" data-f="cat" data-v="${k}" aria-pressed="${F.cat === k}">${g.label}</button>`).join('')}
      </div></fieldset>
      <fieldset><legend>Price per person</legend><div class="chips">${radio('price', X.PRICE_OPTS)}</div></fieldset>
      <fieldset><legend>Walk from Monash</legend><div class="chips">${radio('walk', X.WALK_OPTS)}</div></fieldset>
      <fieldset><legend>Rating</legend><div class="chips">${radio('rating', X.RATING_OPTS)}</div></fieldset>
      <fieldset><legend>Show only</legend>
        <label class="check"><input type="checkbox" data-f="deals" ${F.deals ? 'checked' : ''}> Places with student deals</label>
        <label class="check"><input type="checkbox" data-f="saved" ${F.saved ? 'checked' : ''}> My saved places</label>
      </fieldset>
      <fieldset><legend>Practical tags</legend><div class="chips">
        ${X.TAGS.map(t => `<button class="chip" data-f="tag" data-v="${t.k}" aria-pressed="${F.tags.includes(t.k)}">${icon(t.icon)}${t.label}</button>`).join('')}
      </div></fieldset>
      <p class="small muted">Prices, ratings and tags are demo data for a small curated set of places, so those filters narrow the list a lot.</p>`;
  }
  function activePills() {
    const F = X.F, pills = [];
    const lab = (opts, k) => (opts.find(o => o.k === String(k)) || {}).label;
    if (F.q) pills.push(['q', '', `“${F.q}”`]);
    if (F.cat !== 'all') pills.push(['cat', 'all', X.GROUPS[F.cat] ? X.GROUPS[F.cat].label : X.CATS.find(c => c.k === F.cat)?.label]);
    if (F.price !== 'any') pills.push(['price', 'any', lab(X.PRICE_OPTS, F.price)]);
    if (F.walk !== 'any') pills.push(['walk', 'any', lab(X.WALK_OPTS, F.walk) + ' walk']);
    if (F.rating !== 'any') pills.push(['rating', 'any', lab(X.RATING_OPTS, F.rating) + ' rating']);
    if (F.deals) pills.push(['deals', '', 'Deals only']);
    if (F.saved) pills.push(['saved', '', 'Saved only']);
    F.tags.forEach(t => pills.push(['tag', t, X.TAG[t].label]));
    if (!pills.length) return '';
    return `<div class="active-filters" aria-label="Active filters">${pills.map(([f, v, l]) =>
      `<button data-remove="${f}" data-v="${esc(v)}" aria-label="Remove filter ${esc(l)}">${esc(l)} ${icon('x', 'icon-sm')}</button>`).join('')}
      <button data-action="clear-filters" class="link" style="border:0;background:none">Clear all</button></div>`;
  }
  function emptyState() {
    return `<div class="card empty">
      <div class="empty-icon">${icon('search')}</div>
      <h3>No places match these filters</h3>
      <p>Try removing a filter, searching a broader word such as “coffee” or “noodles”, or walking a bit further. Remember that price, rating and tag filters only cover the curated demo places.</p>
      <div class="actions"><button class="btn btn-primary" data-action="clear-filters">Clear all filters</button><a class="btn btn-secondary" href="#/map">Open the map</a></div>
    </div>`;
  }

  // filter changes (from any filter UI)
  function setFilter(f, v, checked) {
    const F = X.F;
    if (f === 'cat') F.cat = v;
    else if (f === 'price' || f === 'walk' || f === 'rating') F[f] = v;
    else if (f === 'deals' || f === 'saved') F[f] = checked;
    else if (f === 'tag') F.tags = F.tags.includes(v) ? F.tags.filter(t => t !== v) : [...F.tags, v];
    else if (f === 'sort') F.sort = v;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('button[data-f]');
    if (b) { setFilter(b.dataset.f, b.dataset.v); afterFilterChange(b); return; }
    const r = e.target.closest('[data-remove]');
    if (r) {
      const f = r.dataset.remove, F = X.F;
      if (f === 'q') { F.q = ''; } else if (f === 'tag') F.tags = F.tags.filter(t => t !== r.dataset.v);
      else if (f === 'deals' || f === 'saved') F[f] = false; else F[f] = r.dataset.v;
      afterFilterChange(null); return;
    }
    if (e.target.closest('[data-action="clear-filters"]')) { X.F = { ...X.defaultFilters(), sort: X.F.sort }; afterFilterChange(null); }
  });
  document.addEventListener('change', e => {
    const c = e.target.closest('input[data-f], select[data-f]');
    if (!c) return;
    setFilter(c.dataset.f, c.value, c.checked);
    afterFilterChange(c);
  });
  function afterFilterChange(el) {
    const focusKey = el ? `[data-f="${el.dataset.f}"]${el.dataset.v ? `[data-v="${el.dataset.v}"]` : ''}` : null;
    const inSheet = el && el.closest('dialog');
    if (current.path === '/explore' || current.path === '/map') syncUrl(current.path);
    refreshResults();
    if (inSheet && dlg.open) renderFilterSheet();
    if (focusKey) {
      const root = inSheet ? dlg : main;
      const t = root.querySelector(focusKey);
      t && t.focus({ preventScroll: true });
    }
    updateChrome();
  }
  let refreshResults = () => rerender();

  // ==================================================================
  // HOME
  // ==================================================================
  let heroTimer = null, heroIdx = 0;
  function viewHome() {
    main.dataset.title = 'Student deals & spots around Sunway';
    const slides = heroSlides();
    if (heroIdx >= slides.length) heroIdx = 0;
    main.innerHTML = `<div class="container">
      <section class="hero" aria-roledescription="carousel" aria-label="Featured">
        <div class="hero-track" id="heroTrack">
          ${slides.map((s, i) => `<div class="slide ${i === heroIdx ? 'active' : ''}" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${slides.length}" ${i === heroIdx ? '' : 'aria-hidden="true"'}>
            <div class="slide-copy">
              <span class="eyebrow">${s.promoId ? `<span class="badge badge-sponsored" style="position:static">Sponsored</span> ` : ''}${esc(s.eyebrow)}</span>
              ${i === 0 ? `<h1>${esc(s.title)}</h1>` : `<h2 style="font-size:clamp(26px,3.6vw,40px)">${esc(s.title)}</h2>`}
              <p>${esc(s.text)}</p>
              <a class="btn btn-primary" href="${esc(s.href)}" ${i === heroIdx ? '' : 'tabindex="-1"'} ${s.promoId ? `data-promo="${esc(s.promoId)}"` : ''}>${esc(s.cta)} ${icon('right')}</a>
            </div>
            <div class="slide-media"><img src="${esc(s.photo)}" alt="${esc(s.alt)}" ${i ? 'loading="lazy"' : ''}>${s.illustrative === false ? '' : '<span class="photo-label">Illustrative photo</span>'}</div>
          </div>`).join('')}
        </div>
        <div class="hero-dots" role="group" aria-label="Choose slide">
          ${slides.map((s, i) => `<button data-slide="${i}" aria-label="Show slide ${i + 1}: ${esc(s.title)}" aria-current="${i === heroIdx}"></button>`).join('')}
        </div>
      </section>

      ${catChips('home-chips')}

      <nav class="quick-actions" aria-label="Quick actions">
        <a class="qa qa-scan" href="#/scan"><span class="qa-icon">${icon('scan')}</span><span><strong>Scan to check in</strong><small>Stamp, coins and cashback at partner stores</small></span></a>
        <a class="qa qa-spin" href="#/spin"><span class="qa-icon">${icon('wheel')}</span><span><strong>Spin the wheel</strong><small>Can't decide? Let Explora pick</small></span></a>
        <a class="qa qa-pass" href="#/passport"><span class="qa-icon">${icon('passport')}</span><span><strong>Passport &amp; quests</strong><small>Collect stamps, finish weekly quests</small></span></a>
        <a class="qa qa-pin" href="#/map?pin=1"><span class="qa-icon">${icon('pin')}</span><span><strong>Add your own map pin</strong><small>Mark study spots and meet-up points</small></span></a>
      </nav>

      <div id="homeStrip"></div>

      <section class="section" aria-labelledby="recsTitle">
        <div class="section-head">
          <div><h2 id="recsTitle">Your recommendations</h2><p id="recsSub"></p></div>
          <a class="link" href="#/explore?${filtersToQuery({ ...X.defaultFilters(), cat: X.F.cat })}" id="seeAllRecs">See all ${icon('right', 'icon-sm')}</a>
        </div>
        <div class="rec-row" id="recs"></div>
      </section>

      <section class="section" aria-labelledby="tipsTitle">
        <div class="section-head">
          <div><h2 id="tipsTitle">New to Sunway? Quick tips</h2><p>Short guides for your first weeks around campus.</p></div>
          <a class="link header-only" href="#/new">All guides ${icon('right', 'icon-sm')}</a>
        </div>
        <div class="tips">${X.guides.map(g => `
          <a class="tip accent-${g.accent}" href="#/guide/${g.id}">
            <span class="tip-icon">${icon(g.icon === 'route' ? 'route' : g.icon)}</span>
            <h3>${esc(g.title)}</h3><p>${esc(g.summary)}</p>
            <span class="more">Read guide ${icon('right', 'icon-sm')}</span>
          </a>`).join('')}</div>
      </section>

      <section class="section" aria-labelledby="exploreTitle">
        <div class="section-head">
          <div><h2 id="exploreTitle">Explore Sunway</h2><p>Every place in our list, with walking times from Monash.</p></div>
          <div class="segmented" role="group" aria-label="View">
            <a href="#/explore" aria-current="page">${icon('grid', 'icon-sm')} List</a>
            <a href="#/map">${icon('map', 'icon-sm')} Map</a>
          </div>
        </div>
        ${catChips('explore-chips-desktop')}
        <div class="chips" style="margin:12px 0 18px" role="group" aria-label="Quick filters">
          <button class="chip" data-f="deals" data-quick aria-pressed="${X.F.deals}">${icon('tag')}Deals only</button>
          <button class="chip" data-f="price" data-v="${X.F.price === 'u15' ? 'any' : 'u15'}" aria-pressed="${X.F.price === 'u15'}">${icon('wallet')}Under RM15</button>
          <button class="chip" data-f="walk" data-v="${X.F.walk === '10' ? 'any' : '10'}" aria-pressed="${X.F.walk === '10'}">${icon('walk')}≤ 10 min walk</button>
          <button class="chip" data-f="tag" data-v="power" aria-pressed="${X.F.tags.includes('power')}">${icon('plug')}Power outlets</button>
          <button class="chip" data-f="saved" data-quick aria-pressed="${X.F.saved}">${icon('heart')}Saved</button>
          <a class="chip" href="#/explore?${filtersToQuery()}">${icon('filter')}More filters</a>
        </div>
        <div id="homeResults"></div>
      </section>

      ${X.backend.merchant ? '' : `<section class="vendor-band" aria-labelledby="vendorTitle">
        <div class="vendor-band-icon">${icon('bag')}</div>
        <div><h2 id="vendorTitle">Run a café, restaurant or shop in Sunway?</h2>
          <p>Become an Explora vendor: post student deals, check in vouchers at your counter and give out Passport stamps. Live now at Sunway Pyramid, Sunway Square, Sunway Geo Avenue and Monash.</p></div>
        <a class="btn btn-primary" href="#/merchant">Become a vendor ${icon('right', 'icon-sm')}</a>
      </section>`}
    </div>`;
    refreshResults = renderHomeResults;
    renderHomeResults();
    if (X.rewards) X.rewards.homeStrip($('#homeStrip'));
    startHero();
    if (slides[heroIdx] && slides[heroIdx].promoId) X.backend.trackPromo(slides[heroIdx].promoId, 'impression');
  }
  // paid "featured banner" promotions go first in the hero carousel
  function heroSlides() {
    const promos = (X.backend.promotions || []).filter(p => p.placement_type === 'featured_banner').slice(0, 3).map(pr => {
      const place = pr.place_id ? X.byId[pr.place_id] : null;
      const deal = pr.deal_id ? X.offerById[pr.deal_id] : null;
      const cats = window.EXPLORA_PHOTOS.byCategory;
      return {
        promoId: pr.id,
        eyebrow: pr.merchant_name + (pr.zone ? ' · ' + pr.zone : ''),
        title: pr.headline,
        text: deal ? deal.title : (place ? `${X.CAT_LABEL[place.cat]} · ${place.walk} min walk from Monash` : ''),
        cta: deal ? 'View deal' : 'View place',
        href: deal ? '#/deal/' + deal.id : place ? '#/place/' + place.id : '#/deals',
        photo: place ? place.photo : pr.logo_url || window.EXPLORA_PHOTOS.dir + (cats[pr.category] || cats.Food)[0] + '.jpg',
        illustrative: !(!place && pr.logo_url),
        alt: '',
      };
    });
    return promos.concat(SITE.hero);
  }
  // quick toggles on home use data-quick: flip the boolean
  document.addEventListener('click', e => {
    const q = e.target.closest('[data-quick]');
    if (q) { e.stopImmediatePropagation(); X.F[q.dataset.f] = !X.F[q.dataset.f]; afterFilterChange(q); }
  }, true);

  function recsFor(cat) {
    const cats = X.catsFor(cat);
    let list = X.places.filter(p => p.curated && (!cats || cats.includes(p.cat)));
    list.sort((a, b) => (b.featured - a.featured) || ((b.rating || 0) - (a.rating || 0)));
    if (list.length < 4) list = list.concat(X.places.filter(p => !p.curated && (!cats || cats.includes(p.cat))).sort((a, b) => a.km - b.km)).slice(0, 8);
    return list.slice(0, 8);
  }
  function renderHomeResults() {
    if (current.path !== '/') return;
    // recommendations follow the category chip
    const recs = recsFor(X.F.cat);
    const cl = X.F.cat === 'all' ? '' : (X.GROUPS[X.F.cat]?.label || X.CATS.find(c => c.k === X.F.cat)?.label);
    $('#recsSub').textContent = cl ? `Curated ${cl.toLowerCase()} picks for students.` : 'Curated picks from the Explora team, based on budget, distance and vibe.';
    $('#seeAllRecs').href = '#/explore?' + filtersToQuery({ ...X.defaultFilters(), cat: X.F.cat });
    // paid "sponsored card" promotions lead the row (only for stores in the directory)
    const cats = X.catsFor(X.F.cat);
    const sponsored = (X.backend.promotions || []).filter(pr => pr.placement_type === 'sponsored_card' && pr.place_id && X.byId[pr.place_id] && (!cats || cats.includes(X.byId[pr.place_id].cat))).slice(0, 2);
    const sp = sponsored.map(pr => ({ p: X.byId[pr.place_id], promo: pr }));
    const rows = sp.concat(recs.filter(p => !sp.some(x => x.p.id === p.id)).map(p => ({ p }))).slice(0, 8);
    $('#recs').innerHTML = rows.length ? rows.map((r, i) => `<div class="${i >= 4 ? 'rec-extra' : ''}">${card(r.p, { reason: true, compact: true, promo: r.promo })}</div>`).join('') : '<p class="muted">No recommendations in this category yet.</p>';
    sp.slice(0, 4).forEach(r => X.backend.trackPromo(r.promo.id, 'impression'));
    // hide recs 5–8 on wide screens (4 across)
    $$('.rec-extra').forEach(el => el.classList.toggle('hide-wide', true));
    $$('.home-chips .chip, .explore-chips-desktop .chip').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.v === X.F.cat)));
    // quick filter state
    $$('[data-quick]').forEach(c => c.setAttribute('aria-pressed', String(X.F[c.dataset.f])));
    const qp = $('[data-f="price"][data-v]', main.querySelector('[aria-label="Quick filters"]'));
    if (qp) { qp.setAttribute('aria-pressed', String(X.F.price === 'u15')); qp.dataset.v = X.F.price === 'u15' ? 'any' : 'u15'; }
    const qw = $('[data-f="walk"][data-v]', main.querySelector('[aria-label="Quick filters"]'));
    if (qw) { qw.setAttribute('aria-pressed', String(X.F.walk === '10')); qw.dataset.v = X.F.walk === '10' ? 'any' : '10'; }
    const qt = $('[data-f="tag"][data-v="power"]', main.querySelector('[aria-label="Quick filters"]'));
    if (qt) qt.setAttribute('aria-pressed', String(X.F.tags.includes('power')));

    const res = X.results();
    $('#homeResults').innerHTML = res.length
      ? `${activePills()}<div class="grid">${res.slice(0, 8).map(p => card(p)).join('')}</div>
         <div class="load-more" style="gap:10px;flex-wrap:wrap">
           <a class="btn btn-primary" href="#/explore?${filtersToQuery()}">See all ${res.length} results ${icon('right')}</a>
           <a class="btn btn-secondary" href="#/map?${filtersToQuery()}">${icon('map')} Open map view</a>
         </div>`
      : activePills() + emptyState();
  }
  function startHero() {
    clearInterval(heroTimer);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    heroTimer = setInterval(() => {
      if (current.path !== '/' || document.hidden) return;
      const t = $('#heroTrack');
      if (!t || t.matches(':hover') || t.contains(document.activeElement)) return;
      showSlide((heroIdx + 1) % $$('#heroTrack .slide').length);
    }, 6500);
  }
  function showSlide(i) {
    heroIdx = i;
    $$('#heroTrack .slide').forEach((s, j) => {
      s.classList.toggle('active', j === i);
      if (j === i) s.removeAttribute('aria-hidden'); else s.setAttribute('aria-hidden', 'true');
      const a = s.querySelector('a'); if (j === i) a.removeAttribute('tabindex'); else a.setAttribute('tabindex', '-1');
    });
    $$('.hero-dots button').forEach((b, j) => b.setAttribute('aria-current', String(j === i)));
    const s = heroSlides()[i];
    if (s && s.promoId) X.backend.trackPromo(s.promoId, 'impression');
  }
  document.addEventListener('click', e => { const d = e.target.closest('[data-slide]'); if (d) { showSlide(+d.dataset.slide); startHero(); } });

  // ==================================================================
  // EXPLORE (list)
  // ==================================================================
  let shown = 24;
  function exploreTitle() {
    const F = X.F;
    if (F.q) return `Results for “${F.q}”`;
    if (X.GROUPS[F.cat]) return X.GROUPS[F.cat].label;
    if (F.cat !== 'all') return X.CATS.find(c => c.k === F.cat)?.label || 'Explore';
    return 'Explore Sunway';
  }
  function viewExplore() {
    shown = 24;
    main.dataset.title = exploreTitle();
    main.innerHTML = `<div class="container">
      <div class="page-head">
        <div><h1 id="exTitle">${esc(exploreTitle())}</h1><p>Walking times are straight-line estimates from the Monash campus at about 80 m a minute.</p></div>
      </div>
      <div class="explore-layout">
        <aside class="card filters filters-aside" aria-label="Filters">
          <div class="filters-head"><h2 style="font-size:18px">Filters</h2><button class="link" data-action="clear-filters">Clear</button></div>
          <div id="filterAside"></div>
        </aside>
        <div>
          <div class="toolbar">
            <span class="count" id="exCount" aria-live="polite"></span>
            <button class="btn btn-secondary btn-sm filter-btn" data-action="filters">${icon('filter')} Filters <span id="fcount"></span></button>
            <label class="sr-only" for="sortSel">Sort by</label>
            <select class="select" id="sortSel" data-f="sort">${X.SORT_OPTS.map(o => `<option value="${o.k}" ${X.F.sort === o.k ? 'selected' : ''}>${o.label}</option>`).join('')}</select>
            <div class="segmented" role="group" aria-label="View">
              <a href="#/explore" aria-current="page">${icon('grid', 'icon-sm')} List</a>
              <a href="#/map?${filtersToQuery()}" id="toMap">${icon('map', 'icon-sm')} Map</a>
            </div>
            <button class="btn btn-secondary btn-sm" data-action="spin" title="Pick a random place from these results">${icon('wheel')} Spin the wheel</button>
          </div>
          <div id="exPills"></div>
          <div id="exGrid"></div>
        </div>
      </div></div>`;
    refreshResults = renderExploreResults;
    renderExploreResults();
  }
  function renderExploreResults(keepShown) {
    if (current.path !== '/explore') return;
    if (!keepShown) shown = Math.max(24, keepShown === true ? shown : 24);
    const res = X.results();
    $('#exTitle').textContent = exploreTitle();
    main.dataset.title = exploreTitle();
    $('#filterAside').innerHTML = filterForm();
    $('#exCount').textContent = `${res.length} place${res.length === 1 ? '' : 's'}`;
    const n = X.activeFilterCount();
    $('#fcount').textContent = n ? `(${n})` : '';
    $('#sortSel').value = X.F.sort;
    $('#toMap').href = '#/map?' + filtersToQuery();
    $('#exPills').innerHTML = activePills();
    $('#exGrid').innerHTML = res.length
      ? `<div class="grid">${res.slice(0, shown).map(p => card(p)).join('')}</div>
         ${res.length > shown ? `<div class="load-more"><button class="btn btn-secondary" id="moreBtn">Show more (${res.length - shown} left)</button></div>` : ''}`
      : emptyState();
    const mb = $('#moreBtn');
    if (mb) mb.addEventListener('click', () => { shown += 24; renderExploreResults(true); });
  }

  // mobile filter sheet
  function renderFilterSheet() {
    const n = X.results().length;
    dlg.innerHTML = `<div class="dlg-body sheet">
      <div class="dlg-head"><h2>Filters</h2><button class="icon-btn" data-close aria-label="Close filters">${icon('x')}</button></div>
      <div class="filters" style="position:static;max-height:none;padding:0">${filterForm()}</div>
      <div class="dlg-actions" style="position:sticky;bottom:-24px;background:var(--surface-solid);padding:12px 0">
        <button class="btn btn-ghost" data-action="clear-filters">Clear all</button>
        <button class="btn btn-primary" data-close>Show ${n} result${n === 1 ? '' : 's'}</button>
      </div></div>`;
  }
  function openFilterSheet() {
    renderFilterSheet();
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('[data-close]').focus();
  }

  // ==================================================================
  // MAP
  // ==================================================================
  let mapSelected = null;
  let sharedPin = null; // a pin a friend sent in chat: #/map?at=lat,lng&label=…&icon=…&color=…
  function sharedPinFrom(q) {
    const at = (q.get('at') || '').split(',').map(Number);
    if (at.length !== 2 || !at.every(Number.isFinite)) return null;
    const [lat, lng] = at;
    if (lat < 2.9 || lat > 3.25 || lng < 101.45 || lng > 101.75) return null;
    const icon = X.PIN_ICON[q.get('icon')] ? q.get('icon') : 'star';
    const color = X.PIN_COLOR[q.get('color')] ? q.get('color') : 'orange';
    return { lat, lng, icon, color, label: String(q.get('label') || 'Shared pin').trim().slice(0, 40) || 'Shared pin' };
  }
  X.sharedPinLink = p => `#/map?at=${(+p.lat).toFixed(6)},${(+p.lng).toFixed(6)}&label=${encodeURIComponent(p.label)}&icon=${encodeURIComponent(p.icon || 'star')}&color=${encodeURIComponent(p.color || 'orange')}`;
  function viewMap(focusId, shared) {
    main.dataset.title = 'Map';
    main.innerHTML = `<div class="container">
      <div class="page-head">
        <div><h1>Map</h1><p class="map-intro">Explora is live at <strong>Sunway Pyramid</strong>, <strong>Sunway Square</strong>, <strong>Sunway Geo Avenue</strong> and <strong>Monash</strong>. Grey places are coming soon.</p></div>
        <div class="segmented" role="group" aria-label="View">
          <a href="#/explore?${filtersToQuery()}" id="toList">${icon('grid', 'icon-sm')} List</a>
          <a href="#/map" aria-current="page">${icon('map', 'icon-sm')} Map</a>
        </div>
      </div>
      <div class="map-toolbar">
        ${catChips('', X.F.cat)}
        <div class="chips" style="flex-wrap:nowrap">
          <button class="chip" data-f="saved" data-quickmap aria-pressed="${X.F.saved}">${icon('heart')}Saved only</button>
          <button class="chip" data-f="deals" data-quickmap aria-pressed="${X.F.deals}">${icon('tag')}Deals only</button>
          <button class="chip" data-action="filters">${icon('filter')}Filters <span id="fcount"></span></button>
        </div>
        <div class="chips pin-tools" style="flex-wrap:nowrap">
          <button class="chip chip-accent" data-action="add-pin">${icon('plus')}Add pin</button>
          <button class="chip" data-action="my-pins">${icon('pin')}My pins <span id="pinCount"></span></button>
          <a class="chip" href="#/spin?from=results">${icon('wheel')}Spin</a>
        </div>
      </div>
      <div id="mapPills" style="margin-top:12px"></div>
      <div class="pin-banner" id="pinBanner" role="status" hidden></div>
      <div class="map-page">
        <div class="map-wrap" id="mapWrap"></div>
        <aside class="map-side" aria-label="Map results">
          <div class="map-preview-slot" id="mapPreview"></div>
          <div class="card map-list-card" style="display:flex;flex-direction:column;min-height:0;flex:1">
            <div style="padding:14px 16px 8px;display:flex;justify-content:space-between;align-items:baseline"><h2 style="font-size:17px" id="mapCount"></h2><span class="small muted">Tap to locate</span></div>
            <div class="map-list" id="mapList"></div>
          </div>
        </aside>
      </div></div>`;
    mapSelected = null;
    sharedPin = shared || null;
    mapCtl = X.createMap($('#mapWrap'), {
      getPlaces: () => X.results(),
      getPins: () => X.pins.items,
      getShared: () => sharedPin,
      onSelect: key => { mapSelected = key; renderPreview(key); renderMapList(); },
    });
    X.pinsUI.host = {
      render: () => { if (!mapCtl) return; mapCtl.render(); pinCount(); if (mapSelected && mapSelected[0] === 'u') renderPreview(mapSelected); },
      focus: pin => { if (!mapCtl || !pin) return; mapSelected = 'u' + pin.id; mapCtl.focusPoint(pin.lat, pin.lng, mapSelected); renderPreview(mapSelected); renderMapList(); },
      clearPreview: () => { $('#mapPreview').innerHTML = ''; mapSelected = null; if (mapCtl) mapCtl.clear(); },
      place: (cb, text) => startAddPin(cb, text),
    };
    const seq = X.ui.token();
    X.pins.load().then(() => { if (X.ui.alive(seq) && mapCtl) { mapCtl.render(); pinCount(); } }, () => {});
    refreshResults = () => { if (current.path !== '/map') return; mapCtl.render(); renderMapList(); renderMapChrome(); };
    renderMapList();
    renderMapChrome();
    if (sharedPin) {
      requestAnimationFrame(() => requestAnimationFrame(() => { if (!mapCtl) return; mapSelected = 'shared'; mapCtl.focusPoint(sharedPin.lat, sharedPin.lng, 'shared'); renderPreview('shared'); }));
    } else if (focusId && X.byId[+focusId]) {
      const p = X.byId[+focusId];
      if (!X.MAP.inBounds(p.lat, p.lng)) toast(`${p.name} is outside the area Explora covers for now. Coming soon!`, { icon: 'info' });
      // make sure the focused place is visible with the current filters
      if (!X.matches(p)) { X.F = X.defaultFilters(); syncUrl('/map'); mapCtl.render(); renderMapList(); renderMapChrome(); }
      requestAnimationFrame(() => requestAnimationFrame(() => { mapCtl.focusPlace(p); mapSelected = p.approx ? 'm' + p.area : 'p' + p.id; renderPreview(mapSelected); renderMapList(); }));
    }
  }
  document.addEventListener('click', e => {
    const q = e.target.closest('[data-quickmap]');
    if (q) { e.stopImmediatePropagation(); X.F[q.dataset.f] = !X.F[q.dataset.f]; afterFilterChange(q); }
  }, true);
  function pinCount() { const c = $('#pinCount'); if (c) c.textContent = X.pins.items.length ? `(${X.pins.items.length})` : ''; }
  function startAddPin(cb, text) {
    if (!mapCtl) return;
    const done = cb || (pos => X.pinsUI.form({ lat: pos.lat, lng: pos.lng }, saved => { X.pinsUI.host.render(); X.pinsUI.host.focus(saved); }));
    const b = $('#pinBanner');
    b.hidden = false;
    b.innerHTML = `${icon('pin')}<span>${esc(text || 'Tap the map where you want your pin.')}</span>
      <button class="btn btn-secondary btn-sm" data-action="drop-centre">Use map centre</button>
      <button class="btn btn-ghost btn-sm" data-action="cancel-pin">Cancel</button>`;
    mapCtl.setAddMode(pos => {
      stopAddPin();
      const MB = { lat: [2.9, 3.25], lng: [101.45, 101.75] };
      if (pos.lat < MB.lat[0] || pos.lat > MB.lat[1] || pos.lng < MB.lng[0] || pos.lng > MB.lng[1]) { toast('Pins have to be around Sunway.', { icon: 'info' }); return; }
      done(pos);
    });
    $('#mapWrap').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function stopAddPin() {
    const b = $('#pinBanner'); if (b) { b.hidden = true; b.innerHTML = ''; }
    if (mapCtl) mapCtl.setAddMode(null);
  }
  function renderMapChrome() {
    $$('.map-toolbar [data-f="cat"]').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.v === X.F.cat)));
    $$('[data-quickmap]').forEach(c => c.setAttribute('aria-pressed', String(X.F[c.dataset.f])));
    const n = X.activeFilterCount();
    $('#fcount').textContent = n ? `(${n})` : '';
    $('#mapPills').innerHTML = activePills();
    $('#toList').href = '#/explore?' + filtersToQuery();
  }
  function renderMapList() {
    if (current.path !== '/map') return;
    const res = X.results();
    $('#mapCount').textContent = `${res.length} place${res.length === 1 ? '' : 's'}`;
    $('#mapList').innerHTML = res.length ? res.slice(0, 150).map(p => `
      <button data-locate="${p.id}" class="${mapSelected === 'p' + p.id ? 'sel' : ''}${p.soon ? ' soon' : ''}">
        <img src="${p.photo}" alt="" loading="lazy">
        <span><span class="nm">${esc(p.name)}</span><br><span class="sb">${p.soon ? '<span class="soon-text">Coming soon</span> · ' : ''}${esc(X.CAT_LABEL[p.cat])} · ${p.walk} min walk${p.offers.length ? ' · ' + esc(p.offers[0].badge) : ''}</span></span>
        ${store.isSaved(p.id) ? `<span class="saved-mark" aria-label="Saved">${icon('heart', 'fill')}</span>` : '<span></span>'}
      </button>`).join('') + (res.length > 150 ? `<p class="small muted" style="padding:8px">Showing the first 150. Narrow the filters to see more.</p>` : '')
      : `<div class="empty" style="padding:24px"><p>No places match. </p><button class="btn btn-secondary btn-sm" data-action="clear-filters">Clear filters</button></div>`;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-locate]');
    if (!b || !mapCtl) return;
    const p = X.byId[+b.dataset.locate];
    if (!X.MAP.inBounds(p.lat, p.lng)) toast(`${p.name} is outside the area Explora covers for now. Coming soon!`, { icon: 'info' });
    mapCtl.focusPlace(p);
    mapSelected = 'p' + p.id;
    renderPreview('p' + p.id, p);
    renderMapList();
    $('#mapWrap').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  function renderPreview(key, forcePlace) {
    const box = $('#mapPreview');
    if (!box) return;
    const close = `<button class="icon-btn" data-action="close-preview" aria-label="Close preview" style="width:36px;height:36px">${icon('x')}</button>`;
    let html = '';
    if (forcePlace || key[0] === 'p') {
      const p = forcePlace || X.byId[+key.slice(1)];
      const o = p.offers[0];
      html = `<div class="preview-top${p.soon ? ' soon' : ''}"><img src="${p.photo}" alt="">
          <div><h3 style="font-size:16px">${esc(p.name)}</h3><div class="small muted">${esc(X.CAT_LABEL[p.cat])} · ${esc(p.area)}${p.approx ? ' (mall location)' : ''}</div>
          <div class="meta-row" style="margin-top:4px"><span>${icon('walk')}${p.walk} min walk · ${X.distText(p)}</span></div></div>${close}</div>
        ${p.soon ? `<div class="soon-note">${icon('clock', 'icon-sm')}<span><strong>Coming soon.</strong> Explora isn't live here yet: deals and check-ins start at Pyramid, Square, Geo and Monash.</span></div>`
          : `<div class="small">${o ? `${dealBadge(o)} <span style="margin-left:6px">${esc(o.title)}</span>` : '<span class="muted">No current student offer</span>'}</div>`}
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <a class="btn btn-primary btn-sm" href="#/place/${p.id}">View details ${icon('right', 'icon-sm')}</a>
          ${saveBtn(p, 'btn btn-secondary btn-sm save-toggle').replace(`${icon('heart')}</button>`, `${icon('heart')} ${store.isSaved(p.id) ? 'Saved' : 'Save'}</button>`)}
          <a class="btn btn-ghost btn-sm" href="${p.mapsUrl}" target="_blank" rel="noopener">${icon('external', 'icon-sm')} Directions</a>
        </div>`;
    } else if (key[0] === 'm') {
      const area = key.slice(1);
      const list = X.results().filter(p => p.approx && p.area === area);
      html = `<div class="preview-top" style="grid-template-columns:1fr auto"><div><h3 style="font-size:16px">${esc(area)}</h3>
          <div class="small muted">${list.length} matching places · about ${list[0] ? list[0].walk : '?'} min walk. Shops are pinned at the mall entrance.</div></div>${close}</div>
        <div class="cluster">${list.map(p => `<button class="chip ${store.isSaved(p.id) ? 'on' : ''}" data-pick="${p.id}">${store.isSaved(p.id) ? icon('heart', 'fill') : ''}${esc(p.name)}${p.offers.length ? ' · ' + esc(p.offers[0].badge) : ''}</button>`).join('')}</div>`;
    } else if (key === 'shared') {
      if (!sharedPin) return void (box.innerHTML = '');
      html = X.pinsUI.sharedPreview(sharedPin);
    } else if (key[0] === 'u') {
      html = X.pinsUI.preview(key.slice(1));
      if (!html) return void (box.innerHTML = '');
    } else if (key === 'monash') {
      html = `<div class="preview-top" style="grid-template-columns:1fr auto"><div><h3 style="font-size:16px">Monash University Malaysia</h3>
        <div class="small muted">Jalan Lagoon Selatan, Bandar Sunway. All walking times in Explora are measured from here.</div></div>${close}</div>`;
    } else if (key[0] === 'b') {
      const b = X.MAP.BRT[+key.slice(1)];
      html = `<div class="preview-top" style="grid-template-columns:1fr auto"><div><h3 style="font-size:16px">${esc(b.name)}</h3>
        <div class="small muted">BRT Sunway Line station (elevated bus line).</div></div>${close}</div>
        <a class="link" href="#/guide/getting-around">Getting around guide ${icon('right', 'icon-sm')}</a>`;
    }
    box.innerHTML = `<div class="card preview" role="region" aria-label="Selected place">${html}</div>`;
  }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-action="close-preview"]')) { $('#mapPreview').innerHTML = ''; mapSelected = null; mapCtl && mapCtl.clear(); renderMapList(); }
    const pk = e.target.closest('[data-pick]');
    if (pk) { const p = X.byId[+pk.dataset.pick]; mapSelected = 'm' + p.area; renderPreview(null, p); }
  });

  // ==================================================================
  // PLACE DETAILS
  // ==================================================================
  function viewPlace(id) {
    const p = X.byId[id];
    if (!p) return viewNotFound();
    main.dataset.title = p.name;
    const saved = store.isSaved(p.id);
    const desc = p.desc || `${X.CAT_LABEL[p.cat]} in ${p.area}${p.cuisine ? `, listed for ${p.cuisine}` : ''}. The Explora team hasn't written a description or checked the details for this place yet.`;
    const where = p.unit ? `${p.area}, unit ${p.unit}` : (p.address || p.area);
    main.innerHTML = `<div class="container">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Explore</a>${icon('right', 'icon-sm')}<a href="#/explore?cat=${p.cat}">${esc(X.CATS.find(c => c.k === p.cat)?.label || p.cat)}</a>${icon('right', 'icon-sm')}<span aria-current="page">${esc(p.name)}</span></nav>
      <div class="detail">
        <div>
          <div class="gallery">${p.gallery.map((src, i) => `<figure><img src="${src}" alt="${i ? '' : 'Illustrative photo for ' + esc(p.name)}" ${i ? 'loading="lazy"' : ''}><span class="photo-label">Illustrative photo</span></figure>`).join('')}</div>
          <div class="detail-head">
            <div>
              <span class="eyebrow">${esc(X.CAT_LABEL[p.cat])}${p.cuisine ? ' · ' + esc(p.cuisine) : ''}</span>
              <h1 style="margin-top:6px">${esc(p.name)}</h1>
              <div class="meta-row" style="margin-top:8px;font-size:15px">
                <span>${icon('pin')}${esc(p.area)}</span><span>${icon('walk')}${p.walk} min walk from Monash</span><span>${icon('wallet')}${X.priceText(p)}</span>${ratingHTML(p)}
              </div>
            </div>
          </div>
          ${p.soon ? `<div class="soon-note soon-banner">${icon('clock')}<span><strong>Coming soon to Explora.</strong> We're live at Sunway Pyramid, Sunway Square, Sunway Geo Avenue and Monash first. Deals, check-ins and Passport stamps for ${esc(p.name)} will come later. You can still save it and get directions.</span></div>` : ''}
          <div class="detail-actions">
            ${saveBtn(p, 'btn btn-secondary save-toggle').replace(`${icon('heart')}</button>`, `${icon('heart')} ${saved ? 'Saved' : 'Save'}</button>`)}
            <a class="btn btn-primary" href="${p.mapsUrl}" target="_blank" rel="noopener">${icon('route')} Directions</a>
            <a class="btn btn-ghost" href="#/map?focus=${p.id}">${icon('map')} View on map</a>
            ${store.user() && X.backend.configured ? `<button class="btn btn-ghost" data-share-place="${p.id}">${icon('send')} Send to a friend</button>` : ''}
          </div>

          <div class="block"><h2>About</h2><div class="prose"><p>${esc(desc)}</p></div></div>

          ${p.offers.length ? `<div class="block"><h2>Student deals</h2><div class="stack">${p.offers.map(dealCard).join('')}</div></div>` : ''}

          <div class="block"><h2>Practical info</h2>
            ${p.tags.length ? `<div class="chips">${p.tags.map(t => tagChip(t, p.tagsDemo.has(t))).join('')}</div>
              <p class="small muted" style="margin-top:8px">${p.tagsDemo.size ? 'Tags marked here are demo information and have not been verified. ' : ''}${p.lateOSM ? 'Late-night is based on opening hours from OpenStreetMap.' : ''}</p>`
              : `<p class="muted">No practical tags yet (Wi-Fi, halal, air-con…). Ask staff, or check back after the team verifies this place.</p>`}
          </div>
        </div>

        <aside class="card facts" aria-label="Key facts">
          <div class="fact">${icon('pin')}<div><strong>Location</strong>${esc(where)}${p.approx ? '<br><span class="small muted">Pinned at the mall on the map.</span>' : ''}</div></div>
          <div class="fact">${icon('walk')}<div><strong>From Monash</strong>About ${p.walk} min walk (${X.distText(p)} straight line)</div></div>
          <div class="fact">${icon('wallet')}<div><strong>Price range</strong>${p.price ? `RM${p.price[0]}–${p.price[1]} per person <span class="badge badge-demo">demo</span>` : 'Not listed yet'}</div></div>
          <div class="fact">${icon('star')}<div><strong>Rating</strong>${p.rating != null ? `${p.rating.toFixed(1)} / 5 <span class="badge badge-demo">demo</span>` : 'No student ratings yet'}</div></div>
          <div class="fact">${icon('clock')}<div><strong>Hours</strong>${p.hours ? `${esc(p.hours)}<br><span class="small muted">From OpenStreetMap; may be out of date.</span>` : 'Not available. Check before you go.'}</div></div>
          ${p.phone ? `<div class="fact">${icon('call')}<div><strong>Phone</strong><a href="tel:${esc(p.phone.replace(/[^+\d]/g, ''))}">${esc(p.phone)}</a></div></div>` : ''}
          ${p.website ? `<div class="fact">${icon('external')}<div><strong>Website</strong><a href="${esc(p.website)}" target="_blank" rel="noopener">${esc(p.website.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a></div></div>` : ''}
          <div class="fact">${icon('info')}<div><strong>Source</strong><span class="small">${esc(p.source)}${p.source.includes('OpenStreetMap') ? ' · © OpenStreetMap contributors' : ''}</span></div></div>
          <a class="btn btn-primary btn-block" href="${p.mapsUrl}" target="_blank" rel="noopener">${icon('route')} Walking directions</a>
        </aside>
      </div></div>`;
  }

  // ==================================================================
  // DEALS
  // ==================================================================
  const KIND_LABEL = { paid: 'Paid voucher', free: 'Free voucher', cashback: 'Cashback' };
  function expiryText(o) { return o.expiry ? `Until ${X.fmtDate(o.expiry)}` : 'No end date'; }
  function priceHTML(o) {
    if (o.price > 0) return `<strong>${X.fmtRM(o.price)}</strong>${o.original ? ` <s class="muted">${X.fmtRM(o.original)}</s>` : ''}`;
    return 'Free to claim';
  }
  function cashbackText(o) {
    if (!o.cashbackPct) return '';
    return `${+o.cashbackPct}% cashback${o.cashbackCap != null ? ` (up to ${X.fmtRM(o.cashbackCap)})` : ''}, credited when the store redeems your voucher`;
  }
  function dealCard(o) {
    return `<article class="card dcard">
      <div class="dcard-media"><img src="${esc(o.photo)}" alt="" loading="lazy"></div>
      <div class="dcard-body">
        <div class="dcard-top">${dealBadge(o)}<span class="badge badge-muted">${KIND_LABEL[o.kind]}</span>${o.demo ? '<span class="badge badge-demo">Preview</span>' : ''}</div>
        <h3>${esc(o.title)}</h3>
        <div class="merchant">${esc(o.merchantName)}${o.zone ? ' · ' + esc(o.zone) : ''}</div>
        <dl><dt>Price</dt><dd>${priceHTML(o)}</dd><dt>Expiry</dt><dd>${expiryText(o)}</dd></dl>
        <div class="foot"><span class="small muted">${o.walk != null ? o.walk + ' min walk' : ''}</span><a class="btn btn-primary btn-sm" href="#/deal/${esc(o.id)}">View deal ${icon('right', 'icon-sm')}</a></div>
      </div></article>`;
  }
  function catalogLoading() {
    return `<div class="card empty"><div class="spinner" aria-hidden="true"></div><p>Loading deals…</p></div>`;
  }
  function viewDeals(type) {
    main.dataset.title = 'Student Deals';
    const types = [['all', 'All deals'], ['paid', 'Paid vouchers'], ['free', 'Free vouchers'], ['cashback', 'Cashback']];
    const list = X.offers.filter(o => type === 'all' || o.kind === type);
    const anyDemo = X.offers.some(o => o.demo);
    main.innerHTML = `<div class="container">
      <div class="page-head"><div><h1>Student Deals</h1><p>Browse as a guest. Sign in when you're ready to get a voucher.</p></div>
        <a class="btn btn-secondary" href="#/wallet">${icon('wallet')} My Wallet</a></div>
      ${!X.backend.configured ? `<div class="demo-note" role="note">${icon('info')}<span><strong>Checkout isn't set up on this copy of the site.</strong> These are sample deals for browsing only.</span></div>`
        : anyDemo ? `<div class="demo-note" role="note">${icon('info')}<span>Deals marked <strong>Preview</strong> are samples for stores that haven't joined Explora yet. They can't be bought or claimed.</span></div>` : ''}
      <div class="chips scroll" style="margin:18px 0" role="group" aria-label="Deal type">
        ${types.map(([k, l]) => `<a class="chip ${type === k ? 'on' : ''}" href="#/deals${k === 'all' ? '' : '?type=' + k}" ${type === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}
      </div>
      ${!X.catalogLoaded ? catalogLoading() : list.length ? `<div class="deal-list">${list.map(dealCard).join('')}</div>` : `<div class="card empty"><p>No deals of this type right now.</p></div>`}
    </div>`;
    refreshResults = rerender;
  }
  function viewDeal(id) {
    const o = X.offerById[id];
    if (!o) {
      if (!X.catalogLoaded) { main.innerHTML = `<div class="container" style="margin-top:28px">${catalogLoading()}</div>`; return; }
      return viewNotFound();
    }
    const p = o.place;
    const u = store.user();
    main.dataset.title = `${o.title} · ${o.merchantName}`;
    const own = u && o.ownerId && o.ownerId === u.id;
    let action;
    if (o.demo) action = `<button class="btn btn-secondary" disabled aria-disabled="true" style="align-self:flex-start">${icon('info')} Preview: not available yet</button>
      <span class="small muted">This store hasn't joined Explora yet. The deal is a sample to show how it will look.</span>`;
    else if (!X.backend.configured) action = `<button class="btn btn-secondary" disabled aria-disabled="true" style="align-self:flex-start">Checkout isn't set up</button>`;
    else if (own) action = `<a class="btn btn-secondary" href="#/merchant?tab=deals" style="align-self:flex-start">${icon('bag')} This is your deal: manage it</a>`;
    else action = `<button class="btn btn-primary" data-action="buy" data-deal="${esc(o.id)}" style="align-self:flex-start">${icon('ticket')} ${o.price > 0 ? `Buy voucher · ${X.fmtRM(o.price)}` : 'Claim free voucher'}</button>
      ${u ? '' : `<span class="small muted">You'll be asked to sign in or create a free account, then brought back here.</span>`}`;
    main.innerHTML = `<div class="container">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="#/deals">Student Deals</a>${icon('right', 'icon-sm')}<span aria-current="page">${esc(o.merchantName)}</span></nav>
      <article class="card deal-hero">
        <div class="deal-hero-media"><img src="${esc(o.photo)}" alt="">${p ? '<span class="photo-label">Illustrative photo</span>' : ''}</div>
        <div class="deal-hero-body">
          <div class="chips">${dealBadge(o)}<span class="badge badge-muted">${KIND_LABEL[o.kind]}</span>${o.demo ? '<span class="badge badge-demo">Preview</span>' : ''}</div>
          <h1 class="benefit">${esc(o.title)}</h1>
          ${p ? `<a class="link" href="#/place/${p.id}" style="font-size:17px">${esc(o.merchantName)} ${icon('right', 'icon-sm')}</a>` : `<strong style="font-size:17px;color:var(--heading)">${esc(o.merchantName)}</strong>`}
          <span class="muted">${esc(o.zone)}${o.walk != null ? ` · ${o.walk} min walk from Monash` : ''}</span>
          <div class="price-line">${priceHTML(o)}${o.coins ? `<span class="badge badge-coin">+${o.coins} coins</span>` : ''}</div>
          <div id="dealStatus"></div>
          ${action}
        </div>
      </article>
      <div class="detail" style="margin-top:28px">
        <div>
          ${o.description ? `<div class="block" style="margin-top:0"><h2>About this deal</h2><p>${esc(o.description)}</p></div>` : ''}
          <div class="block" ${o.description ? '' : 'style="margin-top:0"'}><h2>How it works</h2>
            <ol class="steps">
              ${o.price > 0 ? `<li>Tap <strong>Buy voucher</strong>. You'll get a payment reference and a QR code to pay by bank or e-wallet transfer.</li>
              <li>Upload your transfer receipt. The Explora team checks it, then the voucher appears in your Wallet.</li>`
              : `<li>Tap <strong>Claim free voucher</strong>. It goes straight into your Wallet.</li>`}
              <li>At the store, open the voucher and let the staff scan its QR code (or type its code). Each voucher works once.</li>
              ${o.cashbackPct ? `<li>Cashback is added to your Explora wallet when the store redeems the voucher.</li>` : ''}
            </ol></div>
          <div class="block"><h2>Details</h2>
            <dl class="info-list">
              <div><dt>Price</dt><dd>${priceHTML(o)}</dd></div>
              ${o.cashbackPct ? `<div><dt>Cashback</dt><dd>${esc(cashbackText(o))}</dd></div>` : ''}
              ${o.coins ? `<div><dt>Coins</dt><dd>+${o.coins} Explora coins when your voucher is issued</dd></div>` : ''}
              <div><dt>Who can use it</dt><dd>${esc(o.eligibility || 'Anyone with an Explora account')}</dd></div>
              <div><dt>Expiry</dt><dd>${expiryText(o)}</dd></div>
              ${o.stock ? `<div><dt>Availability</dt><dd>Limited to ${o.stock} vouchers</dd></div>` : ''}
              ${o.terms ? `<div><dt>Terms</dt><dd>${esc(o.terms)}</dd></div>` : ''}
            </dl></div>
        </div>
        <aside>${p ? card(p) : ''}</aside>
      </div></div>`;
    refreshResults = rerender;
    // show any order or voucher the signed-in user already has for this deal
    if (u && X.backend.configured && !o.demo) {
      const tok = routeSeq;
      X.backend.select('payment_orders', { where: q => q.eq('user_id', u.id).eq('order_type', 'student_deal').eq('reference_id', o.id).order('created_at', { ascending: false }).limit(1) })
        .then(rows => {
          const ord = rows[0];
          const box = $('#dealStatus');
          if (tok !== routeSeq || !box || !ord || ord.status === 'cancelled') return;
          if (ord.status === 'approved') box.innerHTML = `<div class="demo-note" style="background:var(--ok-bg);color:var(--ok)">${icon('check')}<span>You have a voucher for this deal. <a class="link" href="#/wallet">Open Wallet</a></span></div>`;
          else box.innerHTML = `<div class="demo-note">${icon('info')}<span>Your order ${esc(ord.payment_ref_code)} is ${orderStatus(ord.status)}. <a class="link" href="#/checkout/${ord.id}">Open checkout</a></span></div>`;
        }).catch(() => {});
    }
  }
  function startBuy(dealId) {
    if (!store.user()) {
      store.setPending({ type: 'buy', dealId });
      go('#/signin?next=' + encodeURIComponent('/deal/' + dealId) + '&reason=buy');
      return;
    }
    confirmBuy(dealId);
  }
  function confirmBuy(dealId) {
    const o = X.offerById[dealId];
    if (!o || o.demo) return;
    const paid = o.price > 0;
    openDialog(`<div class="dlg-body">
      <div class="dlg-head"><h2>${paid ? 'Buy this voucher?' : 'Claim this voucher?'}</h2><button class="icon-btn" data-close aria-label="Cancel">${icon('x')}</button></div>
      <div><strong style="color:var(--heading);font-size:18px">${esc(o.title)}</strong><div class="muted">${esc(o.merchantName)} · ${expiryText(o)}</div></div>
      <dl class="info-list">
        <div><dt>${paid ? 'You pay' : 'Price'}</dt><dd>${paid ? `<strong>${X.fmtRM(o.price)}</strong> by QR bank or e-wallet transfer` : 'Free'}</dd></div>
        ${o.coins ? `<div><dt>You earn</dt><dd>+${o.coins} coins</dd></div>` : ''}
        ${o.cashbackPct ? `<div><dt>Cashback</dt><dd>${esc(cashbackText(o))}</dd></div>` : ''}
      </dl>
      ${paid ? `<p class="small muted">Next you'll see the payment QR code and your payment reference. Your voucher unlocks after the Explora team checks your transfer.</p>` : ''}
      <div class="form-error" id="buyErr" role="alert" hidden></div>
      <div class="dlg-actions"><button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" id="confirmBuy" autofocus>${icon('check')} ${paid ? 'Continue to payment' : 'Claim voucher'}</button></div>
    </div>`, d => d.querySelector('#confirmBuy').addEventListener('click', async e => {
      const btn = e.currentTarget;
      busy(btn, true);
      try {
        const order = await X.paymentsService.startDealCheckout(o.id);
        closeDialog();
        if (order.status === 'approved') {
          toast('Voucher added to your Wallet', { icon: 'ticket', link: { href: '#/wallet', label: 'Open' } });
          X.backend.refreshProfile();
          go('#/wallet');
        } else go('#/checkout/' + order.id);
      } catch (err) {
        busy(btn, false);
        const box = d.querySelector('#buyErr'); box.hidden = false; box.textContent = err.message;
      }
    }));
  }

  // order status labels shared by wallet, checkout, merchant and admin views
  const ORDER_STATUS = {
    awaiting_payment: ['Awaiting payment', 'st-wait'],
    pending_verification: ['Pending verification', 'st-pending'],
    approved: ['Approved', 'st-ok'],
    rejected: ['Rejected', 'st-bad'],
    cancelled: ['Cancelled', 'st-muted'],
  };
  function orderStatus(s) { return (ORDER_STATUS[s] || [s])[0].toLowerCase(); }
  function statusChip(s, map = ORDER_STATUS) {
    const [label, cls] = map[s] || [String(s).replace(/_/g, ' '), 'st-muted'];
    return `<span class="status ${cls}">${esc(label)}</span>`;
  }
  // put a button into a busy state while an async action runs
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.innerHTML; btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.innerHTML = `<span class="spinner spinner-sm" aria-hidden="true"></span> ${esc(label || 'Working…')}`; }
    else { btn.disabled = false; btn.removeAttribute('aria-busy'); if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
  }

  // ==================================================================
  // shared helpers for views in other files
  // ==================================================================
  function signInPrompt(title, text, next, reason) {
    if (!X.backend.configured) {
      return `<div class="card empty" style="max-width:560px;margin:24px auto 0">
        <div class="empty-icon">${icon('info')}</div><h2>Accounts aren't set up yet</h2>
        <p>This copy of Explora isn't connected to its server, so sign-in, vouchers and payments are switched off. See “Set up the backend” in the README.</p></div>`;
    }
    return `<div class="card empty" style="max-width:560px;margin:24px auto 0">
      <div class="empty-icon">${icon('user')}</div><h2>${title}</h2><p>${text}</p>
      <div class="actions"><a class="btn btn-primary" href="#/signin?next=${encodeURIComponent(next)}${reason ? '&reason=' + reason : ''}">Sign in</a><a class="btn btn-secondary" href="#/signup?next=${encodeURIComponent(next)}">Create an account</a></div></div>`;
  }
  function loadingHTML(text = 'Loading…') {
    return `<div class="card empty" style="margin-top:24px"><div class="spinner" aria-hidden="true"></div><p>${esc(text)}</p></div>`;
  }
  function errorHTML(msg, retry = true) {
    return `<div class="card empty" style="margin-top:24px"><div class="empty-icon">${icon('info')}</div><h2>Something went wrong</h2><p>${esc(msg)}</p>
      ${retry ? `<div class="actions"><button class="btn btn-secondary" data-action="retry">Try again</button></div>` : ''}</div>`;
  }

  // ==================================================================
  // SAVED, PASSPORT, GUIDES
  // ==================================================================
  function viewSaved() {
    main.dataset.title = 'Saved Places';
    const u = store.user();
    const ids = store.savedIds();
    const guestIds = store.guestSavedIds();
    const list = ids.map(id => X.byId[id]).filter(Boolean);
    main.innerHTML = `<div class="container">
      <div class="page-head"><div><h1>Saved Places</h1><p>${u ? `Saved to your account (${esc(u.email)}), on every device you sign in to.` : 'Saved on this browser as a guest. Sign in to keep them in your account.'}</p></div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <a class="btn btn-secondary" href="#/map?saved=1">${icon('map')} See on map</a>
          ${!u && guestIds.length && X.backend.configured ? `<button class="btn btn-primary" data-action="sync">${icon('cloud')} Sync to an account</button>` : ''}
          ${u && guestIds.length ? `<button class="btn btn-primary" data-action="sync">${icon('cloud')} Add ${guestIds.length} guest save${guestIds.length === 1 ? '' : 's'}</button>` : ''}
        </div></div>
      ${list.length ? `<div class="grid">${list.map(p => card(p)).join('')}</div>` : `<div class="card empty"><div class="empty-icon">${icon('heart')}</div>
        <h3>No saved places yet</h3><p>Tap the heart on any place to keep it here. Saved places are highlighted on the map.</p>
        <div class="actions"><a class="btn btn-primary" href="#/explore">Explore places</a></div></div>`}
    </div>`;
    refreshResults = rerender;
  }
  function startSync() {
    if (!store.user()) {
      store.setPending({ type: 'sync' });
      go('#/signin?next=' + encodeURIComponent('/saved') + '&reason=sync');
      return;
    }
    store.syncGuestSaves().then(n => {
      toast(n ? `Added ${n} place${n === 1 ? '' : 's'} to your account` : 'Your saved places are already in your account', { icon: 'cloud' });
      rerender();
    }).catch(e => toast(e.message, { icon: 'info' }));
  }
  function viewNew() {
    main.dataset.title = 'New to Sunway';
    main.innerHTML = `<div class="container">
      <div class="page-head"><div><span class="eyebrow">Your first weeks</span><h1>New to Sunway?</h1><p>Short, practical guides for settling in around the Monash campus. For official details, always check the university website.</p></div></div>
      <div class="tips">${X.guides.map(g => `
        <a class="tip accent-${g.accent}" href="#/guide/${g.id}" style="min-height:190px">
          <span class="tip-icon">${icon(g.icon)}</span><h3>${esc(g.title)}</h3><p>${esc(g.summary)}</p>
          <span class="more">Read guide ${icon('right', 'icon-sm')}</span></a>`).join('')}</div></div>`;
    refreshResults = rerender;
  }
  function viewGuide(id) {
    const g = X.guideById[id];
    if (!g) return viewNotFound();
    main.dataset.title = g.title;
    const i = X.guides.indexOf(g), next = X.guides[(i + 1) % X.guides.length];
    main.innerHTML = `<div class="container">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="#/new">New to Sunway</a>${icon('right', 'icon-sm')}<span aria-current="page">${esc(g.title)}</span></nav>
      <header class="guide-hero"><img src="assets/photos/${g.photo}.jpg" alt=""><span class="photo-label" style="left:auto;right:12px;top:12px;bottom:auto">Illustrative photo</span>
        <div><span class="eyebrow" style="color:#FFD9B8">Quick guide</span><h1>${esc(g.title)}</h1><p>${esc(g.summary)}</p></div></header>
      <div class="guide-body">
        ${g.sections.map(s => `<section><h2>${esc(s.h)}</h2><p>${esc(s.p)}</p></section>`).join('')}
        <p class="demo-note" style="margin-top:20px">${icon('info')}<span>General guidance written for this prototype. Check official university and provider websites for current details.</span></p>
        <div style="display:flex;justify-content:space-between;gap:12px;margin-top:24px;flex-wrap:wrap">
          <a class="btn btn-secondary" href="#/new">${icon('left')} All guides</a>
          <a class="btn btn-primary" href="#/guide/${next.id}">Next: ${esc(next.title)} ${icon('right')}</a>
        </div>
      </div></div>`;
    refreshResults = rerender;
  }
  function viewNotFound() {
    main.dataset.title = 'Not found';
    main.innerHTML = `<div class="container"><div class="card empty" style="margin-top:40px"><div class="empty-icon">${icon('compass')}</div>
      <h1 style="font-size:26px">We couldn't find that page</h1><p>The link may be old, or the place or deal was removed.</p>
      <div class="actions"><a class="btn btn-primary" href="#/">Back to Explore</a></div></div></div>`;
    refreshResults = rerender;
  }

  // ==================================================================
  // AUTH: sign in, sign up, forgot / reset password, account
  // ==================================================================
  const emailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
  function fieldErr(form, id, msg) {
    const el = form.querySelector('#e-' + id);
    const input = form.querySelector('#f-' + id);
    if (el) el.textContent = msg || '';
    if (input) input.setAttribute('aria-invalid', String(!!msg));
    return !msg;
  }
  function formError(form, msg, html) {
    const box = form.querySelector('.form-error');
    box.hidden = !msg; box.textContent = msg || '';
    if (msg && html) box.insertAdjacentHTML('beforeend', ' ' + html);
    if (msg) box.focus && box.focus();
  }

  // Show / hide password: every password box on the site gets an eye button.
  function addPwToggles(root) {
    $$('input[type="password"]:not([data-pw-ready])', root).forEach(inp => {
      inp.dataset.pwReady = '1';
      const wrap = document.createElement('div');
      wrap.className = 'pw-wrap';
      inp.parentNode.insertBefore(wrap, inp);
      wrap.appendChild(inp);
      wrap.insertAdjacentHTML('beforeend', `<button type="button" class="pw-toggle" aria-label="Show password" aria-pressed="false" aria-controls="${esc(inp.id)}">${icon('eye')}</button>`);
    });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('.pw-toggle');
    if (!b) return;
    const inp = b.parentNode.querySelector('input');
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    b.setAttribute('aria-pressed', String(show));
    b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    b.innerHTML = icon(show ? 'eyeOff' : 'eye');
    inp.focus({ preventScroll: true });
    const n = inp.value.length; try { inp.setSelectionRange(n, n); } catch { /* not a text box */ }
  });
  // hide the password again when the form is sent, so browsers don't save it as plain text history
  document.addEventListener('submit', e => {
    $$('.pw-toggle[aria-pressed="true"]', e.target).forEach(b => b.click());
  }, true);
  new MutationObserver(() => addPwToggles(document)).observe(document.body, { childList: true, subtree: true });
  function viewAuth(mode, query) {
    const next = query.get('next') || '/';
    const reason = query.get('reason');
    const titles = { signin: 'Sign in', signup: 'Create account', forgot: 'Reset password', reset: 'Choose a new password' };
    main.dataset.title = titles[mode];
    refreshResults = () => {};
    if (!X.backend.configured) { main.innerHTML = `<div class="container">${signInPrompt('', '', '/')}</div>`; return; }
    if (mode === 'reset') return viewReset();
    if (store.user() && mode !== 'forgot') { finishAuth(next); return; }

    const pending = store.peekPending();
    const deal = pending && pending.type === 'buy' ? X.offerById[pending.dealId] : null;
    const other = mode === 'signin' ? 'signup' : 'signin';
    const context = query.get('confirmed') ? '<strong>Email confirmed.</strong> Sign in to continue.'
      : reason === 'buy' && deal ? `Sign in to get <strong>${esc(deal.title)}</strong> at ${esc(deal.merchantName)}. We'll bring you straight back to the deal.`
      : reason === 'sync' ? 'Sign in to copy the places you saved as a guest into your account.'
      : mode === 'forgot' ? "Enter your account email and we'll send you a link to choose a new password."
      : mode === 'signin' ? 'Get student deals, keep your vouchers and saved places in one account.'
      : 'Create a free account to get deals and keep your saved places.';
    const asVendor = mode === 'signup' && (query.get('as') === 'vendor' || next === '/merchant');
    const google = X.backend.googleAuth && mode !== 'forgot'
      ? `<div class="divider">or</div><button class="btn btn-secondary btn-block" id="googleBtn" type="button">${icon('user')} Continue with Google</button>` : '';

    main.innerHTML = `<div class="container">
      <div class="card auth">
        <h1>${mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create your account' : 'Forgot your password?'}</h1>
        <p class="muted" style="margin-top:6px">${context}</p>
        <form id="authForm" novalidate>
          ${mode === 'signup' ? `<fieldset class="acct-type"><legend>I'm signing up as</legend>
            <label class="acct-opt"><input type="radio" name="as" value="student" ${asVendor ? '' : 'checked'}><span>${icon('user')}<strong>A student</strong><small>Deals, Passport stamps, friends</small></span></label>
            <label class="acct-opt"><input type="radio" name="as" value="vendor" ${asVendor ? 'checked' : ''}><span>${icon('bag')}<strong>A vendor</strong><small>List my store and student deals</small></span></label>
          </fieldset>
          <p class="small muted vendor-hint" ${asVendor ? '' : 'hidden'}>After you create your account, you'll fill in your store details. The Explora team checks every vendor before it goes live.</p>` : ''}
          ${mode === 'signup' ? `<div class="field"><label for="f-name">Full name</label><input id="f-name" name="name" autocomplete="name" required maxlength="80"><span class="err" id="e-name"></span></div>` : ''}
          <div class="field"><label for="f-email">Email</label><input id="f-email" name="email" type="email" autocomplete="email" inputmode="email" required placeholder="you@student.monash.edu"><span class="err" id="e-email"></span>
            ${mode === 'signup' ? `<span class="hint">Sign up with your <strong>@student.monash.edu</strong> email to get the Verified Student badge once you confirm it. Any email works for a normal account.</span>` : ''}</div>
          ${mode !== 'forgot' ? `<div class="field"><label for="f-pw">Password</label><input id="f-pw" name="password" type="password" autocomplete="${mode === 'signin' ? 'current-password' : 'new-password'}" required minlength="8"><span class="err" id="e-pw"></span>
            ${mode === 'signup' ? '<span class="hint">At least 8 characters.</span>' : ''}</div>` : ''}
          <div class="form-error" role="alert" tabindex="-1" hidden></div>
          <button class="btn btn-primary btn-block" style="margin-top:20px" type="submit">${mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}</button>
        </form>
        ${mode === 'signin' ? `<p class="small" style="margin-top:12px;text-align:right"><a class="link" href="#/forgot">Forgot password?</a></p>` : ''}
        ${google}
        ${mode === 'forgot' ? `<p class="small" style="margin-top:18px;text-align:center"><a class="link" href="#/signin">Back to sign in</a></p>`
          : `<p class="small" style="margin-top:18px;text-align:center">${mode === 'signin' ? 'New to Explora?' : 'Already have an account?'}
          <a class="link" href="#/${other}?next=${encodeURIComponent(next)}${reason ? '&reason=' + reason : ''}">${mode === 'signin' ? 'Create an account' : 'Sign in'}</a></p>`}
        ${mode === 'signin' ? `<p class="small muted" style="margin-top:10px;text-align:center">Own a café, restaurant or shop in Sunway? <a class="link" href="#/signup?as=vendor&next=${encodeURIComponent('/merchant')}">Register as a vendor</a></p>` : ''}
      </div></div>`;
    $('#f-' + (mode === 'signup' ? 'name' : 'email')).focus();
    document.querySelectorAll('input[name="as"]').forEach(r => r.addEventListener('change', () => { if (r.checked) $('.vendor-hint').hidden = r.value !== 'vendor'; }));
    const gb = $('#googleBtn');
    if (gb) gb.addEventListener('click', () => { store.setPending(store.peekPending()); X.backend.signInWithGoogle().catch(e => toast(e.message, { icon: 'info' })); });
    $('#authForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target, fd = new FormData(f);
      const name = String(fd.get('name') || ''), email = String(fd.get('email') || '').trim(), pw = String(fd.get('password') || '');
      let ok = true;
      if (mode === 'signup') ok = fieldErr(f, 'name', name.trim() ? '' : 'Please enter your name.') && ok;
      ok = fieldErr(f, 'email', emailOk(email) ? '' : 'Please enter a valid email address.') && ok;
      if (mode !== 'forgot') ok = fieldErr(f, 'pw', pw.length >= (mode === 'signup' ? 8 : 1) ? '' : mode === 'signup' ? 'Use at least 8 characters.' : 'Enter your password.') && ok;
      if (!ok) { f.querySelector('[aria-invalid="true"]').focus(); return; }
      formError(f, '');
      const btn = f.querySelector('button[type="submit"]');
      busy(btn, true, mode === 'signin' ? 'Signing in…' : mode === 'signup' ? 'Creating account…' : 'Sending…');
      try {
        if (mode === 'signin') {
          await X.backend.signIn({ email, password: pw });
          toast('Welcome back!', { icon: 'user' });
          finishAuth(next);
        } else if (mode === 'signup') {
          const vendor = fd.get('as') === 'vendor';
          const dest = vendor ? '/merchant' : next;
          store.setVendorIntent(vendor);
          const r = await X.backend.signUp({ name: name.trim(), email, password: pw });
          if (r.needsConfirm) {
            main.innerHTML = `<div class="container"><div class="card auth" style="text-align:center">
              <div class="empty-icon" style="margin:0 auto">${icon('check')}</div>
              <h1 style="margin-top:12px">Check your inbox</h1>
              <p class="muted" style="margin-top:8px">We sent a confirmation link to <strong>${esc(email)}</strong>. Open it on this device to finish creating your account, then sign in${vendor ? ' and fill in your store details' : ''}.</p>
              <p class="small muted" style="margin-top:8px">Nothing after a few minutes? Check your spam or promotions folder.</p>
              <div class="actions-row" style="justify-content:center;margin-top:18px">
                <a class="btn btn-secondary" href="#/signin?next=${encodeURIComponent(dest)}">Go to sign in</a>
                <button class="btn btn-ghost" type="button" id="resendBtn">Resend email</button></div></div></div>`;
            $('#resendBtn').addEventListener('click', ev => resendConfirm(ev.currentTarget, email));
          } else { toast(vendor ? 'Account created. Now tell us about your store.' : 'Account created. Welcome to Explora!', { icon: 'user' }); finishAuth(dest); }
        } else {
          await X.backend.sendReset(email);
          main.innerHTML = `<div class="container"><div class="card auth" style="text-align:center">
            <div class="empty-icon" style="margin:0 auto">${icon('check')}</div>
            <h1 style="margin-top:12px">Check your inbox</h1>
            <p class="muted" style="margin-top:8px">If an account exists for <strong>${esc(email)}</strong>, we've emailed a link to choose a new password. Open it in this browser.</p></div></div>`;
        }
      } catch (err) {
        busy(btn, false);
        if (err.code === 'exists') {
          formError(f, 'An account with this email already exists, so no new email was sent.',
            `<a class="link" href="#/signin?next=${encodeURIComponent(next)}">Sign in</a> or <a class="link" href="#/forgot">reset your password</a>. If you never confirmed it, sign in and we'll offer to resend the link.`);
        } else if (mode === 'signin' && /isn't confirmed/.test(err.message)) {
          formError(f, err.message, `<button type="button" class="link-btn" id="resendBtn">Resend the confirmation email</button>`);
          $('#resendBtn').addEventListener('click', ev => resendConfirm(ev.currentTarget, email));
        } else formError(f, err.message);
      }
    });
  }
  async function resendConfirm(btn, email) {
    busy(btn, true, 'Sending…');
    try { await X.backend.resendConfirmation(email); busy(btn, false); btn.textContent = 'Sent. Check your inbox and spam folder'; btn.disabled = true; toast('Confirmation email sent', { icon: 'check' }); }
    catch (e) { busy(btn, false); toast(e.message, { icon: 'info' }); }
  }
  function viewReset() {
    if (!store.user()) {
      main.innerHTML = `<div class="container"><div class="card auth"><h1>Link expired</h1>
        <p class="muted" style="margin-top:8px">Open the newest reset link from your email in this browser, or ask for a new one.</p>
        <a class="btn btn-primary" style="margin-top:18px" href="#/forgot">Send a new link</a></div></div>`;
      return;
    }
    main.innerHTML = `<div class="container"><div class="card auth">
      <h1>Choose a new password</h1><p class="muted" style="margin-top:6px">For ${esc(store.user().email)}</p>
      <form id="resetForm" novalidate>
        <div class="field"><label for="f-pw">New password</label><input id="f-pw" type="password" autocomplete="new-password" minlength="8" required><span class="err" id="e-pw"></span><span class="hint">At least 8 characters.</span></div>
        <div class="field"><label for="f-pw2">Repeat new password</label><input id="f-pw2" type="password" autocomplete="new-password" required><span class="err" id="e-pw2"></span></div>
        <div class="form-error" role="alert" tabindex="-1" hidden></div>
        <button class="btn btn-primary btn-block" style="margin-top:20px" type="submit">Save new password</button>
      </form></div></div>`;
    $('#f-pw').focus();
    $('#resetForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target, pw = $('#f-pw').value, pw2 = $('#f-pw2').value;
      const ok = fieldErr(f, 'pw', pw.length >= 8 ? '' : 'Use at least 8 characters.') & fieldErr(f, 'pw2', pw === pw2 ? '' : "The passwords don't match.");
      if (!ok) return;
      const btn = f.querySelector('button[type="submit"]');
      busy(btn, true, 'Saving…');
      try { await X.backend.updatePassword(pw); toast('Password updated', { icon: 'check' }); go('#/'); }
      catch (err) { busy(btn, false); formError(f, err.message); }
    });
  }
  function viewAccount() {
    main.dataset.title = 'Account';
    refreshResults = rerender;
    const u = store.user();
    if (!u) { main.innerHTML = `<div class="container"><div class="page-head"><div><h1>Account</h1></div></div>${signInPrompt('Sign in to manage your account', 'Change your name and password.', '/account')}</div>`; return; }
    main.innerHTML = `<div class="container narrow">
      <div class="page-head"><div><h1>Account</h1><p>${esc(u.email)}</p></div></div>
      <div class="card pad">
        <div class="chips">${roleBadges(u)}</div>
        ${u.role === 'student' && !u.verified ? `<p class="small muted" style="margin-top:10px">To get the Verified Student badge, sign up with your @student.monash.edu email and confirm it.</p>` : ''}
        <form id="nameForm" novalidate>
          <div class="field"><label for="f-name">Full name</label><input id="f-name" value="${esc(u.name)}" maxlength="80" autocomplete="name"><span class="err" id="e-name"></span></div>
          <div class="form-error" role="alert" tabindex="-1" hidden></div>
          <button class="btn btn-secondary" style="margin-top:14px" type="submit">Save name</button>
        </form>
      </div>
      ${X.backend.configured ? `<div class="card pad" style="margin-top:16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;justify-content:space-between">
        <div><h2 style="font-size:19px">Username</h2><p class="small muted" style="margin:4px 0 0">${u.username ? `Friends find you as <strong>@${esc(u.username)}</strong>.` : 'Pick a username so friends can add you.'}</p></div>
        <a class="btn btn-secondary btn-sm" href="#/friends">${u.username ? 'Friends' : 'Choose a username'} ${icon('right', 'icon-sm')}</a></div>` : ''}
      <div class="card pad" style="margin-top:16px">
        <h2 style="font-size:19px">Change password</h2>
        <form id="pwForm" novalidate>
          <div class="field"><label for="f-pw">New password</label><input id="f-pw" type="password" autocomplete="new-password" minlength="8"><span class="err" id="e-pw"></span></div>
          <div class="form-error" role="alert" tabindex="-1" hidden></div>
          <button class="btn btn-secondary" style="margin-top:14px" type="submit">Update password</button>
        </form>
      </div>
      <div style="margin-top:18px"><button class="btn btn-ghost" data-action="signout">${icon('logout')} Sign out</button></div>
    </div>`;
    $('#nameForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target, v = $('#f-name').value.trim();
      if (!fieldErr(f, 'name', v ? '' : 'Please enter your name.')) return;
      const btn = f.querySelector('button'); busy(btn, true, 'Saving…');
      try { await X.backend.updateProfile({ full_name: v }); toast('Name saved', { icon: 'check' }); busy(btn, false); updateChrome(); }
      catch (err) { busy(btn, false); formError(f, err.message); }
    });
    $('#pwForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target, v = $('#f-pw').value;
      if (!fieldErr(f, 'pw', v.length >= 8 ? '' : 'Use at least 8 characters.')) return;
      const btn = f.querySelector('button'); busy(btn, true, 'Updating…');
      try { await X.backend.updatePassword(v); toast('Password updated', { icon: 'check' }); busy(btn, false); $('#f-pw').value = ''; }
      catch (err) { busy(btn, false); formError(f, err.message); }
    });
  }

  let pendingAfterRoute = null;
  function finishAuth(next) {
    const p = store.takePending();
    pendingAfterRoute = p;
    go('#' + (next.startsWith('/') ? next : '/' + next));
  }
  function runPendingAfterRoute() {
    const p = pendingAfterRoute;
    if (!p) return;
    pendingAfterRoute = null;
    if (p.type === 'buy' && current.path === '/deal/' + p.dealId) setTimeout(() => confirmBuy(p.dealId), 60);
    if (p.type === 'sync') {
      store.syncGuestSaves().then(n => { toast(n ? `Added ${n} saved place${n === 1 ? '' : 's'} to your account` : 'Signed in. Nothing new to sync.', { icon: 'cloud' }); rerender(); })
        .catch(e => toast(e.message, { icon: 'info' }));
    }
  }

  // ==================================================================
  // Shared UI for the other view files (views-*.js)
  // ==================================================================
  X.routes = X.routes || {};
  Object.assign(X.ui = X.ui || {}, {
    main, toast, openDialog, closeDialog, go, rerender, busy, statusChip, ORDER_STATUS, dealBadge, dealCard, card,
    signInPrompt, loadingHTML, errorHTML, copyCode, priceHTML, expiryText, cashbackText, fieldErr, formError, roleBadges,
    setRefresh: fn => { refreshResults = fn; },
    token: () => routeSeq,
    alive: tok => tok === routeSeq,
    title: t => { main.dataset.title = t; updateChrome(); },
    updateChrome: () => updateChrome(),
  });

  // ==================================================================
  // Boot
  // ==================================================================
  $('#menuBtn').addEventListener('click', openDrawer);
  store.on((what, msg) => {
    if (what === 'error') toast(msg, { icon: 'info' });
    if (what === 'saved') updateChrome();
  });
  X.backend.on((what, data) => {
    if (what === 'auth') {
      updateChrome();
      if (data === 'TOKEN_REFRESHED' || data === 'INITIAL_SESSION') return;
      if (!['/signin', '/signup', '/forgot', '/checkout'].some(x => current.path.startsWith(x))) rerender();
    } else if (what === 'profile') updateChrome();
    else if (what === 'catalog') {
      if (current.path === '/' || current.path === '/deals' || /^\/(deal|place)\//.test(current.path) || current.path === '/explore') rerender();
    } else if (what === 'recovery') go('#/reset');
  });
  async function boot() {
    main.innerHTML = `<div class="container">${loadingHTML('Loading Explora…')}</div>`;
    await Promise.race([X.backend.init(), new Promise(r => setTimeout(r, 6000))]);
    route();
    if (X.social) X.social.startUnread();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
