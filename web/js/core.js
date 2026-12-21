/* Explora core: icons, data model, search & filters, browser storage.
   Classic script (no modules) so the site also works when opened from disk. */
(function () {
  'use strict';
  const X = (window.X = {});

  // ------------------------------------------------------------------
  // Small helpers
  // ------------------------------------------------------------------
  X.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  X.$ = (s, r = document) => r.querySelector(s);
  X.$$ = (s, r = document) => [...r.querySelectorAll(s)];
  X.uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  X.fmtDate = iso => new Date(iso).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' });
  X.fmtRM = n => 'RM' + (Math.round(n * 100) / 100).toFixed(2);

  // ------------------------------------------------------------------
  // Icons (24px line icons)
  // ------------------------------------------------------------------
  const P = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    pin: '<path d="M12 21s-7-6.1-7-11.5a7 7 0 0 1 14 0C19 14.9 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    tag: '<path d="M3 12V4h8l9 9-8 8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
    ticket: '<path d="M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z"/><path d="M14 7v2M14 11v2M14 15v2"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    walk: '<circle cx="13" cy="4.5" r="1.6"/><path d="M9 21l2.2-6.5L14 17v4M8 11.5l2.5-3 3.5 1 2 3.5M10.5 8.5 9.5 13"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
    map: '<path d="m9 4-6 2v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
    right: '<path d="m9 6 6 6-6 6"/>',
    left: '<path d="m15 6-6 6 6 6"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
    bag: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
    call: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z"/>',
    wifi: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><path d="M12 19.5h.01"/>',
    plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
    snow: '<path d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17M9 4l3 2 3-2M9 20l3-2 3 2"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
    check: '<path d="m5 12 5 5 9-10"/>',
    halal: '<path d="M12 2.5l2.3 1.9 3-.3.8 2.9 2.6 1.5-1.1 2.8 1.1 2.8-2.6 1.5-.8 2.9-3-.3L12 21.5l-2.3-1.9-3 .3-.8-2.9-2.6-1.5 1.1-2.8-1.1-2.8 2.6-1.5.8-2.9 3 .3z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    shuffle: '<path d="M3 7h3c5 0 7 10 12 10h3M3 17h3c2 0 3.5-1.6 4.6-3.5M14 7.5C15 7 16.3 7 18 7h3M18 4l3 3-3 3M18 14l3 3-3 3"/>',
    passport: '<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M9 16h6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    locate: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8S10.5 3.5 8 4.5 9.5 8 12 8zM12 8s1.5-4.5 4-3.5S14.5 8 12 8z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
    route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h8"/>',
    coffee: '<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 11h1.5a2 2 0 0 1 0 4H17M8 3v3M12 3v3"/>',
    food: '<path d="M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 3c-2 2-3 4.5-3 7.5h3V21"/>',
    dessert: '<path d="M7.5 10.5a4.5 4.5 0 1 1 9 0z"/><path d="m7.5 10.5 4.5 10.5 4.5-10.5"/>',
    sparkle: '<path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z"/><path d="M19 17v4M17 19h4"/>',
    tree: '<path d="M12 3 6.5 11h3L5 17.5h14L14.5 11h3z"/><path d="M12 17.5V21"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    wallet: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M16 14.5h2"/>',
    calendar: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    cloud: '<path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19.5 10 4 4 0 0 1 18 18z"/><path d="m9.5 13.5 2.5-2.5 2.5 2.5M12 11v6"/>',
    moonLate: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    bus: '<rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 21v-3M16 21v-3M7.5 14.5h.01M16.5 14.5h.01"/>',
    home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
    stamp: '<path d="M9 4h6v4l-1 3h4a2 2 0 0 1 2 2v3H4v-3a2 2 0 0 1 2-2h4L9 8z"/><path d="M5 20h14"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
    scan: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><path d="M7 12h10"/>',
    send: '<path d="M4 12 20 4l-5 16-3-7z"/><path d="m12 13 8-9"/>',
    wheel: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    block: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
    more: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M10 17h4"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7"/>',
    userPlus: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  };
  X.iconPaths = P;
  X.icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[name] || ''}</svg>`;

  X.logo = () => `<svg viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" stroke-width="2.6"/>
      <path d="M20 6.5v3M20 30.5v3M6.5 20h3M30.5 20h3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M26.5 13.5 22.3 22.3 13.5 26.5 17.7 17.7z" fill="var(--primary)"/>
      <circle cx="20" cy="20" r="2.2" fill="currentColor"/>
    </svg>`;

  // ------------------------------------------------------------------
  // Categories & tags
  // ------------------------------------------------------------------
  X.CATS = [
    { k: 'all', label: 'All', icon: 'compass' },
    { k: 'Food', label: 'Food', icon: 'food' },
    { k: 'Cafe', label: 'Cafés', icon: 'coffee' },
    { k: 'Dessert', label: 'Desserts', icon: 'dessert' },
    { k: 'Fun', label: 'Fun', icon: 'sparkle' },
    { k: 'Outdoors', label: 'Outdoors', icon: 'tree' },
    { k: 'Shops', label: 'Shops', icon: 'bag' },
  ];
  X.GROUPS = {
    eat: { label: 'Eat & Drink', cats: ['Food', 'Cafe', 'Dessert'] },
    things: { label: 'Things to Do', cats: ['Fun', 'Outdoors', 'Shops'] },
  };
  X.CAT_LABEL = { Food: 'Food', Cafe: 'Café', Dessert: 'Dessert', Fun: 'Fun', Outdoors: 'Outdoors & active', Shops: 'Shop' };
  X.CAT_COLOR = { Food: '#F97316', Cafe: '#2D6A4F', Dessert: '#D6517D', Fun: '#7C5CC4', Outdoors: '#2B8A9E', Shops: '#B87533' };
  X.TAGS = [
    { k: 'halal', label: 'Halal', icon: 'halal', words: 'halal' },
    { k: 'wifi', label: 'Wi-Fi', icon: 'wifi', words: 'wifi' },
    { k: 'aircon', label: 'Air-con', icon: 'snow', words: 'aircon' },
    { k: 'late', label: 'Late-night', icon: 'moonLate', words: 'latenight' },
    { k: 'groups', label: 'Group-friendly', icon: 'users', words: 'groups' },
    { k: 'power', label: 'Power outlets', icon: 'plug', words: 'power study' },
  ];
  X.TAG = Object.fromEntries(X.TAGS.map(t => [t.k, t]));

  // CSV category -> site category
  const CAT_MAP = { Food: 'Food', Cafe: 'Cafe', Dessert: 'Dessert', Entertainment: 'Fun', Nightlife: 'Fun', Sports: 'Outdoors' };

  function areaOf(p) {
    if (p.area === 'Sunway Square') return 'Sunway Square Mall';
    if (p.area === 'Sunway Geo Avenue') return 'Sunway Geo Avenue';
    const { lat, lng } = p;
    if (lat > 3.0805 && lng < 101.5865) return 'SS16 · Empire';
    if (lng < 101.5925 && lat > 3.0715) return 'SS15';
    if (lat > 3.0765 && lng >= 101.5925 && lng < 101.598) return 'SS12';
    if (lat < 3.0625) return 'USJ · Subang';
    if (lng >= 101.6085 && lat > 3.0735) return 'PJS 7 & 8';
    if (lat >= 3.0700 && lat <= 3.0745 && lng >= 101.6035 && lng <= 101.612) return 'Bandar Sunway'; // around Pyramid, not inside it
    if (lng < 101.599) return 'SS13';
    return 'Bandar Sunway';
  }
  X.AREAS = ['Bandar Sunway', 'Sunway Square Mall', 'Sunway Geo Avenue', 'Sunway Pyramid', 'Monash University Malaysia', 'SS15', 'SS12', 'SS13', 'SS16 · Empire', 'PJS 7 & 8', 'USJ · Subang'];

  // ------------------------------------------------------------------
  // Live hubs (web/data/hubs.js, built from OpenStreetMap). Explora is live at
  // Sunway Pyramid, Sunway Square, Sunway Geo Avenue and Monash; every other
  // place is shown greyed out as "coming soon".
  // ------------------------------------------------------------------
  const HUB_DATA = window.EXPLORA_HUBS || { hubs: [], brt: [], bounds: null };
  const HUB_AREA = { pyramid: 'Sunway Pyramid', square: 'Sunway Square Mall', geo: 'Sunway Geo Avenue', monash: 'Monash University Malaysia' };
  X.HUBS = HUB_DATA.hubs.map(h => ({ ...h, area: HUB_AREA[h.id] || h.name }));
  X.HUB = Object.fromEntries(X.HUBS.map(h => [h.id, h]));
  X.LIVE_AREAS = X.HUBS.map(h => h.area);
  X.HUB_BOUNDS = HUB_DATA.bounds;
  X.HUB_BRT = HUB_DATA.brt || [];
  const MPD = 111320; // metres per degree of latitude
  function metresToPoly(lat, lng, poly) {
    const kx = MPD * Math.cos(lat * Math.PI / 180);
    let inside = false, best = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ay, ax] = poly[i], [by, bx] = poly[j];
      if ((ay > lat) !== (by > lat) && lng < (bx - ax) * (lat - ay) / (by - ay) + ax) inside = !inside;
      const px = (lng - ax) * kx, py = (lat - ay) * MPD, dx = (bx - ax) * kx, dy = (by - ay) * MPD;
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(px - t * dx, py - t * dy));
    }
    return inside ? 0 : best;
  }
  X.hubAt = (lat, lng) => {
    if (lat == null) return null;
    const h = X.HUBS.find(h => h.polys.some(poly => metresToPoly(lat, lng, poly) <= h.buffer));
    return h ? h.id : null;
  };
  const MONASH_LL = { lat: 3.0644, lng: 101.6006 };
  X.kmBetween = (a, b) => {
    const kx = MPD * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
    return Math.hypot((a.lat - b.lat) * MPD, (a.lng - b.lng) * kx) / 1000;
  };

  // ------------------------------------------------------------------
  // Search normalisation: synonyms + light stemming, used on both sides
  // ------------------------------------------------------------------
  const SYN = [
    [/\bwi\s*fi\b|\bwireless\b|\binternet\b/g, ' wifi '],
    [/\bair\s*con(?:ditioning|ditioned|ditioner)?\b|\baircond\b|\bac\b|\ba\s+c\b/g, ' aircon '],
    [/\blate\s*night\b|\b24\s*7\b|\b24 hours?\b|\bsupper\b|\bopen late\b/g, ' latenight '],
    [/\bpower\s*(?:outlets?|points?|sockets?|plugs?)\b|\bplugs?\b|\bsockets?\b|\boutlets?\b|\bcharging\b/g, ' power '],
    [/\bgroups?\s*friendly\b|\bgroups?\b|\bfriends\b/g, ' groups '],
    [/\bboba\b|\bpearl milk tea\b/g, ' bubble tea '],
    [/\bcafes?\b|\bcoffee shops?\b/g, ' cafe '],
    [/\bdesserts?\b|\bsweets?\b/g, ' dessert '],
    [/\bmovies?\b|\bfilms?\b/g, ' cinema '],
    [/\bmamak\b/g, ' mamak indian '],
  ];
  X.norm = function (s) {
    s = ' ' + String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '') + ' ';
    s = s.replace(/[’']/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9\u3400-\u9fff]+/g, ' ');
    for (const [re, rep] of SYN) s = s.replace(re, rep);
    // light stemming: drop a trailing plural "s" (noodles -> noodle)
    return ' ' + s.split(/\s+/).filter(Boolean).map(w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)).join(' ') + ' ';
  };

  // ------------------------------------------------------------------
  // Data model
  // ------------------------------------------------------------------
  const CUR = window.EXPLORA_CURATION || {};
  const PH = window.EXPLORA_PHOTOS;
  const photoUrl = key => PH.dir + key + '.jpg';

  function lateFromHours(h) {
    if (!h) return false;
    if (/24\/7/.test(h)) return true;
    // any closing time between 00:00 and 05:59, e.g. "12:00-04:00"
    return /-\s*0[0-5]:\d\d/.test(h);
  }

  X.places = window.EXPLORA_PLACES.map(raw => {
    const c = CUR[raw.id] || {};
    const cat = c.cat || CAT_MAP[raw.cat] || 'Food';
    const hay = (raw.name + ' ' + raw.cuisine).toLowerCase();
    let photo = c.photo;
    if (!photo) for (const [re, key] of PH.rules) if (re.test(hay)) { photo = key; break; }
    const catPhotos = PH.byCategory[cat] || PH.byCategory.Food;
    if (!photo) photo = catPhotos[0];
    const gallery = [photo, ...catPhotos.filter(k => k !== photo)].slice(0, 3);
    while (gallery.length < 3) gallery.push(PH.byCategory.Fun[gallery.length % 2]);

    const tags = new Set(c.tags || []);
    const lateOSM = lateFromHours(raw.hours);
    if (lateOSM) tags.add('late');
    // hub: mall shops are listed by mall; other places by their own position
    const hub = raw.area === 'Sunway Square' ? 'square' : raw.area === 'Sunway Geo Avenue' ? 'geo' : X.hubAt(raw.lat, raw.lng);
    let { lat, lng } = raw, km = raw.km ?? 0;
    if (raw.approx && hub && X.HUB[hub]) { lat = X.HUB[hub].lat; lng = X.HUB[hub].lng; km = Math.round(X.kmBetween(MONASH_LL, { lat, lng }) * 100) / 100; }
    const p = {
      id: raw.id,
      name: raw.name,
      cat,
      csvCat: raw.cat,
      area: hub ? HUB_AREA[hub] : areaOf(raw),
      hub,
      soon: X.HUBS.length ? !hub : false,
      unit: raw.unit,
      address: raw.addr,
      mapsUrl: lat ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=walking` : raw.maps,
      searchUrl: raw.maps,
      lat, lng, approx: raw.approx,
      km,
      walk: Math.max(1, Math.round(km * 1000 / 80)),
      chain: raw.chain,
      cuisine: raw.cuisine,
      hours: raw.hours,
      website: raw.web,
      phone: raw.phone,
      source: raw.src,
      curated: !!CUR[raw.id],
      featured: !!c.featured,
      price: c.price || null,
      rating: c.rating ?? null,
      tags: [...tags],
      tagsDemo: new Set(c.tags || []),
      lateOSM,
      desc: c.desc || '',
      reasons: c.reasons || [],
      photo: photoUrl(photo),
      gallery: gallery.map(photoUrl),
    };
    p.priceAvg = p.price ? (p.price[0] + p.price[1]) / 2 : null;
    return p;
  });
  X.byId = Object.fromEntries(X.places.map(p => [p.id, p]));

  // ------------------------------------------------------------------
  // Deals. With a backend they come from the database (X.setDeals). Without
  // one, web/data/offers.js is shown as read-only previews.
  // ------------------------------------------------------------------
  const backendConfigured = !!(window.EXPLORA_CONFIG && window.EXPLORA_CONFIG.supabaseUrl && window.EXPLORA_CONFIG.supabaseAnonKey);
  X.catalogLoaded = !backendConfigured;
  const badgeFromTitle = t => { const m = String(t).match(/^(\d+% off|RM\s?\d+(?:\.\d+)? off|free [a-z]+(?: [a-z]+)?)/i); return m ? m[1].replace(/^free/i, 'Free') : 'Student deal'; };
  X.dealBadgeText = d => {
    if (d.price > 0) return d.original > d.price ? `Save ${Math.round(100 - (d.price / d.original) * 100)}%` : `${X.fmtRM(d.price)} voucher`;
    if (d.cashbackPct > 0) return d.cashbackCap != null && d.cashbackCap <= 2 ? `RM${d.cashbackCap} cashback` : `${+d.cashbackPct}% cashback`;
    return badgeFromTitle(d.title);
  };
  function photoForMerchant(m, place) {
    if (place) return place.photo;
    if (m.logo_url) return m.logo_url;
    return photoUrl((PH.byCategory[m.category] || PH.byCategory.Food)[0]);
  }
  function normDeal(d, m) {
    const place = m.place_id ? X.byId[m.place_id] || null : null;
    const o = {
      id: d.id,
      merchantId: m.id, merchantName: m.name, ownerId: m.owner_id, logo: m.logo_url || null,
      place, placeId: place ? place.id : null,
      zone: m.zone || (place ? place.area : ''), cat: m.category,
      walk: place ? place.walk : m.walk_time_mins,
      title: d.title, description: d.description || '', terms: d.terms || '', eligibility: d.eligibility || '',
      price: Number(d.deal_price_rm || 0),
      original: d.original_price_rm != null ? Number(d.original_price_rm) : null,
      cashbackPct: Number(d.cashback_pct || 0),
      cashbackCap: d.cashback_cap_rm != null ? Number(d.cashback_cap_rm) : null,
      coins: d.coins_reward || 0,
      stock: d.stock_limit,
      expiry: d.expires_at || null,
      demo: !!d.is_demo,
      photo: photoForMerchant(m, place),
    };
    o.kind = o.price > 0 ? 'paid' : o.cashbackPct > 0 ? 'cashback' : 'free';
    o.badge = X.dealBadgeText(o);
    return o;
  }
  function indexOffers() {
    X.offerById = Object.fromEntries(X.offers.map(o => [o.id, o]));
    X.places.forEach(p => { p.offers = X.offers.filter(o => o.placeId === p.id); });
    X.places.forEach(p => {
      const catWords = { Food: 'food eat restaurant', Cafe: 'cafe drink coffee', Dessert: 'dessert sweet', Fun: 'fun entertainment activity thing to do', Outdoors: 'outdoor active sport', Shops: 'shop shopping' }[p.cat];
      const tagWords = p.tags.map(t => X.TAG[t].words).join(' ');
      p.hay = X.norm([p.name, p.cuisine, p.area, p.unit ? 'mall' : '', p.address, catWords, tagWords, p.desc, p.offers.length ? 'deal offer discount student voucher' : ''].join(' '));
    });
  }
  X.setDeals = (deals, merchants) => {
    const mById = Object.fromEntries(merchants.map(m => [m.id, m]));
    const now = Date.now();
    X.offers = deals
      .filter(d => mById[d.merchant_id] && (!d.expires_at || Date.parse(d.expires_at) > now))
      .map(d => normDeal(d, mById[d.merchant_id]))
      .filter(o => !(o.place && o.place.soon))
      .sort((a, b) => (a.demo - b.demo) || String(a.merchantName).localeCompare(b.merchantName));
    X.catalogLoaded = true;
    indexOffers();
  };
  // static previews from web/data/offers.js (only when there is no backend)
  X.offers = backendConfigured ? [] : (window.EXPLORA_OFFERS || []).filter(o => X.byId[o.placeId] && !X.byId[o.placeId].soon).map(o => {
    const p = X.byId[o.placeId];
    const cb = o.type === 'cashback';
    const d = normDeal({
      id: o.id, title: o.title.replace(/\bdemo /i, ''), terms: o.terms, eligibility: o.eligibility,
      deal_price_rm: 0, cashback_pct: cb ? (o.cashbackFlat != null ? 10 : o.cashbackRate * 100) : 0,
      cashback_cap_rm: cb && o.cashbackFlat != null ? o.cashbackFlat : null, coins_reward: 10,
      expires_at: o.expiry ? o.expiry + 'T23:59:59+08:00' : null, is_demo: true,
    }, { id: 'static-' + p.id, name: p.name, place_id: p.id, zone: p.area, category: p.cat });
    d.badge = o.badge;
    return d;
  });
  indexOffers();

  X.setGuides = rows => {
    X.guides = rows.filter(r => r.is_published !== false).map(r => ({ id: r.id, title: r.title, summary: r.summary, accent: r.accent, icon: r.icon, photo: r.photo, sections: r.sections || [] }));
    X.guideById = Object.fromEntries(X.guides.map(g => [g.id, g]));
  };

  X.guides = window.EXPLORA_GUIDES || [];
  X.guideById = Object.fromEntries(X.guides.map(g => [g.id, g]));

  // Derived, student-friendly reasons for recommendation cards
  X.reasonFor = p => {
    if (p.reasons.length) return p.reasons[0];
    if (p.priceAvg && p.priceAvg < 15) return 'Budget-friendly';
    if (p.tags.includes('power')) return 'Study spot with power outlets';
    if (p.tags.includes('groups')) return 'Good for groups';
    if (p.walk <= 8) return 'Close to campus';
    return '';
  };

  X.priceText = p => (p.price ? `RM${p.price[0]}–${p.price[1]}` : 'Price not listed');
  X.walkText = p => `${p.walk} min walk`;
  X.distText = p => (p.km < 1 ? `${Math.round(p.km * 1000)} m` : `${p.km.toFixed(1)} km`);

  // ------------------------------------------------------------------
  // Filters (shared by Explore list, Home and Map)
  // ------------------------------------------------------------------
  X.defaultFilters = () => ({ q: '', cat: 'all', price: 'any', walk: 'any', rating: 'any', deals: false, saved: false, tags: [], sort: 'rec' });
  X.F = X.defaultFilters();

  X.PRICE_OPTS = [{ k: 'any', label: 'Any price' }, { k: 'u15', label: 'Under RM15' }, { k: '15-30', label: 'RM15–30' }, { k: 'o30', label: 'RM30+' }];
  X.WALK_OPTS = [{ k: 'any', label: 'Any distance' }, { k: '10', label: '≤ 10 min' }, { k: '20', label: '≤ 20 min' }, { k: '30', label: '≤ 30 min' }];
  X.RATING_OPTS = [{ k: 'any', label: 'Any rating' }, { k: '4', label: '4.0+' }, { k: '4.5', label: '4.5+' }];
  X.SORT_OPTS = [{ k: 'rec', label: 'Recommended' }, { k: 'near', label: 'Nearest' }, { k: 'rating', label: 'Highest rated' }, { k: 'price', label: 'Lowest price' }];

  X.catsFor = cat => (cat === 'all' ? null : X.GROUPS[cat] ? X.GROUPS[cat].cats : [cat]);

  X.matches = (p, F = X.F, opts = {}) => {
    const cats = X.catsFor(F.cat);
    if (cats && !cats.includes(p.cat)) return false;
    if (F.price !== 'any') {
      if (!p.priceAvg) return false;
      if (F.price === 'u15' && !(p.priceAvg < 15)) return false;
      if (F.price === '15-30' && !(p.priceAvg >= 15 && p.priceAvg <= 30)) return false;
      if (F.price === 'o30' && !(p.priceAvg > 30)) return false;
    }
    if (F.walk !== 'any' && p.walk > +F.walk) return false;
    if (F.rating !== 'any' && !(p.rating >= +F.rating)) return false;
    if (F.deals && !p.offers.length) return false;
    if (F.saved && !opts.ignoreSaved && !X.store.isSaved(p.id)) return false;
    for (const t of F.tags) if (!p.tags.includes(t)) return false;
    if (F.q.trim()) {
      const toks = X.norm(F.q).trim().split(' ').filter(Boolean);
      if (!toks.every(t => p.hay.includes(' ' + t))) return false;
    }
    return true;
  };
  const SCORE = {
    rec: p => (p.curated ? 100 : 0) + (p.featured ? 20 : 0) + (p.offers.length ? 15 : 0) + (p.rating || 0) * 4 - p.walk / 3 - (p.chain ? 3 : 0),
    near: p => -p.km,
    rating: p => (p.rating ?? -1) * 100 - p.km,
    price: p => (p.priceAvg != null ? 1000 - p.priceAvg : -1) * 10 - p.km,
  };
  // places where Explora is live come before "coming soon" ones
  X.results = (F = X.F) => X.places.filter(p => X.matches(p, F)).sort((a, b) => (a.soon - b.soon) || SCORE[F.sort](b) - SCORE[F.sort](a));
  X.activeFilterCount = (F = X.F) => (F.cat !== 'all') + (F.price !== 'any') + (F.walk !== 'any') + (F.rating !== 'any') + F.deals + F.saved + F.tags.length;

  // ------------------------------------------------------------------
  // Browser storage: theme, guest saves, and an action to resume after sign-in.
  // Accounts, vouchers, coins and payments live in the database (backend.js).
  // ------------------------------------------------------------------
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full / private mode */ } },
  };
  const K = { guestSaved: 'explora.saved.guest', theme: 'explora.theme', pending: 'explora.pending' };

  const listeners = new Set();
  const emit = (what, data) => listeners.forEach(fn => fn(what, data));
  const B = () => X.backend;
  const signedIn = () => !!(B() && B().signedIn());

  X.store = {
    on(fn) { listeners.add(fn); },
    theme: () => LS.get(K.theme, null),
    setTheme: t => LS.set(K.theme, t),
    user: () => (B() ? B().user() : null),

    // saved places: guests keep a list in this browser; signed-in users save to their account
    savedIds() { return signedIn() ? [...B().saved] : LS.get(K.guestSaved, []); },
    guestSavedIds: () => LS.get(K.guestSaved, []),
    isSaved(id) { return signedIn() ? B().saved.has(id) : LS.get(K.guestSaved, []).includes(id); },
    toggleSave(id) {
      if (signedIn()) {
        const on = !B().saved.has(id);
        if (on) B().saved.add(id); else B().saved.delete(id);
        B().setSaved(id, on).catch(e => {
          if (on) B().saved.delete(id); else B().saved.add(id);
          emit('saved'); emit('error', e.message);
        });
        emit('saved');
        return on;
      }
      const list = LS.get(K.guestSaved, []);
      const i = list.indexOf(id);
      if (i >= 0) list.splice(i, 1); else list.unshift(id);
      LS.set(K.guestSaved, list);
      emit('saved');
      return i < 0;
    },
    async syncGuestSaves() {
      if (!signedIn()) return 0;
      const n = await B().addSavedMany(LS.get(K.guestSaved, []));
      LS.set(K.guestSaved, []);
      emit('saved');
      return n;
    },

    // pending action to resume after sign-in
    setPending(p) { try { sessionStorage.setItem(K.pending, JSON.stringify(p)); } catch { } },
    takePending() { try { const v = JSON.parse(sessionStorage.getItem(K.pending) || 'null'); sessionStorage.removeItem(K.pending); return v; } catch { return null; } },
    peekPending() { try { return JSON.parse(sessionStorage.getItem(K.pending) || 'null'); } catch { return null; } },
    // signed up as a vendor: open the vendor form after the first sign-in (survives the email-confirmation round trip)
    setVendorIntent(on) { LS.set('explora.vendorIntent', !!on); },
    vendorIntent() { return LS.get('explora.vendorIntent', false) === true; },
  };
})();
