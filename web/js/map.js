/* Schematic, interactive map of Bandar Sunway. No tiles or API key needed.
   Positions come from the CSV (OpenStreetMap coordinates). Mall shops share
   their mall's point and are grouped into one cluster pin. */
(function () {
  'use strict';
  const X = window.X;

  const B = { lat: 3.088, lng: 101.577, k: 25000 }; // 1° ≈ 25 000 map units
  const proj = (lat, lng) => ({ x: (lng - B.lng) * B.k, y: (B.lat - lat) * B.k });
  const MONASH = { lat: 3.0644, lng: 101.6006, name: 'Monash University Malaysia' };
  const MON = proj(MONASH.lat, MONASH.lng);
  const BRT = [
    { name: 'BRT Setia Jaya', lat: 3.0830, lng: 101.6110 },
    { name: 'BRT Sunway Lagoon', lat: 3.0700, lng: 101.6055 },
    { name: 'BRT SunU–Monash', lat: 3.0665, lng: 101.6040 },
    { name: 'BRT South Quay–USJ 1', lat: 3.0590, lng: 101.6000 },
    { name: 'BRT USJ 7', lat: 3.0550, lng: 101.5920 },
  ];
  const CLUSTER_OFFSET = { 'Sunway Square Mall': { dx: -14, dy: -12 }, 'Sunway Geo Avenue': { dx: 14, dy: 12 } };
  const unproj = (x, y) => ({ lat: B.lat - y / B.k, lng: x / B.k + B.lng });
  X.MAP = { MONASH, BRT, proj, unproj };
  // personal pins
  const PIN_ICON = { star: 'star', home: 'home', food: 'food', study: 'book', meet: 'users', heart: 'heart', flag: 'flag' };
  const PIN_COLOR = { orange: '#F97316', green: '#16A34A', blue: '#2563EB', pink: '#DB2777', purple: '#7C3AED' };
  X.PIN_ICON = PIN_ICON; X.PIN_COLOR = PIN_COLOR;

  const lagP = proj(3.0696, 101.6067), pyrP = proj(3.0725, 101.6075);
  // [x, y, text, screen px]
  const LABELS = [
    [180, 62, 'FEDERAL HIGHWAY', 11], [268, 278, 'SS15', 22], [135, 150, 'SS16', 15], [455, 232, 'SS12', 16],
    [460, 480, 'SS13', 19], [880, 255, 'PJS 7 & 8', 17], [415, 765, 'USJ · SUBANG', 16], [725, 600, 'BANDAR SUNWAY', 13],
    [lagP.x, lagP.y + 62, 'SUNWAY LAGOON', 11], [pyrP.x, pyrP.y + 30, 'SUNWAY PYRAMID', 11],
  ];
  function staticLayer() {
    const lbl = (x, y, t, s = 20) => `<text class="lbl" x="${x}" y="${y}" font-size="${s}">${t}</text>`;
    const road = (d, w) => `<path class="road-edge" d="${d}" stroke-width="${w + 4}"/><path class="road" d="${d}" stroke-width="${w}"/>`;
    const brt = BRT.map((s, i) => { const p = proj(s.lat, s.lng); return `${i ? 'L' : 'M'}${p.x.toFixed(0)},${p.y.toFixed(0)}`; }).join(' ');
    const lag = proj(3.0696, 101.6067), pyr = proj(3.0725, 101.6075);
    return `
      <rect class="land" x="-1500" y="-1500" width="4000" height="4000"/>
      <g class="blocks">
        <rect class="block" x="150" y="190" width="235" height="165" rx="22"/>
        <rect class="block" x="60" y="105" width="150" height="80" rx="20"/>
        <rect class="block" x="395" y="170" width="120" height="110" rx="20"/>
        <rect class="block" x="360" y="385" width="200" height="200" rx="22"/>
        <rect class="block" x="765" y="160" width="230" height="200" rx="22"/>
        <rect class="block" x="250" y="685" width="330" height="150" rx="22"/>
        <rect class="block" x="610" y="480" width="230" height="140" rx="22"/>
      </g>
      ${road('M-1500,180 L400,75 L2500,-60', 22)}
      ${road('M378,-1500 L362,400 L320,2300', 13)}
      ${road('M-1500,665 L520,645 L2500,520', 13)}
      ${road('M885,-1500 L860,400 L800,2300', 10)}
      ${road('M560,655 L585,1500', 8)}
      <ellipse class="water" cx="${lag.x}" cy="${lag.y + 8}" rx="60" ry="34"/>
      <path class="brt" d="${brt}" stroke-width="5"/>
      <rect x="${pyr.x - 44}" y="${pyr.y - 28}" width="88" height="40" rx="8" fill="var(--brown)" opacity=".28"/>
      <path d="M${pyr.x - 20},${pyr.y - 28} L${pyr.x},${pyr.y - 48} L${pyr.x + 20},${pyr.y - 28}Z" fill="var(--brown)" opacity=".45"/>
      <rect x="${MON.x - 62}" y="${MON.y - 34}" width="112" height="72" rx="14" fill="var(--primary)" opacity=".12" stroke="var(--primary)" stroke-opacity=".5" stroke-dasharray="6 5" stroke-width="2"/>
`;
  }

  X.createMap = function (wrap, opts) {
    wrap.innerHTML = `
      <svg class="map-svg" role="application" aria-label="Schematic map of Bandar Sunway. Drag to move, use the buttons to zoom." tabindex="0">
        <g class="static">${staticLayer()}</g><g class="labels"></g><g class="pins"></g>
      </svg>
      <span class="map-note">Schematic map · positions approximate</span>
      <div class="map-ctrls">
        <button class="icon-btn" data-z="in" aria-label="Zoom in">${X.icon('plus')}</button>
        <button class="icon-btn" data-z="out" aria-label="Zoom out">${X.icon('minus')}</button>
        <button class="icon-btn" data-z="home" aria-label="Centre on Monash">${X.icon('locate')}</button>
      </div>
      <div class="map-legend" aria-hidden="true">
        ${['Food', 'Cafe', 'Dessert', 'Fun', 'Outdoors', 'Shops'].map(c => `<span><i style="background:${X.CAT_COLOR[c]}"></i>${X.CAT_LABEL[c].replace(' & active', '')}</span>`).join('')}
        <span><i style="background:var(--saved);box-shadow:0 0 0 2px var(--surface-solid),0 0 0 4px var(--saved)"></i>Saved</span>
        <span><i style="background:var(--primary);border-radius:3px"></i>Monash</span>
        <span><i style="background:#7C3AED;border-radius:50% 50% 50% 0;transform:rotate(-45deg)"></i>My pins</span>
      </div>`;
    const svg = wrap.querySelector('svg');
    const pinsG = svg.querySelector('.pins');
    const labelsG = svg.querySelector('.labels');
    let vb = { x: 0, y: 0, w: 640, h: 640 };
    let selected = opts.selected || null;
    let addMode = null; // callback({ lat, lng }) while the user is placing a pin

    function size() { const r = svg.getBoundingClientRect(); return { w: r.width || 600, h: r.height || 460 }; }
    function apply() {
      const s = size();
      vb.h = vb.w * (s.h / s.w);
      svg.setAttribute('viewBox', `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);
    }
    function center(x, y, w) { const s = size(); vb.w = w; vb.h = w * (s.h / s.w); vb.x = x - vb.w / 2; vb.y = y - vb.h / 2; apply(); renderPins(); }
    function zoom(f, cx, cy) {
      const nw = Math.min(1500, Math.max(140, vb.w * f)), r = nw / vb.w;
      if (cx == null) { cx = vb.x + vb.w / 2; cy = vb.y + vb.h / 2; }
      vb.x = cx - (cx - vb.x) * r; vb.y = cy - (cy - vb.y) * r; vb.w = nw;
      apply(); renderPins();
    }

    function renderPins() {
      const k = vb.w / size().w; // map units per screen pixel
      labelsG.innerHTML = LABELS.map(([x, y, t, px]) => `<text class="lbl" x="${x}" y="${y}" font-size="${(px * k).toFixed(2)}">${t}</text>`).join('');
      const places = opts.getPlaces();
      const clusters = {};
      let out = '';
      const saved = new Set(X.store.savedIds());
      // regular pins: draw saved ones last so they sit on top
      const singles = [];
      places.forEach(p => {
        if (!p.lat) return;
        if (p.approx) { (clusters[p.area] = clusters[p.area] || []).push(p); return; }
        singles.push(p);
      });
      singles.sort((a, b) => saved.has(a.id) - saved.has(b.id));
      singles.forEach(p => {
        const { x, y } = proj(p.lat, p.lng);
        const isSaved = saved.has(p.id), sel = selected === 'p' + p.id;
        const r = (isSaved ? 9 : 6.5) * k * (sel ? 1.3 : 1);
        out += `<g class="pin ${sel ? 'sel' : ''}" data-key="p${p.id}" aria-label="${X.esc(p.name)}${isSaved ? ' (saved)' : ''}">
          <circle cx="${x}" cy="${y}" r="${14 * k}" fill="transparent"/>
          ${isSaved ? `<circle class="pin-ring" cx="${x}" cy="${y}" r="${r + 4 * k}" fill="none" stroke="var(--saved)" stroke-width="${2.5 * k}"/>` : ''}
          <circle class="pin-dot" cx="${x}" cy="${y}" r="${r}" fill="${isSaved ? 'var(--saved)' : X.CAT_COLOR[p.cat]}" stroke-width="${2 * k}"/>
          ${isSaved ? `<path transform="translate(${x - 6 * k},${y - 6 * k}) scale(${0.5 * k})" d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="#fff"/>` : ''}
        </g>`;
      });
      Object.entries(clusters).forEach(([area, list]) => {
        const off = CLUSTER_OFFSET[area] || { dx: 0, dy: 0 };
        const base = proj(list[0].lat, list[0].lng);
        const x = base.x + off.dx * k, y = base.y + off.dy * k, r = 17 * k;
        const anySaved = list.some(p => saved.has(p.id)), sel = selected === 'm' + area;
        out += `<g class="pin ${sel ? 'sel' : ''}" data-key="m${X.esc(area)}" tabindex="0" role="button" aria-label="${X.esc(area)}: ${list.length} places${anySaved ? ', includes saved places' : ''}">
          ${anySaved ? `<circle class="pin-ring" cx="${x}" cy="${y}" r="${r + 5 * k}" fill="none" stroke="var(--saved)" stroke-width="${3 * k}"/>` : ''}
          <circle class="pin-dot" cx="${x}" cy="${y}" r="${r}" fill="${sel ? 'var(--heading)' : 'var(--surface-solid)'}" stroke="var(--heading)" stroke-width="${2.5 * k}"/>
          <text x="${x}" y="${y + 5 * k}" text-anchor="middle" font-size="${14 * k}" font-weight="800" fill="${sel ? 'var(--surface-solid)' : 'var(--heading)'}" style="font-family:var(--font)">${list.length}</text>
        </g>`;
      });
      BRT.forEach((b, i) => {
        const { x, y } = proj(b.lat, b.lng), s = 9 * k;
        out += `<g class="pin" data-key="b${i}" aria-label="${X.esc(b.name)}">
          <rect class="pin-dot" x="${x - s}" y="${y - s}" width="${s * 2}" height="${s * 2}" rx="${3 * k}" fill="#2563EB" stroke-width="${2 * k}"/>
          <text x="${x}" y="${y + 3.5 * k}" text-anchor="middle" font-size="${9 * k}" font-weight="800" fill="#fff" style="font-family:var(--font)">B</text></g>`;
      });
      const s = 15 * k;
      // personal pins: a teardrop with an icon, on top of everything but Monash
      (opts.getPins ? opts.getPins() : []).forEach(u => {
        const { x, y } = proj(u.lat, u.lng);
        const sel = selected === 'u' + u.id, s = (sel ? 1.25 : 1) * k;
        const col = PIN_COLOR[u.color] || PIN_COLOR.orange;
        out += `<g class="pin upin ${sel ? 'sel' : ''}" data-key="u${X.esc(u.id)}" tabindex="0" role="button" aria-label="My pin: ${X.esc(u.label)}">
          <circle cx="${x}" cy="${y - 16 * s}" r="${18 * s}" fill="transparent"/>
          <path class="pin-dot" transform="translate(${x},${y}) scale(${s})" d="M0 0C-3-6-12-11-12-19a12 12 0 0 1 24 0C12-11 3-6 0 0z" fill="${col}" stroke-width="2"/>
          <g transform="translate(${x - 7.5 * s},${y - 26.5 * s}) scale(${0.62 * s})" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${X.iconPaths[PIN_ICON[u.icon] || 'star']}</g>
          ${sel || k < 0.9 ? `<text x="${x}" y="${y + 13 * s}" text-anchor="middle" font-size="${11.5 * k}" font-weight="800" fill="var(--heading)" stroke="var(--surface-solid)" stroke-width="${3.5 * k}" paint-order="stroke" style="font-family:var(--font)">${X.esc(u.label)}</text>` : ''}
        </g>`;
      });
      out += `<g class="pin ${selected === 'monash' ? 'sel' : ''}" data-key="monash" tabindex="0" role="button" aria-label="Monash University Malaysia (reference point)">
        <rect class="pin-dot" x="${MON.x - s}" y="${MON.y - s}" width="${s * 2}" height="${s * 2}" rx="${6 * k}" fill="var(--primary)" stroke-width="${2.5 * k}"/>
        <path transform="translate(${MON.x - 9 * k},${MON.y - 9 * k}) scale(${0.75 * k})" d="M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5" fill="none" stroke="var(--on-primary)" stroke-width="2.2" stroke-linejoin="round"/>
        <text x="${MON.x}" y="${MON.y + s + 15 * k}" text-anchor="middle" font-size="${13 * k}" font-weight="800" fill="var(--heading)" stroke="var(--surface-solid)" stroke-width="${4 * k}" paint-order="stroke" style="font-family:var(--font)">MONASH</text></g>`;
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
      if (!moved) { svg.setPointerCapture(e.pointerId); svg.classList.add('dragging'); }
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
      else center(MON.x + 40, MON.y - 110, 640);
    });

    function select(key, fromMap) {
      selected = key;
      renderPins();
      opts.onSelect && opts.onSelect(key, fromMap);
    }
    const ro = new ResizeObserver(() => { apply(); renderPins(); });
    ro.observe(svg);

    requestAnimationFrame(() => center(MON.x + 40, MON.y - 110, 640));

    return {
      render: renderPins,
      select,
      setAddMode,
      dropAtCentre() { if (!addMode) return; const cb = addMode; setAddMode(null); cb(unproj(vb.x + vb.w / 2, vb.y + vb.h / 2)); },
      focusPoint(lat, lng, key) { const pos = proj(lat, lng); if (key) selected = key; center(pos.x, pos.y, 320); },
      focusPlace(p) {
        const pos = proj(p.lat, p.lng);
        selected = p.approx ? 'm' + p.area : 'p' + p.id;
        center(pos.x, pos.y, 320);
      },
      clear() { selected = null; renderPins(); },
      destroy() { ro.disconnect(); },
    };
  };
})();
