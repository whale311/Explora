// Explora prototype. Plain JS, no build step. State is kept in localStorage.
(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const { icon, hydrate, fakeQR, ACC } = window.Pixel;

  // ------------------------------------------------------------------
  // Data: real places from the CSV + deterministic SAMPLE fields
  // (price, rating, deal) that the CSV does not have yet.
  // ------------------------------------------------------------------
  const MONASH = { lat: 3.0644, lng: 101.6006 };
  const SPONSORED = [14, 215]; // Flower Girl Coffee (Sunway Geo), Ramen Mob (Sunway Square) – sample ad slots

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

  function zoneOf(p) {
    if (p.area === 'Sunway Square') return 'Sunway Square';
    if (p.area === 'Sunway Geo Avenue') return 'Sunway Geo';
    const { lat, lng } = p;
    if (lat > 3.0805 && lng < 101.5865) return 'SS16 · Empire';
    if (lng < 101.5925 && lat > 3.0715) return 'SS15';
    if (lat > 3.0765 && lng >= 101.5925 && lng < 101.598) return 'SS12';
    if (lat < 3.0625) return 'USJ · Subang';
    if (lng >= 101.6085 && lat > 3.0735) return 'PJS 7/8';
    if (lat >= 3.0700 && lat <= 3.0745 && lng >= 101.6035 && lng <= 101.612) return 'Sunway Pyramid';
    if (lng < 101.599) return 'SS13';
    return 'Bandar Sunway';
  }

  const PERKS = {
    Cafe: ['Free upsize with Monash ID', 'RM2 off any latte', 'Free extra shot', 'Buy 1 free 1 on Tuesdays'],
    Dessert: ['Free topping with student ID', 'RM3 off 2 desserts', '10% off combos'],
    Food: ['Free drink with any set', 'RM3 off student set', 'Free add-on with Monash ID', 'Extra 10% off after 9pm'],
    Entertainment: ['RM5 off weekday entry', 'Student price all week', 'Free 2nd round'],
    Sports: ['First session RM10', 'Student off-peak rate', 'Free shoe rental'],
    Nightlife: ['Happy hour +1 hour', 'Free nachos for groups of 4'],
  };
  const CAT_META = {
    Food: { icon: 'bowl', bg: '#FFE4D6', label: 'FOOD', pin: '#FF6B2C' },
    Cafe: { icon: 'cup', bg: '#DBEAFE', label: 'CAFE', pin: '#2563EB' },
    Dessert: { icon: 'icecream', bg: '#FCE7F3', label: 'DESSERT', pin: '#EC4899' },
    Entertainment: { icon: 'game', bg: '#EDE9FE', label: 'FUN', pin: '#7C3AED' },
    Sports: { icon: 'ball', bg: '#DCFCE7', label: 'SPORTS', pin: '#16A34A' },
    Nightlife: { icon: 'moon', bg: '#E0E7FF', label: 'NIGHT', pin: '#1E3A8A' },
    Retail: { icon: 'bag', bg: '#FEF9C3', label: 'RETAIL', pin: '#CA8A04' },
  };
  const PRICE_LABEL = { 1: '$', 2: '$$', 3: '$$$' };
  const SPEND = { 1: 10, 2: 18, 3: 32 }; // sample spend (RM) used to work out cashback

  const PLACES = window.EXPLORA_PLACES.map(p => {
    const r = rng(p.id * 7919 + 13);
    const x = r();
    let price;
    if (p.cat === 'Cafe' || p.cat === 'Dessert') price = x < .55 ? 1 : x < .93 ? 2 : 3;
    else if (p.cat === 'Food') price = x < .35 ? 1 : x < .8 ? 2 : 3;
    else if (p.cat === 'Nightlife') price = x < .4 ? 2 : 3;
    else price = x < .2 ? 1 : x < .6 ? 2 : 3;
    const rating = Math.round((3.6 + r() * 1.3) * 10) / 10;
    const reviews = 8 + Math.floor(r() * 420);
    const sponsored = SPONSORED.includes(p.id);
    const hasDeal = sponsored || r() < 0.68;
    const pct = sponsored ? 20 : pick(r, [5, 8, 10, 10, 12, 15, 15, 20]);
    const perk = pick(r, PERKS[p.cat] || PERKS.Food);
    const walk = Math.max(2, Math.round((p.km || 0) * 1000 / 80));
    const zone = zoneOf(p);
    const tags = [];
    if (price === 1) tags.push('Wallet-Friendly');
    if (walk <= 6) tags.push('Near Campus');
    if (/24\/7|04:00|02:00|01:00/.test(p.hours)) tags.push('Open Late');
    const extra = { Cafe: ['Study Spot', 'Fast Service', 'Cosy Vibes'], Dessert: ['Insta-worthy', 'Fast Service'], Food: ['Fast Service', 'Big Portions', 'Group Friendly'], Entertainment: ['Group Friendly', 'Date Spot'], Sports: ['Beginner Friendly'], Nightlife: ['Group Friendly'] }[p.cat] || [];
    if (extra.length && r() < .75) tags.push(pick(r, extra));
    return { ...p, price, rating, reviews, sponsored, hasDeal, pct, perk, walk, zone, tags: tags.slice(0, 2) };
  });
  const byId = Object.fromEntries(PLACES.map(p => [p.id, p]));

  // ------------------------------------------------------------------
  // State
  // ------------------------------------------------------------------
  const KEY = 'explora-proto-v1';
  const fresh = () => ({
    points: 350,
    lifetime: 350,
    pet: 'cat',
    owned: [],
    equip: { hat: null, glasses: null, outfit: null },
    vouchers: [],
    history: [{ kind: 'pts', label: 'Welcome bonus', amount: '+350 pts', at: Date.now() - 864e5 * 2 }],
    questsClaimed: [],
    upvotes: {},
    ads: { imp: {}, clk: {}, red: {} },
  });
  let S;
  try { S = Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { S = fresh(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode */ } };

  const claimed = id => S.vouchers.find(v => v.id === id);

  // ------------------------------------------------------------------
  // Shared UI helpers
  // ------------------------------------------------------------------
  function stars(rating) {
    let out = '';
    for (let i = 1; i <= 5; i++) {
      out += icon(rating >= i ? 'star' : rating >= i - .5 ? 'starHalf' : 'starEmpty');
    }
    return `<span class="stars" aria-label="${rating} out of 5">${out}</span>`;
  }
  function thumb(p) {
    const m = CAT_META[p.cat] || CAT_META.Food;
    return `<div class="thumb" style="background-color:${m.bg}">${icon(m.icon)}<span class="thumb-cat">${m.label}</span></div>`;
  }
  function dealBadge(p) {
    return p.hasDeal ? `<span class="badge badge-cash">${p.pct}% CASHBACK</span>` : `<span class="badge badge-sample" style="color:var(--navy);border-color:var(--navy)">+100 PTS</span>`;
  }

  let toastTimer;
  function toast(title, sub, ic = 'coin') {
    const t = $('#toast');
    t.innerHTML = `${icon(ic)}<div><span class="pix">${esc(title)}</span>${esc(sub)}</div>`;
    t.hidden = false;
    t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2800);
  }
  function confetti() {
    const box = $('#confetti');
    const colors = ['#FF6B2C', '#2563EB', '#FACC15', '#93C5FD', '#16A34A', '#EC4899'];
    let html = '';
    for (let i = 0; i < 36; i++) {
      html += `<i style="left:${Math.random() * 100}%;background:${colors[i % colors.length]};--dx:${(Math.random() * 80 - 40).toFixed(0)}px;animation-delay:${(Math.random() * .3).toFixed(2)}s"></i>`;
    }
    box.innerHTML = html;
    setTimeout(() => { box.innerHTML = ''; }, 2000);
  }
  function addPoints(n, label) {
    S.points += n;
    if (n > 0) S.lifetime += n;
    if (label) S.history.unshift({ kind: 'pts', label, amount: `${n > 0 ? '+' : ''}${n} pts`, at: Date.now() });
    save();
    renderPoints(true);
  }
  function renderPoints(bump) {
    $('#pointsValue').textContent = S.points;
    if (bump) {
      const pill = $('#pointsPill');
      pill.classList.remove('bump'); void pill.offsetWidth; pill.classList.add('bump');
    }
  }
  function ago(ts) {
    const m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} h ago`;
    return `${Math.round(h / 24)} d ago`;
  }

  // ------------------------------------------------------------------
  // Tabs
  // ------------------------------------------------------------------
  let currentTab = 'explore';
  function showTab(tab) {
    currentTab = tab;
    $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + tab));
    if (tab === 'map') renderMap();
    if (tab === 'companion') renderCompanion();
    if (tab === 'wallet') renderWallet();
    if (tab === 'explore') { renderStrip(); renderFeed(); }
  }
  $$('.nav-btn').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
  $('#pointsPill').addEventListener('click', () => showTab('wallet'));

  // ------------------------------------------------------------------
  // Companion (shared renderer)
  // ------------------------------------------------------------------
  const PETS = {
    cat: { img: 'assets/brown_cat.png', name: 'MOCHA', species: 'Cat',
      hat: { x: 65, bottom: 22, w: 42 }, glasses: { x: 72, y: 55, w: 40 }, outfit: { x: 11, y: 52, w: 41 } },
    dog: { img: 'assets/white_dog.png', name: 'MOCHI', species: 'Dog',
      hat: { x: 65, bottom: 11, w: 40 }, glasses: { x: 70.5, y: 41, w: 34 }, outfit: { x: 20, y: 62, w: 40 } },
  };
  function petHTML(extraClass = '') {
    const pet = PETS[S.pet];
    let acc = '';
    const { hat, glasses, outfit } = S.equip;
    if (outfit) acc += `<div class="acc" style="left:${pet.outfit.x}%;top:${pet.outfit.y}%;width:${pet.outfit.w}%">${Pixel.svg(ACC.outfit[outfit].grid)}</div>`;
    if (glasses) acc += `<div class="acc" style="left:${pet.glasses.x}%;top:${pet.glasses.y}%;width:${pet.glasses.w}%;transform:translate(-50%,-50%)">${Pixel.svg(ACC.glasses[glasses].grid)}</div>`;
    if (hat) acc += `<div class="acc" style="left:${pet.hat.x}%;bottom:${100 - pet.hat.bottom}%;width:${pet.hat.w}%;transform:translateX(-50%)">${Pixel.svg(ACC.hat[hat].grid)}</div>`;
    return `<div class="pet ${extraClass}"><img src="${pet.img}" alt="${pet.name}, your ${pet.species.toLowerCase()} companion">${acc}</div>`;
  }

  function cheapestLocked() {
    const all = [];
    for (const slot of Object.keys(ACC)) for (const [k, it] of Object.entries(ACC[slot])) if (!S.owned.includes(k)) all.push(it);
    all.sort((a, b) => a.price - b.price);
    return all[0];
  }
  function contextualTip() {
    const h = new Date().getHours();
    const tips = [];
    if (h < 11) tips.push('Morning! Grab a kopi before your 9am. Cafés near campus are a 3–6 min walk.');
    else if (h < 15) tips.push('Lunch rush! Sunway Square is 10 min away and has loads of student sets.');
    else if (h < 19) tips.push('Study break? Look for "Study Spot" tags. They have seats and plugs.');
    else tips.push('Late-night hunger? SS15 mamaks open till late. Filter by "Food" and walk time.');
    const next = cheapestLocked();
    if (next) {
      const gap = next.price - S.points;
      tips.push(gap > 0 ? `You're ${gap} pts away from the ${next.name}! Claim a deal to get there.` : `You can afford the ${next.name} now! Pop into the Companion tab.`);
    }
    if (!S.vouchers.length) tips.push('Tip: tap "View Deal" then simulate a scan to earn your first +100 pts.');
    return tips;
  }
  let tipIdx = 0;
  function renderStrip() {
    $('#miniPet').innerHTML = petHTML('idle');
    const tips = contextualTip();
    $('#tipBubble').innerHTML = `<span class="pix">${PETS[S.pet].name} SAYS</span>${esc(tips[tipIdx % tips.length])}`;
  }
  $('#companionStrip').addEventListener('click', () => { tipIdx++; renderStrip(); });

  // ------------------------------------------------------------------
  // Explore: promos, hacks, filters, feed
  // ------------------------------------------------------------------
  const F = { q: '', cat: 'All', price: new Set(), walk: 'any', sort: 'rec', dealsOnly: false };

  const PROMOS = [
    { title: 'SUNWAY GEO CAFÉ WEEK', sub: 'Up to 20% cashback on lattes & matcha', ic: 'cup', bg: '#2563EB', go: () => applyQuick({ q: 'Sunway Geo', cat: 'Cafe' }) },
    { title: 'DOUBLE PTS FRIDAY', sub: 'Scan at any Sunway Square shop', ic: 'coin', bg: '#FF6B2C', go: () => applyQuick({ q: 'Sunway Square', cat: 'All' }) },
    { title: 'SS15 LATE-NIGHT EATS', sub: 'Mamak, ramen & BBQ deals after 9pm', ic: 'moon', bg: '#1E3A8A', go: () => applyQuick({ q: 'SS15', cat: 'Food' }) },
    { title: 'WEEKLY QUESTS ARE LIVE', sub: 'Finish quests for bonus points', ic: 'trophy', bg: '#7C3AED', go: () => showTab('wallet') },
  ];
  function renderPromos() {
    $('#promoTrack').innerHTML = PROMOS.map((p, i) => `
      <button class="promo" style="background:${p.bg}" data-i="${i}">
        ${icon(p.ic)}
        <div><div class="p-title">${esc(p.title)}</div><div class="p-sub">${esc(p.sub)}</div></div>
        <span class="badge badge-sample">SAMPLE</span>
      </button>`).join('');
    $('#promoDots').innerHTML = PROMOS.map((_, i) => `<span class="${i ? '' : 'on'}"></span>`).join('');
  }
  $('#promoTrack').addEventListener('click', e => {
    const b = e.target.closest('.promo'); if (b) PROMOS[+b.dataset.i].go();
  });
  $('#promoTrack').addEventListener('scroll', () => {
    const t = $('#promoTrack');
    const i = Math.round(t.scrollLeft / (t.clientWidth + 10));
    $$('#promoDots span').forEach((d, j) => d.classList.toggle('on', i === j));
  }, { passive: true });
  let promoPaused = false;
  $('#promoTrack').addEventListener('pointerdown', () => { promoPaused = true; });
  setInterval(() => {
    const t = $('#promoTrack');
    if (promoPaused || currentTab !== 'explore' || !t.clientWidth) return;
    const i = Math.round(t.scrollLeft / (t.clientWidth + 10));
    const next = (i + 1) % PROMOS.length;
    t.scrollTo({ left: next * (t.clientWidth + 10), behavior: 'smooth' });
  }, 4500);

  const HACKS = [
    { ic: 'cup', title: 'ASK FOR STUDENT PRICE', text: 'Show your Monash ID before you order. Lots of cafés do student pricing or a free upsize, but only if you ask.', by: 'Year 2 · IT', votes: 128 },
    { ic: 'plug', title: 'STUDY SPOTS WITH PLUGS', text: 'Library seats fill by 10am in week 8+. Filter cafés by "Study Spot" for a backup with power points.', by: 'Year 3 · Eng', votes: 97 },
    { ic: 'bus', title: 'TAKE THE BRT', text: 'The BRT Sunway Line links campus to Sunway Pyramid in minutes. Skip the heat and the traffic.', by: 'Year 1 · Business', votes: 76 },
    { ic: 'moon', title: 'SS15 AFTER DARK', text: 'SS15 is busiest 7–10pm. Arrive before 7 to get a table without the queue.', by: 'Year 2 · Arts', votes: 64 },
    { ic: 'bowl', title: 'MAMAK = BUDGET KING', text: 'Roti canai + teh tarik is the cheapest exam-week fuel around. Most mamaks stay open late.', by: 'Year 3 · Med Sci', votes: 151 },
    { ic: 'coin', title: 'STACK YOUR POINTS', text: 'Claim a deal, then finish a weekly quest the same day to double-dip on bonus points.', by: 'Explora team', votes: 42 },
  ];
  function renderHacks() {
    $('#hacks').innerHTML = HACKS.map((h, i) => {
      const on = !!S.upvotes[i];
      return `<article class="hack card">
        <div class="hack-top">${icon(h.ic)}<div class="hack-title">${esc(h.title)}</div></div>
        <p>${esc(h.text)}</p>
        <div class="hack-foot"><span>— ${esc(h.by)}</span>
          <button class="upvote ${on ? 'on' : ''}" data-i="${i}" aria-pressed="${on}">${icon('heart')} ${h.votes + (on ? 1 : 0)}</button></div>
      </article>`;
    }).join('');
  }
  $('#hacks').addEventListener('click', e => {
    const b = e.target.closest('.upvote'); if (!b) return;
    S.upvotes[b.dataset.i] = !S.upvotes[b.dataset.i]; save(); renderHacks();
  });

  const CATS = [
    { k: 'All', label: 'All', ic: 'star' },
    { k: 'Food', label: 'Food', ic: 'bowl' },
    { k: 'Cafe', label: 'Cafes', ic: 'cup' },
    { k: 'Dessert', label: 'Desserts', ic: 'icecream' },
    { k: 'Entertainment', label: 'Entertainment', ic: 'game' },
    { k: 'Sports', label: 'Sports', ic: 'ball' },
    { k: 'Nightlife', label: 'Nightlife', ic: 'moon' },
    { k: 'Retail', label: 'Retail', ic: 'bag' },
  ];
  const PRICES = [{ k: 1, label: '$ <RM12' }, { k: 2, label: '$$ RM12–25' }, { k: 3, label: '$$$ RM25+' }];
  const WALKS = [{ k: 'any', label: 'Any' }, { k: 5, label: '≤ 5 min' }, { k: 10, label: '≤ 10 min' }, { k: 15, label: '≤ 15 min' }, { k: '15+', label: '15+ min' }];
  const SORTS = [{ k: 'rec', label: 'For you' }, { k: 'rating', label: 'Rating' }, { k: 'cash', label: 'Cashback %' }, { k: 'near', label: 'Nearest' }];

  function renderFilters() {
    $('#catChips').innerHTML = CATS.map(c => `<button class="chip ${F.cat === c.k ? 'on' : ''}" role="tab" aria-selected="${F.cat === c.k}" data-cat="${c.k}">${icon(c.ic)}${c.label}</button>`).join('');
    $('#priceSeg').innerHTML = PRICES.map(p => `<button class="${F.price.has(p.k) ? 'on' : ''}" data-price="${p.k}" aria-pressed="${F.price.has(p.k)}">${p.label}</button>`).join('');
    $('#walkSeg').innerHTML = WALKS.map(w => `<button class="${String(F.walk) === String(w.k) ? 'on' : ''}" data-walk="${w.k}">${w.label}</button>`).join('');
    $('#sortSeg').innerHTML = SORTS.map(s => `<button class="${F.sort === s.k ? 'on' : ''}" data-sort="${s.k}">${s.label}</button>`).join('');
    $('#dealsOnly').checked = F.dealsOnly;
    const n = F.price.size + (F.walk !== 'any') + (F.sort !== 'rec') + F.dealsOnly;
    $('#filterCount').hidden = !n; $('#filterCount').textContent = n;
  }
  $('#catChips').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (b) { F.cat = b.dataset.cat; refresh(); } });
  $('#priceSeg').addEventListener('click', e => { const b = e.target.closest('[data-price]'); if (!b) return; const k = +b.dataset.price; F.price.has(k) ? F.price.delete(k) : F.price.add(k); refresh(); });
  $('#walkSeg').addEventListener('click', e => { const b = e.target.closest('[data-walk]'); if (!b) return; const k = b.dataset.walk; F.walk = isNaN(+k) ? k : +k; refresh(); });
  $('#sortSeg').addEventListener('click', e => { const b = e.target.closest('[data-sort]'); if (b) { F.sort = b.dataset.sort; refresh(); } });
  $('#dealsOnly').addEventListener('change', e => { F.dealsOnly = e.target.checked; refresh(); });
  $('#clearFilters').addEventListener('click', () => { Object.assign(F, { q: '', cat: 'All', walk: 'any', sort: 'rec', dealsOnly: false }); F.price.clear(); $('#searchInput').value = ''; refresh(); });
  $('#filterToggle').addEventListener('click', () => {
    const p = $('#filterPanel'); p.hidden = !p.hidden;
    $('#filterToggle').setAttribute('aria-expanded', String(!p.hidden));
  });
  let searchTimer;
  $('#searchInput').addEventListener('input', e => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { F.q = e.target.value; shown = PAGE; renderFeed(); }, 150); });

  function applyQuick({ q, cat }) {
    F.q = q; F.cat = cat; $('#searchInput').value = q;
    refresh();
    $('#feedTitle').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function matches(p) {
    if (F.cat !== 'All' && p.cat !== F.cat) return false;
    if (F.price.size && !F.price.has(p.price)) return false;
    if (F.walk === '15+' ? p.walk < 15 : F.walk !== 'any' && p.walk > F.walk) return false;
    if (F.dealsOnly && !p.hasDeal) return false;
    if (F.q) {
      const q = F.q.toLowerCase().trim();
      const hay = `${p.name} ${p.cuisine} ${p.zone} ${p.cat} ${p.tags.join(' ')} ${p.addr}`.toLowerCase();
      if (!q.split(/\s+/).every(w => hay.includes(w))) return false;
    }
    return true;
  }
  const SCORE = {
    rec: p => p.rating * 2 + (p.hasDeal ? p.pct / 5 : 0) - p.walk / 6 + (p.chain ? -0.6 : 0),
    rating: p => p.rating * 1000 + p.reviews / 1000,
    cash: p => (p.hasDeal ? p.pct : 0) * 100 + p.rating,
    near: p => -p.walk * 100 + p.rating,
  };

  const PAGE = 20;
  let shown = PAGE;
  function refresh() { shown = PAGE; renderFilters(); renderFeed(); }

  function dealCard(p) {
    const c = claimed(p.id);
    return `<article class="deal-card card ${p.sponsored ? 'sponsored' : ''}" data-id="${p.id}">
      ${thumb(p)}
      <div class="deal-body">
        <div class="deal-top"><div class="deal-name">${esc(p.name)}</div>${dealBadge(p)}</div>
        <div class="deal-meta">${icon('pin')} ${esc(p.zone)} • ${icon('walk')} ${p.walk} min walk • ${PRICE_LABEL[p.price]}</div>
        <div class="deal-meta">${stars(p.rating)}<span class="rating-num">${p.rating.toFixed(1)}</span> (${p.reviews})
          ${p.sponsored ? '<span class="badge badge-sponsor" style="margin-left:auto">SPONSORED</span>' : ''}</div>
        ${p.tags.length ? `<div class="tags">${p.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
        <div class="deal-foot">
          ${c ? '<span class="claimed-flag">✓ IN WALLET</span>' : `<span class="deal-perk">${esc(p.hasDeal ? p.perk : 'Check in to earn points')}</span>`}
          <button class="btn btn-sm" data-open="${p.id}">View Deal</button>
        </div>
      </div>
    </article>`;
  }

  function renderFeed() {
    const list = PLACES.filter(p => matches(p) && !p.sponsored).sort((a, b) => SCORE[F.sort](b) - SCORE[F.sort](a));
    const ads = PLACES.filter(p => p.sponsored && matches(p));
    const total = list.length + ads.length;
    const slice = list.slice(0, shown);
    // Mix sponsored cards into the feed at positions 2 and 7.
    const items = slice.map(dealCard);
    ads.forEach((p, i) => {
      const pos = Math.min(items.length, i === 0 ? 2 : 7);
      items.splice(pos, 0, dealCard(p));
      S.ads.imp[p.id] = (S.ads.imp[p.id] || 0) + 1;
    });
    if (ads.length) save();

    const titleBits = [];
    if (F.cat !== 'All') titleBits.push(CATS.find(c => c.k === F.cat).label.toUpperCase());
    $('#feedTitle').textContent = titleBits.length ? titleBits[0] + ' DEALS' : 'NEARBY DEALS';
    $('#feedCount').textContent = `${total} place${total === 1 ? '' : 's'}`;

    if (!total) {
      const retail = F.cat === 'Retail';
      $('#feed').innerHTML = `<div class="empty card">${icon(retail ? 'bag' : 'search')}
        <p>${retail ? 'No retail shops in the place list yet. The team is still adding them.' : 'Nothing matches. Try fewer filters or a different word.'}</p></div>`;
    } else {
      $('#feed').innerHTML = items.join('');
    }
    $('#loadMore').hidden = shown >= list.length;
    $('#loadMore').textContent = `Load more (${list.length - shown} left)`;
  }
  $('#loadMore').addEventListener('click', () => { shown += PAGE; renderFeed(); });
  $('#feed').addEventListener('click', e => {
    const card = e.target.closest('[data-id]'); if (card) openDeal(+card.dataset.id);
  });

  // ------------------------------------------------------------------
  // Deal modal
  // ------------------------------------------------------------------
  function voucherCode(id) {
    const r = rng(id * 31 + 7);
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = ''; for (let i = 0; i < 4; i++) s += abc[Math.floor(r() * abc.length)];
    return `EXP-${String(id).padStart(3, '0')}-${s}`;
  }
  let modalId = null;
  function openDeal(id) {
    const p = byId[id]; if (!p) return;
    modalId = id;
    if (p.sponsored) { S.ads.clk[id] = (S.ads.clk[id] || 0) + 1; save(); }
    renderModal();
    $('#modal').hidden = false;
    $('#modalClose').focus();
  }
  function closeModal() { $('#modal').hidden = true; modalId = null; if (currentTab === 'explore') renderFeed(); }
  $('#modalClose').addEventListener('click', closeModal);
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });

  function renderModal(scanning = false) {
    const p = byId[modalId];
    const c = claimed(p.id);
    const code = voucherCode(p.id);
    const where = p.unit ? `${p.area === 'Sunway Square' ? 'Sunway Square Mall' : 'Sunway Geo Avenue'}, ${p.unit}` : (p.addr || p.zone);
    const cash = p.hasDeal ? (SPEND[p.price] * p.pct / 100).toFixed(2) : null;
    $('#modalBody').innerHTML = `
      <div class="m-head">${thumb(p)}
        <div>
          ${p.sponsored ? '<span class="badge badge-sponsor">SPONSORED</span> ' : ''}
          <h3 class="m-title" id="modalTitle">${esc(p.name)}</h3>
          <div class="deal-meta">${icon('pin')} ${esc(p.zone)} • ${icon('walk')} ${p.walk} min walk • ${PRICE_LABEL[p.price]}</div>
          <div class="deal-meta">${stars(p.rating)}<span class="rating-num">${p.rating.toFixed(1)}</span> (${p.reviews} student reviews)</div>
        </div>
      </div>
      ${p.tags.length ? `<div class="tags" style="margin-top:10px">${p.tags.map(t => `<span class="tag ok">✓ ${esc(t)}</span>`).join('')}</div>` : ''}

      <div class="deal-box">
        <div class="big">${p.hasDeal ? p.pct + '%' : '+100'}</div>
        <div>
          <div class="what">${p.hasDeal ? 'Cashback in Explora points' : 'Check-in reward'}</div>
          <div class="small">${esc(p.hasDeal ? p.perk : 'No cashback deal yet: scan to earn points anyway')}</div>
          ${cash ? `<div class="small muted">≈ RM${cash} back on a RM${SPEND[p.price]} spend</div>` : ''}
        </div>
      </div>

      <div class="qr-wrap">
        <div class="qr">${fakeQR(code)}</div>
        <div>
          <div class="muted small">Show this at the counter</div>
          <div class="qr-code">${code}</div>
          <div class="muted small" style="margin-top:6px">${c ? `Claimed ${ago(c.at)}` : 'Valid until 31 Jan 2027'}</div>
        </div>
      </div>

      <ul class="terms">
        <li>Valid with a current Monash University Malaysia student ID.</li>
        <li>One redemption per student per merchant${p.hasDeal ? '; min. spend RM10' : ''}.</li>
        <li>Can't be combined with other promos. Sample terms for this prototype.</li>
      </ul>

      <div class="info-list">
        <div><b>Where</b><span>${esc(where)}${p.approx ? ' <span class="muted">(mall location)</span>' : ''}</span></div>
        ${p.cuisine ? `<div><b>Serves</b><span>${esc(p.cuisine)}</span></div>` : ''}
        ${p.hours ? `<div><b>Hours</b><span>${esc(p.hours)}</span></div>` : ''}
        ${p.phone ? `<div><b>Phone</b><span>${esc(p.phone)}</span></div>` : ''}
        <div><b>Links</b><span><a href="${esc(p.maps)}" target="_blank" rel="noopener">Google Maps</a>${p.web ? ` · <a href="${esc(p.web)}" target="_blank" rel="noopener">Website</a>` : ''}</span></div>
        <div><b>Source</b><span class="muted">${esc(p.src)}</span></div>
      </div>

      <div class="m-actions">
        ${c
          ? `<button class="btn btn-blue" disabled>✓ SAVED TO WALLET</button>`
          : `<button class="btn" id="scanBtn" ${scanning ? 'disabled' : ''}>${scanning ? 'SCANNING…' : 'SIMULATE STORE SCAN (+100 PTS)'}</button>`}
        <button class="btn btn-ghost" id="mapBtn">${icon('pin')} SHOW ON MAP</button>
      </div>`;
    const scan = $('#scanBtn');
    if (scan) scan.addEventListener('click', simulateScan);
    $('#mapBtn').addEventListener('click', () => { const id = modalId; closeModal(); showTab('map'); focusOnPlace(id); });
  }

  function simulateScan() {
    renderModal(true);
    setTimeout(() => {
      const p = byId[modalId]; if (!p || claimed(p.id)) return;
      const cash = p.hasDeal ? +(SPEND[p.price] * p.pct / 100).toFixed(2) : 0;
      S.vouchers.unshift({ id: p.id, at: Date.now(), code: voucherCode(p.id), cash });
      if (cash) S.history.unshift({ kind: 'cash', label: `${p.name} · ${p.pct}% cashback`, amount: `RM${cash.toFixed(2)}`, at: Date.now() });
      if (p.sponsored) S.ads.red[p.id] = (S.ads.red[p.id] || 0) + 1;
      addPoints(100, `Scan at ${p.name}`);
      renderModal();
      confetti();
      toast('+100 PTS!', `${p.name} voucher saved to your Wallet`);
    }, 900);
  }

  // ------------------------------------------------------------------
  // Map
  // ------------------------------------------------------------------
  const B = { lat: 3.088, lng: 101.577, k: 25000 }; // 1 deg = 25000 map units
  const proj = (lat, lng) => ({ x: (lng - B.lng) * B.k, y: (B.lat - lat) * B.k });
  const MAP_W = 1050, MAP_H = 850;
  const MON = proj(MONASH.lat, MONASH.lng);
  const BRT = [
    { name: 'BRT Setia Jaya', lat: 3.0830, lng: 101.6110 },
    { name: 'BRT Sunway Lagoon', lat: 3.0700, lng: 101.6055 },
    { name: 'BRT SunU–Monash', lat: 3.0665, lng: 101.6040 },
    { name: 'BRT South Quay–USJ 1', lat: 3.0590, lng: 101.6000 },
    { name: 'BRT USJ 7', lat: 3.0550, lng: 101.5920 },
  ];
  const MALLS = {
    'Sunway Square': { label: 'Sunway Square Mall', dx: -16, dy: -10 },
    'Sunway Geo Avenue': { label: 'Sunway Geo Avenue', dx: 16, dy: 10 },
  };
  const MAP_FILTERS = [
    { k: 'all', label: 'All', ic: 'star', cats: null },
    { k: 'food', label: 'Food', ic: 'bowl', cats: ['Food'] },
    { k: 'cafe', label: 'Cafés & Desserts', ic: 'cup', cats: ['Cafe', 'Dessert'] },
    { k: 'fun', label: 'Entertainment', ic: 'game', cats: ['Entertainment', 'Sports', 'Nightlife'] },
    { k: 'retail', label: 'Retail', ic: 'bag', cats: ['Retail'] },
    { k: 'campus', label: 'Campus / BRT', ic: 'cap', cats: [] },
  ];
  let mapFilter = 'all';
  let vb = null;
  let selected = null;
  let mapBuilt = false;

  function staticLayer() {
    const label = (x, y, t, size = 22, fill = '#1E3A8A', op = .55) =>
      `<text x="${x}" y="${y}" font-family="Silkscreen, monospace" font-size="${size}" fill="${fill}" opacity="${op}" text-anchor="middle">${t}</text>`;
    const brtPath = BRT.map((s, i) => { const p = proj(s.lat, s.lng); return `${i ? 'L' : 'M'}${p.x.toFixed(0)},${p.y.toFixed(0)}`; }).join(' ');
    const lag = proj(3.0696, 101.6067), pyr = proj(3.0725, 101.6075);
    return `
      <defs>
        <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <rect width="20" height="20" fill="#EAF3FF"/><path d="M20 0H0V20" fill="none" stroke="#D3E4FB" stroke-width="2"/>
        </pattern>
        <pattern id="water" width="12" height="12" patternUnits="userSpaceOnUse">
          <rect width="12" height="12" fill="#93C5FD"/><rect x="2" y="4" width="5" height="2" fill="#BFDBFE"/>
        </pattern>
      </defs>
      <rect x="-600" y="-600" width="${MAP_W + 1200}" height="${MAP_H + 1200}" fill="url(#grid)"/>
      <!-- neighbourhood blocks -->
      <rect x="150" y="190" width="230" height="160" rx="6" fill="#FFF1E8" stroke="#FDBA94" stroke-width="3"/>
      <rect x="390" y="170" width="120" height="110" rx="6" fill="#F5F3FF" stroke="#C4B5FD" stroke-width="3"/>
      <rect x="760" y="160" width="230" height="200" rx="6" fill="#F0FDF4" stroke="#86EFAC" stroke-width="3"/>
      <rect x="360" y="380" width="200" height="200" rx="6" fill="#FEFCE8" stroke="#FDE68A" stroke-width="3"/>
      <rect x="250" y="680" width="330" height="150" rx="6" fill="#FDF2F8" stroke="#F9A8D4" stroke-width="3"/>
      <!-- roads -->
      <path d="M-600,135 L400,75 L1650,0" stroke="#fff" stroke-width="26" fill="none"/>
      <path d="M-600,135 L400,75 L1650,0" stroke="#C7D2FE" stroke-width="26" fill="none" stroke-dasharray="2 18" opacity=".9"/>
      <path d="M375,-600 L362,400 L330,1450" stroke="#fff" stroke-width="16" fill="none"/>
      <path d="M-600,655 L520,640 L1650,560" stroke="#fff" stroke-width="16" fill="none"/>
      <path d="M880,-600 L860,400 L820,1450" stroke="#fff" stroke-width="12" fill="none"/>
      ${label(180, 62, 'FEDERAL HWY', 16, '#1E3A8A', .6)}
      <!-- BRT line -->
      <path d="${brtPath}" stroke="#2563EB" stroke-width="7" fill="none" stroke-dasharray="14 8" stroke-linecap="square"/>
      <!-- Sunway Lagoon & Pyramid -->
      <ellipse cx="${lag.x}" cy="${lag.y + 10}" rx="62" ry="36" fill="url(#water)" stroke="#1E3A8A" stroke-width="3"/>
      ${label(lag.x, lag.y + 64, 'SUNWAY LAGOON', 15, '#1E3A8A', .75)}
      <rect x="${pyr.x - 46}" y="${pyr.y - 30}" width="92" height="44" fill="#FFE8DC" stroke="#1E3A8A" stroke-width="3"/>
      <path d="M${pyr.x - 22},${pyr.y - 30} L${pyr.x},${pyr.y - 52} L${pyr.x + 22},${pyr.y - 30}Z" fill="#FACC15" stroke="#1E3A8A" stroke-width="3"/>
      ${label(pyr.x, pyr.y + 34, 'SUNWAY PYRAMID', 14, '#1E3A8A', .75)}
      <!-- Monash campus -->
      <rect x="${MON.x - 70}" y="${MON.y - 34}" width="120" height="78" fill="#DBEAFE" stroke="#1E3A8A" stroke-width="3" stroke-dasharray="8 4"/>
      ${label(265, 280, 'SS15', 30)}
      ${label(140, 175, 'SS16', 20)}
      ${label(450, 230, 'SS12', 22)}
      ${label(460, 470, 'SS13', 26)}
      ${label(875, 250, 'PJS 7/8', 24)}
      ${label(415, 760, 'USJ / SUBANG', 22)}
      ${label(700, 640, 'BANDAR SUNWAY', 18)}`;
  }

  function nested(svgStr, x, y, size) {
    return svgStr.replace('<svg ', `<svg x="${x}" y="${y}" width="${size}" height="${size}" `);
  }

  function renderPins() {
    const k = vb.w / 700;
    const f = MAP_FILTERS.find(m => m.k === mapFilter);
    let out = '';
    const clusters = {};
    if (f.cats === null || f.cats.length) {
      PLACES.forEach(p => {
        if (f.cats && !f.cats.includes(p.cat)) return;
        if (p.approx) { (clusters[p.area] = clusters[p.area] || []).push(p); return; }
        const { x, y } = proj(p.lat, p.lng);
        const s = (p.sponsored ? 16 : 11) * k;
        const col = (CAT_META[p.cat] || CAT_META.Food).pin;
        out += `<g class="pin ${selected === 'p' + p.id ? 'sel' : ''}" data-pin="p${p.id}" tabindex="0" role="button" aria-label="${esc(p.name)}">
          <rect x="${x - s}" y="${y - s}" width="${s * 2.6}" height="${s * 2.6}" fill="transparent"/>
          <rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" fill="${col}" stroke="${selected === 'p' + p.id ? '#FF6B2C' : '#1E3A8A'}" stroke-width="${2.2 * k}"/>
          ${p.hasDeal ? `<rect x="${x + s * .35}" y="${y - s * .85}" width="${s * .5}" height="${s * .5}" fill="#FACC15" stroke="#1E3A8A" stroke-width="${1.2 * k}"/>` : ''}
        </g>`;
      });
      Object.entries(clusters).forEach(([area, list]) => {
        const m = MALLS[area];
        const base = proj(list[0].lat, list[0].lng);
        const x = base.x + m.dx * k, y = base.y + m.dy * k, s = 30 * k;
        const sel = selected === 'm' + area;
        out += `<g class="pin" data-pin="m${esc(area)}" tabindex="0" role="button" aria-label="${esc(m.label)}, ${list.length} places">
          <rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" fill="${sel ? '#FF6B2C' : '#fff'}" stroke="#1E3A8A" stroke-width="${3 * k}"/>
          <text x="${x}" y="${y + 6 * k}" text-anchor="middle" font-family="Silkscreen, monospace" font-size="${15 * k}" fill="${sel ? '#fff' : '#1E3A8A'}">${list.length}</text>
        </g>`;
      });
    }
    // Campus + BRT always visible
    BRT.forEach((b, i) => {
      const { x, y } = proj(b.lat, b.lng); const s = 20 * k;
      out += `<g class="pin" data-pin="b${i}" tabindex="0" role="button" aria-label="${esc(b.name)}">
        <rect x="${x - s / 2 - 2 * k}" y="${y - s / 2 - 2 * k}" width="${s + 4 * k}" height="${s + 4 * k}" fill="#fff" stroke="#1E3A8A" stroke-width="${2 * k}"/>
        ${nested(icon('bus'), x - s / 2, y - s / 2, s)}</g>`;
    });
    const s = 34 * k;
    out += `<g class="pin" data-pin="monash" tabindex="0" role="button" aria-label="Monash University Malaysia">
      <rect x="${MON.x - s / 2 - 4 * k}" y="${MON.y - s / 2 - 4 * k}" width="${s + 8 * k}" height="${s + 8 * k}" fill="#FF6B2C" stroke="#1E3A8A" stroke-width="${3 * k}"/>
      ${nested(icon('cap'), MON.x - s / 2, MON.y - s / 2 + 3 * k, s)}
      <text x="${MON.x}" y="${MON.y + s + 6 * k}" text-anchor="middle" font-family="Silkscreen, monospace" font-size="${14 * k}" fill="#1E3A8A" stroke="#fff" stroke-width="${4 * k}" paint-order="stroke">MONASH</text></g>`;
    $('#pinLayer').innerHTML = out;
  }

  function applyVB() {
    const box = $('#mapSvg').getBoundingClientRect();
    if (box.width) vb.h = vb.w * (box.height / box.width);
    $('#mapSvg').setAttribute('viewBox', `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);
  }
  function centerOn(x, y, w) {
    const box = $('#mapSvg').getBoundingClientRect();
    vb.w = w; vb.h = w * ((box.height || 430) / (box.width || 400));
    vb.x = x - vb.w / 2; vb.y = y - vb.h / 2;
    applyVB(); renderPins();
  }
  function zoom(factor, cx, cy) {
    const nw = Math.min(1400, Math.max(160, vb.w * factor));
    const f = nw / vb.w;
    if (cx === undefined) { cx = vb.x + vb.w / 2; cy = vb.y + vb.h / 2; }
    vb.x = cx - (cx - vb.x) * f; vb.y = cy - (cy - vb.y) * f; vb.w = nw;
    applyVB(); renderPins();
  }

  function renderMap() {
    const svgEl = $('#mapSvg');
    $('#mapChips').innerHTML = MAP_FILTERS.map(m => `<button class="chip ${mapFilter === m.k ? 'on' : ''}" data-mf="${m.k}">${icon(m.ic)}${m.label}</button>`).join('');
    $('#mapLegend').innerHTML = ['Food', 'Cafe', 'Dessert', 'Entertainment', 'Sports', 'Nightlife'].map(c => `<span><i style="background:${CAT_META[c].pin}"></i>${CAT_META[c].label}</span>`).join('') + '<span><i style="background:#FACC15"></i>DEAL</span>';
    if (!mapBuilt) {
      svgEl.innerHTML = `<g>${staticLayer()}</g><g id="pinLayer"></g>`;
      vb = { x: 0, y: 0, w: 700, h: 700 };
      mapBuilt = true;
      requestAnimationFrame(() => centerOn(MON.x + 40, MON.y - 120, 700));
    } else {
      applyVB(); renderPins();
    }
  }
  function focusOnPlace(id) {
    const p = byId[id];
    const pos = proj(p.lat, p.lng);
    selected = p.approx ? 'm' + p.area : 'p' + id;
    requestAnimationFrame(() => { centerOn(pos.x, pos.y, 360); showPlacePreview(p); });
  }

  $('#mapChips').addEventListener('click', e => {
    const b = e.target.closest('[data-mf]'); if (!b) return;
    mapFilter = b.dataset.mf; selected = null; $('#mapPreview').hidden = true;
    renderMap();
    if (mapFilter === 'retail') toast('NO RETAIL YET', 'Retail shops are not in the place list yet', 'bag');
  });
  $('#zoomIn').addEventListener('click', () => zoom(1 / 1.4));
  $('#zoomOut').addEventListener('click', () => zoom(1.4));
  $('#zoomReset').addEventListener('click', () => centerOn(MON.x + 40, MON.y - 120, 700));

  // drag to pan, wheel to zoom
  (function () {
    const el = $('#mapSvg');
    let drag = null, moved = false;
    el.addEventListener('pointerdown', e => {
      drag = { x: e.clientX, y: e.clientY, vx: vb.x, vy: vb.y }; moved = false;
    });
    el.addEventListener('pointermove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      if (!moved) { el.setPointerCapture(e.pointerId); el.classList.add('dragging'); }
      moved = true;
      const scale = vb.w / el.getBoundingClientRect().width;
      vb.x = drag.vx - dx * scale; vb.y = drag.vy - dy * scale;
      applyVB();
    });
    const end = () => { drag = null; el.classList.remove('dragging'); };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('click', e => {
      if (moved) { moved = false; return; }
      const g = e.target.closest('[data-pin]'); if (g) selectPin(g.dataset.pin);
    });
    el.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const g = e.target.closest('[data-pin]'); if (g) { e.preventDefault(); selectPin(g.dataset.pin); }
    });
    el.addEventListener('wheel', e => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const cx = vb.x + (e.clientX - r.left) / r.width * vb.w;
      const cy = vb.y + (e.clientY - r.top) / r.height * vb.h;
      zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, cx, cy);
    }, { passive: false });
  })();

  function selectPin(key) {
    selected = key;
    renderPins();
    const box = $('#mapPreview');
    if (key === 'monash') {
      box.innerHTML = `<div class="mp-head"><div class="thumb" style="background:#FFE8DC">${icon('cap')}</div>
        <div><div class="deal-name">Monash University Malaysia</div><div class="deal-meta">Jalan Lagoon Selatan, Bandar Sunway</div></div></div>
        <div class="walk-line">${icon('walk')} All walk times in Explora are measured from here.</div>`;
    } else if (key[0] === 'b') {
      const b = BRT[+key.slice(1)];
      const d = Math.round(dist(b, MONASH) * 1000 / 80);
      box.innerHTML = `<div class="mp-head"><div class="thumb" style="background:#DBEAFE">${icon('bus')}</div>
        <div><div class="deal-name">${esc(b.name)}</div><div class="deal-meta">BRT Sunway Line · location approximate</div></div></div>
        <div class="walk-line">${icon('walk')} ~${Math.max(2, d)} min walk from Monash</div>`;
    } else if (key[0] === 'm') {
      const area = key.slice(1);
      const f = MAP_FILTERS.find(m => m.k === mapFilter);
      const list = PLACES.filter(p => p.area === area && (!f.cats || f.cats.includes(p.cat))).sort((a, b) => (b.hasDeal ? b.pct : 0) - (a.hasDeal ? a.pct : 0));
      box.innerHTML = `<div class="mp-head"><div class="thumb" style="background:#FFF8D6">${icon('bag')}</div>
        <div><div class="deal-name">${esc(MALLS[area].label)}</div><div class="deal-meta">${list.length} places · ${list.filter(p => p.hasDeal).length} with cashback</div></div></div>
        <div class="walk-line">${icon('walk')} ${list[0] ? list[0].walk : '?'} min walk from Monash</div>
        <div class="cluster-list">${list.map(p => `<button class="chip" data-place="${p.id}">${icon((CAT_META[p.cat] || CAT_META.Food).icon)}${esc(p.name)}${p.hasDeal ? ` · ${p.pct}%` : ''}</button>`).join('')}</div>`;
    } else {
      showPlacePreview(byId[+key.slice(1)]);
      return;
    }
    box.hidden = false;
    hydrate(box);
  }
  function showPlacePreview(p) {
    const box = $('#mapPreview');
    box.innerHTML = `<div class="mp-head">${thumb(p)}
        <div style="flex:1;min-width:0"><div class="deal-top"><div class="deal-name">${esc(p.name)}</div>${dealBadge(p)}</div>
        <div class="deal-meta">${esc(p.zone)} • ${PRICE_LABEL[p.price]} • ${stars(p.rating)}<span class="rating-num">${p.rating.toFixed(1)}</span></div></div></div>
      <div class="walk-line">${icon('walk')} ${p.walk} min walk from Monash (${(p.km || 0).toFixed(2)} km)</div>
      <div class="deal-meta" style="margin-top:4px">${p.hasDeal ? `Active deal: ${esc(p.perk)}` : 'No cashback yet. Check in for +100 pts.'}</div>
      <div class="mp-actions">
        <button class="btn" data-place="${p.id}">VIEW DEAL</button>
        <a class="btn btn-ghost" href="${esc(p.maps)}" target="_blank" rel="noopener">DIRECTIONS</a>
      </div>`;
    box.hidden = false;
  }
  $('#mapPreview').addEventListener('click', e => {
    const b = e.target.closest('[data-place]'); if (!b) return;
    const p = byId[+b.dataset.place];
    if (b.classList.contains('chip')) showPlacePreview(p); else openDeal(p.id);
  });
  function dist(a, b) {
    const R = 6371, t = Math.PI / 180;
    const dLat = (b.lat - a.lat) * t, dLng = (b.lng - a.lng) * t;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  window.addEventListener('resize', () => { if (currentTab === 'map' && vb) { applyVB(); } });

  // ------------------------------------------------------------------
  // Companion tab
  // ------------------------------------------------------------------
  const SLOTS = [{ k: 'hat', label: 'HATS' }, { k: 'glasses', label: 'GLASSES' }, { k: 'outfit', label: 'OUTFITS' }];
  let closetTab = 'hat';
  const CHEERS = ['Let\'s find a new café today!', 'Purr-fect deal hunting!', 'Every scan = +100 pts!', 'Snack break? I\'m in.', 'Looking sharp, explorer!', 'Try a place you\'ve never been!'];

  function renderCompanion(bubbleText) {
    $('#petSwitch').innerHTML = Object.entries(PETS).map(([k, p]) =>
      `<button class="chip ${S.pet === k ? 'on' : ''}" data-pet="${k}" aria-pressed="${S.pet === k}">${p.species}</button>`).join('');
    $('#petName').textContent = PETS[S.pet].name;
    $('#bigPet').innerHTML = petHTML('idle');
    const tips = contextualTip();
    $('#stageBubble').innerHTML = `<span class="pix">${PETS[S.pet].name}</span>${esc(bubbleText || tips[tipIdx % tips.length])}`;
    $('#closetTabs').innerHTML = SLOTS.map(s => `<button role="tab" aria-selected="${closetTab === s.k}" class="${closetTab === s.k ? 'on' : ''}" data-slot="${s.k}">${s.label}</button>`).join('');
    $('#ownedCount').textContent = `${S.owned.length}/9 owned`;
    $('#closetItems').innerHTML = Object.entries(ACC[closetTab]).map(([k, it]) => {
      const owned = S.owned.includes(k);
      const on = S.equip[closetTab] === k;
      let btn;
      if (on) btn = `<button class="btn btn-ghost" data-act="unequip" data-k="${k}">Unequip</button>`;
      else if (owned) btn = `<button class="btn btn-blue" data-act="equip" data-k="${k}">Equip</button>`;
      else if (S.points >= it.price) btn = `<button class="btn" data-act="buy" data-k="${k}"><span class="price">${icon('coin')}${it.price}</span></button>`;
      else btn = `<button class="btn" disabled title="Need ${it.price - S.points} more pts"><span class="price">${icon('coin')}${it.price}</span></button>`;
      return `<div class="item ${on ? 'equipped' : ''} ${!owned && S.points < it.price ? 'locked' : ''}">
        <div class="item-art">${Pixel.svg(it.grid)}</div>
        <div class="item-name">${esc(it.name)}</div>${btn}</div>`;
    }).join('');
  }
  $('#petSwitch').addEventListener('click', e => {
    const b = e.target.closest('[data-pet]'); if (!b) return;
    S.pet = b.dataset.pet; save(); renderCompanion(`Hi! I'm ${PETS[S.pet].name}. Let's go exploring!`);
  });
  $('#closetTabs').addEventListener('click', e => { const b = e.target.closest('[data-slot]'); if (b) { closetTab = b.dataset.slot; renderCompanion(); } });
  $('#closetItems').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const k = b.dataset.k, it = ACC[closetTab][k];
    if (b.dataset.act === 'buy') {
      if (S.points < it.price) return;
      S.owned.push(k); S.equip[closetTab] = k;
      addPoints(-it.price, `Bought ${it.name}`);
      confetti();
      toast('NEW ITEM!', `${it.name} unlocked and equipped`, 'gift');
      renderCompanion(`Ooh, a ${it.name}! How do I look?`);
      return;
    }
    S.equip[closetTab] = b.dataset.act === 'equip' ? k : null;
    save();
    renderCompanion(b.dataset.act === 'equip' ? `${it.name} on. Looking fresh!` : 'Back to basics.');
  });
  $('#bigPet').addEventListener('click', () => {
    renderCompanion(CHEERS[Math.floor(Math.random() * CHEERS.length)]);
    const pet = $('#bigPet .pet');
    pet.classList.remove('idle'); pet.style.transform = 'translateY(-14px)';
    setTimeout(() => { pet.style.transform = ''; pet.classList.add('idle'); }, 180);
  });

  // ------------------------------------------------------------------
  // Wallet tab
  // ------------------------------------------------------------------
  const QUESTS = [
    { id: 'first', ic: 'flag', title: 'First Bite', desc: 'Claim any deal', goal: 1, reward: 50, prog: v => v.length },
    { id: 'cafe', ic: 'cup', title: 'Café Hopper', desc: 'Claim deals at 3 cafés', goal: 3, reward: 80, prog: v => v.filter(x => byId[x.id].cat === 'Cafe').length },
    { id: 'zones', ic: 'pin', title: 'Zone Explorer', desc: 'Claim deals in 3 different zones', goal: 3, reward: 100, prog: v => new Set(v.map(x => byId[x.id].zone)).size },
    { id: 'ss15', ic: 'moon', title: 'SS15 Night Crawl', desc: 'Claim 2 deals in SS15', goal: 2, reward: 60, prog: v => v.filter(x => byId[x.id].zone === 'SS15').length },
  ];
  const LEVEL_STEP = 300;

  function renderWallet() {
    const lvl = 1 + Math.floor(S.lifetime / LEVEL_STEP);
    const into = S.lifetime % LEVEL_STEP;
    const cashTotal = S.vouchers.reduce((a, v) => a + (v.cash || 0), 0);
    $('#profileCard').innerHTML = `
      <div class="profile-top">
        <div class="avatar-box">${petHTML()}</div>
        <div style="flex:1">
          <span class="lvl">LV ${lvl} · ${lvl < 3 ? 'ROOKIE' : lvl < 6 ? 'EXPLORER' : 'LEGEND'}</span>
          <div class="p-name">Monash Explorer</div>
          <div class="muted small">${into}/${LEVEL_STEP} XP to LV ${lvl + 1}</div>
        </div>
      </div>
      <div class="bar gold" role="progressbar" aria-valuemin="0" aria-valuemax="${LEVEL_STEP}" aria-valuenow="${into}"><i style="width:${into / LEVEL_STEP * 100}%"></i></div>
      <div class="stats">
        <div class="stat"><div class="v">${S.points}</div><div class="l">Points</div></div>
        <div class="stat"><div class="v">${S.vouchers.length}</div><div class="l">Vouchers</div></div>
        <div class="stat"><div class="v">RM${cashTotal.toFixed(0)}</div><div class="l">Cashback</div></div>
      </div>`;

    $('#voucherCount').textContent = S.vouchers.length ? `${S.vouchers.length} saved` : '';
    $('#vouchers').innerHTML = S.vouchers.length ? S.vouchers.map(v => {
      const p = byId[v.id];
      return `<button class="voucher" data-place="${p.id}">${thumb(p)}
        <div class="v-body"><div class="v-name">${esc(p.name)}</div><div class="v-sub">${esc(v.code)} · ${ago(v.at)}</div></div>
        <div class="v-pct">${p.hasDeal ? p.pct + '%' : '+100'}<small>${p.hasDeal ? 'CASHBACK' : 'CHECK-IN'}</small></div></button>`;
    }).join('') : `<div class="empty card">${icon('wallet')}<p>No vouchers yet. Open any deal and simulate a scan.</p>
      <button class="btn" style="margin-top:12px" data-go="explore">Find a deal</button></div>`;

    $('#quests').innerHTML = QUESTS.map(q => {
      const n = Math.min(q.goal, q.prog(S.vouchers));
      const done = n >= q.goal, got = S.questsClaimed.includes(q.id);
      return `<div class="quest card">
        <div class="quest-top">${icon(q.ic)}<div><div class="q-title">${esc(q.title)}</div><div class="q-desc">${esc(q.desc)}</div></div>
          <span class="q-reward">${icon('coin')}+${q.reward}</span></div>
        <div class="q-foot">
          <div class="bar ${done ? 'done' : ''}" role="progressbar" aria-valuemin="0" aria-valuemax="${q.goal}" aria-valuenow="${n}"><i style="width:${n / q.goal * 100}%"></i></div>
          ${done ? (got ? '<span class="claimed-flag">✓ CLAIMED</span>' : `<button class="btn btn-sm" data-quest="${q.id}">Claim</button>`) : `<span class="q-num">${n}/${q.goal}</span>`}
        </div></div>`;
    }).join('');

    $('#history').innerHTML = S.history.slice(0, 12).map(h => `
      <div class="row-item">${icon(h.kind === 'cash' ? 'coin' : h.amount.startsWith('-') ? 'gift' : 'star')}
        <div><b>${esc(h.label)}</b><div class="when">${ago(h.at)}</div></div>
        <span class="amt" style="${h.amount.startsWith('-') ? 'color:var(--orange-dark)' : ''}">${esc(h.amount)}</span></div>`).join('');

    renderInsights();
  }
  $('#view-wallet').addEventListener('click', e => {
    const v = e.target.closest('[data-place]'); if (v) { openDeal(+v.dataset.place); return; }
    const g = e.target.closest('[data-go]'); if (g) { showTab(g.dataset.go); return; }
    const q = e.target.closest('[data-quest]');
    if (q) {
      const quest = QUESTS.find(x => x.id === q.dataset.quest);
      S.questsClaimed.push(quest.id);
      addPoints(quest.reward, `Quest: ${quest.title}`);
      confetti(); toast('QUEST COMPLETE!', `+${quest.reward} pts for ${quest.title}`, 'trophy');
      renderWallet();
    }
  });

  // Merchant ad insights: sample baseline + live counts from this browser.
  let insightId = SPONSORED[0];
  function renderInsights() {
    const box = $('#insights');
    box.hidden = !$('#insightsToggle').checked;
    if (box.hidden) return;
    const p = byId[insightId];
    const r = rng(insightId * 101);
    const base = { imp: 3200 + Math.floor(r() * 2400), clk: 0, red: 0 };
    base.clk = Math.floor(base.imp * (0.07 + r() * 0.05));
    base.red = Math.floor(base.clk * (0.22 + r() * 0.12));
    const imp = base.imp + (S.ads.imp[insightId] || 0);
    const clk = base.clk + (S.ads.clk[insightId] || 0);
    const red = base.red + (S.ads.red[insightId] || 0);
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => ({ d, v: Math.round(imp / 7 * (0.6 + r() * 0.8)) }));
    const max = Math.max(...days.map(x => x.v));
    box.innerHTML = `<div class="insights card">
      <div class="ins-head"><div class="pix" style="font-size:12px">AD DASHBOARD</div><span class="badge badge-sample">SAMPLE + LIVE</span></div>
      <div class="ins-select">${SPONSORED.map(id => `<button class="chip ${id === insightId ? 'on' : ''}" data-ins="${id}">${esc(byId[id].name)}</button>`).join('')}</div>
      <div class="muted small">${esc(p.name)} · Sponsored card in Explore feed · last 7 days</div>
      <div class="kpis">
        <div class="kpi"><div class="l">Impressions</div><div class="v">${imp.toLocaleString()}</div><div class="d">▲ ${(8 + r() * 14).toFixed(0)}% vs last wk</div></div>
        <div class="kpi"><div class="l">Card taps</div><div class="v">${clk.toLocaleString()}</div><div class="d">${(clk / imp * 100).toFixed(1)}% tap rate</div></div>
        <div class="kpi"><div class="l">Redemptions</div><div class="v">${red.toLocaleString()}</div><div class="d">${(red / clk * 100).toFixed(0)}% of taps</div></div>
        <div class="kpi"><div class="l">Est. student spend</div><div class="v">RM${(red * SPEND[p.price]).toLocaleString()}</div><div class="d">at RM${SPEND[p.price]} avg</div></div>
      </div>
      <div class="chart-cap">Impressions per day</div>
      <div class="bars" role="table" aria-label="Impressions per day">
        ${days.map(x => `<div class="bar-row" role="row" title="${x.d}: ${x.v.toLocaleString()} impressions"><span role="cell">${x.d}</span>
          <div class="track"><div class="fill" style="width:${x.v / max * 100}%"></div></div><span class="num" role="cell">${x.v.toLocaleString()}</span></div>`).join('')}
      </div>
      <div class="muted small">Baseline numbers are made up. Your own views, taps and scans in this browser are added live.</div>
    </div>`;
  }
  $('#insightsToggle').addEventListener('change', renderInsights);
  $('#insights').addEventListener('click', e => { const b = e.target.closest('[data-ins]'); if (b) { insightId = +b.dataset.ins; renderInsights(); } });

  $('#resetDemo').addEventListener('click', () => {
    if (!confirm('Reset points, vouchers and closet to the starting demo state?')) return;
    S = fresh(); save(); renderPoints(true); renderWallet(); toast('RESET', 'Back to 350 pts');
  });

  // ------------------------------------------------------------------
  // Boot
  // ------------------------------------------------------------------
  hydrate();
  renderPoints();
  renderPromos();
  renderHacks();
  renderFilters();
  renderStrip();
  renderFeed();
})();
