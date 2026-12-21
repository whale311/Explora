/* Interactive map of Bandar Sunway, drawn from OpenStreetMap data
   (web/data/mapgeo.js, built by .idea/scripts/build_map_geo.mjs). No tiles or
   API key needed. The view is limited to the area where Explora is live:
   Sunway Pyramid, Sunway Square, Sunway Geo Avenue and Monash. Places outside
   those four hubs are drawn grey as "coming soon". */
(function () {
  'use strict';
  const X = window.X;

  const B = { lat: 3.088, lng: 101.577, k: 25000 }; // 1° ≈ 25 000 map units (1 unit ≈ 4.45 m)
  const proj = (lat, lng) => ({ x: (lng - B.lng) * B.k, y: (B.lat - lat) * B.k });
  const unproj = (x, y) => ({ lat: B.lat - y / B.k, lng: x / B.k + B.lng });
  const MONASH = { lat: 3.0644, lng: 101.6006, name: 'Monash University Malaysia' };
  const MON = proj(MONASH.lat, MONASH.lng);
  const BRT = X.HUB_BRT && X.HUB_BRT.length ? X.HUB_BRT : [
    { name: 'BRT Sunway Lagoon', lat: 3.0707, lng: 101.6107 },
    { name: 'BRT SunU–Monash', lat: 3.0654, lng: 101.6015 },
  ];
  // the live area, in map units (pan limits)
  const LB = X.HUB_BOUNDS || { s: 3.0605, n: 3.0760, w: 101.5965, e: 101.6125 };
  const ZONE = (() => { const a = proj(LB.n, LB.w), b = proj(LB.s, LB.e); return { x0: a.x, y0: a.y, x1: b.x, y1: b.y }; })();
  const inBounds = (lat, lng) => lat >= LB.s && lat <= LB.n && lng >= LB.w && lng <= LB.e;
  X.MAP = { MONASH, BRT, proj, unproj, inBounds };
  // personal pins
  const PIN_ICON = { star: 'star', home: 'home', food: 'food', study: 'book', meet: 'users', heart: 'heart', flag: 'flag' };
  const PIN_COLOR = { orange: '#F97316', green: '#16A34A', blue: '#2563EB', pink: '#DB2777', purple: '#7C3AED' };
  X.PIN_ICON = PIN_ICON; X.PIN_COLOR = PIN_COLOR;
  const HUB_COLOR = { pyramid: '#B87533', square: '#F97316', geo: '#2D6A4F', monash: '#0F4C5C' };

  // ---- detailed base map, loaded once on first use ----
  let geoPromise = null;
  function loadGeo() {
    if (window.EXPLORA_MAPGEO) return Promise.resolve(window.EXPLORA_MAPGEO);
    if (!geoPromise) geoPromise = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'data/mapgeo.js';
      s.onload = () => (window.EXPLORA_MAPGEO ? res(window.EXPLORA_MAPGEO) : rej(new Error('Map data missing')));
      s.onerror = () => { geoPromise = null; rej(new Error('Could not load the map')); };
      document.head.appendChild(s);
    });
    return geoPromise;
  }
  function baseLayer(G) {
    const f = G.fill, r = G.roads, d = G.draw;
    const road = (cls, w) => (r[cls] ? `<path class="rd-edge rd-${cls}" d="${r[cls]}" stroke-width="${w + 1.4}"/>` : '');
    const roadTop = (cls, w) => (r[cls] ? `<path class="rd rd-${cls}" d="${r[cls]}" stroke-width="${w}"/>` : '');
    const W = { foot: 0.8, service: 1.7, minor: 3.2, major: 5, motorway: 6.5 };
    const big = `M${d.x0 - 400} ${d.y0 - 400}H${d.x1 + 400}V${d.y1 + 400}H${d.x0 - 400}Z`;
    const zone = `M${ZONE.x0} ${ZONE.y0}H${ZONE.x1}V${ZONE.y1}H${ZONE.x0}Z`;
    return `
      <rect class="land" x="${d.x0 - 400}" y="${d.y0 - 400}" width="${d.x1 - d.x0 + 800}" height="${d.y1 - d.y0 + 800}"/>
      <path class="lu-res" d="${f.landRes}"/><path class="lu-com" d="${f.landCom}"/>
      <path class="lu-campus" d="${f.campus}"/><path class="lu-park" d="${f.park}"/>
      <path class="lu-green" d="${f.green}"/><path class="lu-parking" d="${f.parking}"/>
      <path class="water" d="${f.water}"/>
      <g class="roads">
        ${road('service', W.service)}${road('minor', W.minor)}${road('major', W.major)}${road('motorway', W.motorway)}
        ${roadTop('service', W.service)}${roadTop('minor', W.minor)}${roadTop('major', W.major)}${roadTop('motorway', W.motorway)}
        <path class="rd-foot" d="${r.foot}" stroke-width="${W.foot}"/>
        <path class="brt" d="${r.brt}" stroke-width="2.2"/>
      </g>
      <path class="bld" d="${f.building}"/><path class="bld bld-tall" d="${f.buildingTall}"/>
      <g class="hubs">${G.hubs.map(h => `<path class="hub hub-${h.id}" d="${h.d}" style="--hub:${HUB_COLOR[h.id]}"/>`).join('')}</g>
      <path class="zone-mask" d="${big} ${zone}" fill-rule="evenodd"/>
      <path class="zone-edge" d="${zone}"/>`;
  }

  X.createMap = function (wrap, opts) {
    wrap.innerHTML = `
      <svg class="map-svg" role="application" aria-label="Map of Bandar Sunway. Drag to move, use the buttons to zoom." tabindex="0">
        <g class="static"><rect class="land" x="-1000" y="-1000" width="4000" height="4000"/></g><g class="labels"></g><g class="pins"></g>
      </svg>
      <span class="map-note" id="mapNote">Loading map…</span>
      <div class="map-ctrls">
        <button class="icon-btn" data-z="in" aria-label="Zoom in">${X.icon('plus')}</button>
        <button class="icon-btn" data-z="out" aria-label="Zoom out">${X.icon('minus')}</button>
        <button class="icon-btn" data-z="home" aria-label="Show all of Explora's area">${X.icon('locate')}</button>
      </div>
      <div class="map-legend" aria-hidden="true">
        ${['Food', 'Cafe', 'Dessert', 'Fun', 'Outdoors', 'Shops'].map(c => `<span><i style="background:${X.CAT_COLOR[c]}"></i>${X.CAT_LABEL[c].replace(' & active', '')}</span>`).join('')}
        <span><i class="lg-soon"></i>Coming soon</span>
        <span><i style="background:var(--saved);box-shadow:0 0 0 2px var(--surface-solid),0 0 0 4px var(--saved)"></i>Saved</span>
        <span><i style="background:#7C3AED;border-radius:50% 50% 50% 0;transform:rotate(-45deg)"></i>My pins</span>
      </div>
      <a class="map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>`;
    const svg = wrap.querySelector('svg');
    const staticG = svg.querySelector('.static');
    const pinsG = svg.querySelector('.pins');
    const labelsG = svg.querySelector('.labels');
    let G = null; // map geometry once loaded
    let vb = { x: 0, y: 0, w: 400, h: 400 };
    let selected = opts.selected || null;
    let addMode = null; // callback({ lat, lng }) while the user is placing a pin
    let dead = false;

    loadGeo().then(geo => {
      if (dead) return;
      G = geo;
      staticG.innerHTML = baseLayer(G);
      const n = wrap.querySelector('#mapNote');
      if (n) n.textContent = 'Live: Pyramid · Square · Geo · Monash';
      renderPins();
    }, e => { const n = wrap.querySelector('#mapNote'); if (n) n.textContent = e.message; });

    const ZW = ZONE.x1 - ZONE.x0, ZH = ZONE.y1 - ZONE.y0;
    const MIN_W = 55, MAX_W = Math.max(ZW, ZH) * 1.1;
    function size() { const r = svg.getBoundingClientRect(); return { w: r.width || 600, h: r.height || 460 }; }
    // keep the view on the live area (a little slack at the edges)
    function clamp() {
      const m = 30;
      const fit = (pos, len, lo, hi) => (len >= hi - lo + 2 * m ? (lo + hi) / 2 - len / 2 : Math.min(hi + m - len, Math.max(lo - m, pos)));
      vb.x = fit(vb.x, vb.w, ZONE.x0, ZONE.x1);
      vb.y = fit(vb.y, vb.h, ZONE.y0, ZONE.y1);
    }
    function apply() {
      const s = size();
      vb.h = vb.w * (s.h / s.w);
      clamp();
      svg.setAttribute('viewBox', `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);
      svg.dataset.zoom = vb.w > 260 ? 'far' : vb.w > 120 ? 'mid' : 'near';
    }
    function center(x, y, w) { const s = size(); vb.w = Math.min(MAX_W, Math.max(MIN_W, w)); vb.h = vb.w * (s.h / s.w); vb.x = x - vb.w / 2; vb.y = y - vb.h / 2; apply(); renderPins(); }
    // start on the four hubs (Pyramid in the north, Monash/Square/Geo in the south)
    const HOME = (() => { const a = proj(3.0758, 101.5978), b = proj(3.0612, 101.6112); return { x0: a.x, y0: a.y, x1: b.x, y1: b.y }; })();
    function home() {
      const s = size(), aspect = s.h / s.w;
      const w = Math.max(HOME.x1 - HOME.x0, (HOME.y1 - HOME.y0) / aspect);
      center((HOME.x0 + HOME.x1) / 2, (HOME.y0 + HOME.y1) / 2, Math.min(MAX_W, w));
    }
    function zoom(f, cx, cy) {
      const nw = Math.min(MAX_W, Math.max(MIN_W, vb.w * f)), r = nw / vb.w;
      if (cx == null) { cx = vb.x + vb.w / 2; cy = vb.y + vb.h / 2; }
      vb.x = cx - (cx - vb.x) * r; vb.y = cy - (cy - vb.y) * r; vb.w = nw;
      apply(); renderPins();
    }

    const txt = (x, y, t, px, k, cls = 'lbl', rot = 0) =>
      `<text class="${cls}" x="${x}" y="${y}" font-size="${(px * k).toFixed(2)}"${rot ? ` transform="rotate(${rot} ${x} ${y})"` : ''}>${X.esc(t)}</text>`;
    function renderLabels(k) {
      if (!G) { labelsG.innerHTML = ''; return; }
      const z = svg.dataset.zoom;
      let out = '';
      for (const l of G.labels) {
        if (l.k === 'road-minor' && z === 'far') continue;
        if (l.k === 'poi-soft' && z === 'far') continue;
        const px = l.k === 'district' ? 15 : l.k === 'road' ? 10.5 : l.k === 'road-minor' ? 9.5 : l.k === 'poi' ? 11 : 10;
        out += txt(l.x, l.y + (l.k.startsWith('road') ? 3.5 * k : 0), l.t, px, k, 'lbl lbl-' + l.k, l.a);
      }
      // live hubs: a coloured name tag just outside the hub's outline (north, or south for the small malls)
      for (const h of G.hubs) {
        const hub = X.HUB[h.id] || {};
        const full = hub.name || h.id;
        // short names ("Pyramid") when the full one would take too much of a narrow map
        const name = (full.length * 6.9 + 22) > size().w * 0.3 ? (hub.short || full) : full;
        const fs = 12 * k, w = (name.length * 6.9 + 22) * k, ht = 20 * k;
        const y = h.id === 'monash' ? MON.y + 30 * k // inside the campus, under the Monash marker
          : h.id === 'square' || h.id === 'geo' ? h.bottom + 52 * k + ht / 2
          : (h.top ?? h.y) - 6 * k - ht / 2;
        out += `<g class="hub-tag" style="--hub:${HUB_COLOR[h.id]}"><rect x="${h.x - w / 2}" y="${y - ht / 2}" width="${w}" height="${ht}" rx="${ht / 2}" stroke-width="${1.5 * k}"/>
          <text x="${h.x}" y="${y + fs * 0.36}" font-size="${fs.toFixed(2)}">${X.esc(name)}</text></g>`;
      }
      labelsG.innerHTML = out;
    }

    function renderPins() {
      const k = vb.w / size().w; // map units per screen pixel
      renderLabels(k);
      const places = opts.getPlaces();
      const clusters = {};
      let out = '';
      const saved = new Set(X.store.savedIds());
      const near = svg.dataset.zoom === 'near';
      // draw "coming soon" first, then live places, saved ones last so they sit on top
      const singles = [];
      places.forEach(p => {
        if (!p.lat) return;
        if (p.approx && !p.soon) { (clusters[p.area] = clusters[p.area] || []).push(p); return; }
        singles.push(p);
      });
      singles.sort((a, b) => (b.soon - a.soon) || (saved.has(a.id) - saved.has(b.id)));
      singles.forEach(p => {
        const { x, y } = proj(p.lat, p.lng);
        const isSaved = saved.has(p.id), sel = selected === 'p' + p.id;
        const r = (p.soon ? 4.5 : isSaved ? 9 : 6.5) * k * (sel ? 1.35 : 1);
        const fill = p.soon ? 'var(--map-soon)' : isSaved ? 'var(--saved)' : X.CAT_COLOR[p.cat];
        out += `<g class="pin${p.soon ? ' soon' : ''}${sel ? ' sel' : ''}" data-key="p${p.id}" aria-label="${X.esc(p.name)}${p.soon ? ' (coming soon)' : ''}${isSaved ? ' (saved)' : ''}">
          <circle cx="${x}" cy="${y}" r="${14 * k}" fill="transparent"/>
          ${isSaved ? `<circle class="pin-ring" cx="${x}" cy="${y}" r="${r + 4 * k}" fill="none" stroke="var(--saved)" stroke-width="${2.5 * k}"/>` : ''}
          <circle class="pin-dot" cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke-width="${(p.soon ? 1.4 : 2) * k}"/>
          ${isSaved && !p.soon ? `<path transform="translate(${x - 6 * k},${y - 6 * k}) scale(${0.5 * k})" d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="#fff"/>` : ''}
          ${(near && !p.soon) || sel ? `<text class="pin-name" x="${x}" y="${y + r + 11 * k}" font-size="${(10.5 * k).toFixed(2)}" stroke-width="${3 * k}">${X.esc(p.name)}</text>` : ''}
        </g>`;
      });
      Object.entries(clusters).forEach(([area, list]) => {
        const base = proj(list[0].lat, list[0].lng);
        const x = base.x, y = base.y + 26 * k, r = 17 * k;
        const anySaved = list.some(p => saved.has(p.id)), sel = selected === 'm' + area;
        out += `<g class="pin ${sel ? 'sel' : ''}" data-key="m${X.esc(area)}" tabindex="0" role="button" aria-label="${X.esc(area)}: ${list.length} places${anySaved ? ', includes saved places' : ''}">
          ${anySaved ? `<circle class="pin-ring" cx="${x}" cy="${y}" r="${r + 5 * k}" fill="none" stroke="var(--saved)" stroke-width="${3 * k}"/>` : ''}
          <circle class="pin-dot" cx="${x}" cy="${y}" r="${r}" fill="${sel ? 'var(--heading)' : 'var(--surface-solid)'}" stroke="var(--heading)" stroke-width="${2.5 * k}"/>
          <text x="${x}" y="${y + 5 * k}" text-anchor="middle" font-size="${14 * k}" font-weight="800" fill="${sel ? 'var(--surface-solid)' : 'var(--heading)'}" style="font-family:var(--font)">${list.length}</text>
        </g>`;
      });
      BRT.forEach((b, i) => {
        const { x, y } = proj(b.lat, b.lng), s = 8 * k;
        out += `<g class="pin" data-key="b${i}" aria-label="${X.esc(b.name)}">
          <rect class="pin-dot" x="${x - s}" y="${y - s}" width="${s * 2}" height="${s * 2}" rx="${3 * k}" fill="#2563EB" stroke-width="${2 * k}"/>
          <text x="${x}" y="${y + 3.5 * k}" text-anchor="middle" font-size="${9 * k}" font-weight="800" fill="#fff" style="font-family:var(--font)">B</text></g>`;
      });
      const s = 15 * k;
      // personal pins (and a pin a friend shared): a teardrop with an icon, on top of everything but Monash
      const teardrop = (u, key, label, extraCls = '') => {
        const { x, y } = proj(u.lat, u.lng);
        const sel = selected === key, sc = (sel ? 1.25 : 1) * k;
        const col = PIN_COLOR[u.color] || PIN_COLOR.orange;
        return `<g class="pin upin ${extraCls} ${sel ? 'sel' : ''}" data-key="${X.esc(key)}" tabindex="0" role="button" aria-label="${X.esc(label)}">
          <circle cx="${x}" cy="${y - 16 * sc}" r="${18 * sc}" fill="transparent"/>
          <path class="pin-dot" transform="translate(${x},${y}) scale(${sc})" d="M0 0C-3-6-12-11-12-19a12 12 0 0 1 24 0C12-11 3-6 0 0z" fill="${col}" stroke-width="2"/>
          <g transform="translate(${x - 7.5 * sc},${y - 26.5 * sc}) scale(${0.62 * sc})" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${X.iconPaths[PIN_ICON[u.icon] || 'star']}</g>
          ${sel || k < 0.5 || extraCls ? `<text class="pin-name" x="${x}" y="${y + 13 * sc}" font-size="${(11.5 * k).toFixed(2)}" stroke-width="${3.5 * k}">${X.esc(u.label)}</text>` : ''}
        </g>`;
      };
      (opts.getPins ? opts.getPins() : []).forEach(u => { out += teardrop(u, 'u' + u.id, 'My pin: ' + u.label); });
      const shared = opts.getShared && opts.getShared();
      if (shared) out += teardrop(shared, 'shared', 'Shared pin: ' + shared.label, 'shared');
      out += `<g class="pin ${selected === 'monash' ? 'sel' : ''}" data-key="monash" tabindex="0" role="button" aria-label="Monash University Malaysia (reference point)">
        <rect class="pin-dot" x="${MON.x - s}" y="${MON.y - s}" width="${s * 2}" height="${s * 2}" rx="${6 * k}" fill="var(--primary)" stroke-width="${2.5 * k}"/>
        <path transform="translate(${MON.x - 9 * k},${MON.y - 9 * k}) scale(${0.75 * k})" d="M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5" fill="none" stroke="var(--on-primary)" stroke-width="2.2" stroke-linejoin="round"/></g>`;
      pinsG.innerHTML = out;
    }

    // ---- interaction: drag, pinch, wheel, click ----
    const pts = new Map();
    let drag = null, moved = false, pinch = null;
    svg.addEventListener('pointerdown', e => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) { drag = { x: e.clientX, y: e.clientY, vx: vb.x, vy: vb.y }; moved = false; }
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), w: vb.w };
        drag = null;
      }
    });
    svg.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const r = svg.getBoundingClientRect();
        const cx = vb.x + ((a.x + b.x) / 2 - r.left) / r.width * vb.w;
        const cy = vb.y + ((a.y + b.y) / 2 - r.top) / r.height * vb.h;
        zoom((pinch.w * pinch.d / d) / vb.w, cx, cy);
        moved = true;
        return;
      }
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      if (!moved) { try { svg.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } svg.classList.add('dragging'); }
      moved = true;
      const sc = vb.w / svg.getBoundingClientRect().width;
      vb.x = drag.vx - dx * sc; vb.y = drag.vy - dy * sc;
      apply();
    });
    const end = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) { drag = null; svg.classList.remove('dragging'); } };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    const toMap = (cx, cy) => { const r = svg.getBoundingClientRect(); return { x: vb.x + (cx - r.left) / r.width * vb.w, y: vb.y + (cy - r.top) / r.height * vb.h }; };
    svg.addEventListener('click', e => {
      if (moved) { moved = false; return; }
      if (addMode) { const m = toMap(e.clientX, e.clientY); const cb = addMode; setAddMode(null); cb(unproj(m.x, m.y)); return; }
      const g = e.target.closest('[data-key]');
      if (g) select(g.dataset.key, true);
    });
    function setAddMode(cb) { addMode = cb; svg.classList.toggle('adding', !!cb); wrap.classList.toggle('adding', !!cb); }
    svg.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-key]')) { e.preventDefault(); select(e.target.closest('[data-key]').dataset.key, true); }
      if (e.key === '+' || e.key === '=') zoom(1 / 1.3);
      if (e.key === '-') zoom(1.3);
      const step = vb.w * 0.1;
      if (e.key === 'ArrowLeft') { vb.x -= step; apply(); }
      if (e.key === 'ArrowRight') { vb.x += step; apply(); }
      if (e.key === 'ArrowUp') { vb.y -= step; apply(); }
      if (e.key === 'ArrowDown') { vb.y += step; apply(); }
    });
    svg.addEventListener('wheel', e => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, vb.x + (e.clientX - r.left) / r.width * vb.w, vb.y + (e.clientY - r.top) / r.height * vb.h);
    }, { passive: false });
    wrap.querySelector('.map-ctrls').addEventListener('click', e => {
      const b = e.target.closest('[data-z]'); if (!b) return;
      if (b.dataset.z === 'in') zoom(1 / 1.4);
      else if (b.dataset.z === 'out') zoom(1.4);
      else home();
    });

    function select(key, fromMap) {
      selected = key;
      renderPins();
      opts.onSelect && opts.onSelect(key, fromMap);
    }
    const ro = new ResizeObserver(() => { apply(); renderPins(); });
    ro.observe(svg);
    let homed = false;
    requestAnimationFrame(() => { if (!homed) home(); });
    const focus = (x, y, w = 140) => { homed = true; center(x, y, w); };

    return {
      render: renderPins,
      select,
      setAddMode,
      home() { homed = true; home(); },
      dropAtCentre() { if (!addMode) return; const cb = addMode; setAddMode(null); cb(unproj(vb.x + vb.w / 2, vb.y + vb.h / 2)); },
      focusPoint(lat, lng, key) { const pos = proj(lat, lng); if (key) selected = key; focus(pos.x, pos.y); },
      focusPlace(p) {
        const pos = proj(p.lat, p.lng);
        selected = p.approx && !p.soon ? 'm' + p.area : 'p' + p.id;
        focus(pos.x, pos.y + (p.approx && !p.soon ? 26 : 0));
      },
      clear() { selected = null; renderPins(); },
      destroy() { dead = true; ro.disconnect(); },
    };
  };
  X.loadMapGeo = loadGeo;
})();
