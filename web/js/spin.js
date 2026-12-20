/* Spin the wheel: pick a random place to try, from filters you choose
   (or from your current Explore results). Runs entirely in the browser. */
(function () {
  'use strict';
  const X = window.X;
  const { esc, $, $$, icon } = X;
  const R = (X.routes = X.routes || {});
  const ui = () => X.ui;

  const COLORS = ['#F97316', '#16A34A', '#2563EB', '#B87533', '#DB2777', '#7C3AED', '#CA8A04', '#0F766E'];
  const SIZE = 8;
  const CX = 150, CY = 150, RAD = 140;
  let SF = null;          // spin filters (same shape as X.F)
  let wheel = [];         // places on the wheel
  let rotation = 0;
  let spinning = false;
  let fromResults = false;

  const CAT_CHOICES = [['all', 'Anything'], ['eat', 'Eat & drink'], ['things', 'Things to do'], ['Food', 'Food'], ['Cafe', 'Café'], ['Dessert', 'Dessert'], ['Fun', 'Fun']];
  const WALK_CHOICES = [['any', 'Any distance'], ['10', '≤ 10 min'], ['15', '≤ 15 min'], ['20', '≤ 20 min']];

  function pool() { return fromResults ? X.results() : X.places.filter(p => X.matches(p, SF)); }
  function sample(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a.slice(0, SIZE);
  }
  const pt = (deg, r) => { const t = deg * Math.PI / 180; return [CX + r * Math.sin(t), CY - r * Math.cos(t)]; };
  const short = s => (s.length > 16 ? s.slice(0, 15).trim() + '…' : s);

  function wheelSVG() {
    const n = wheel.length;
    if (!n) return `<svg class="wheel" viewBox="0 0 300 300" aria-hidden="true"><circle cx="${CX}" cy="${CY}" r="${RAD}" fill="var(--surface-2)" stroke="var(--border-strong)" stroke-width="2"/></svg>`;
    const a = 360 / n;
    let segs = '';
    wheel.forEach((p, i) => {
      const [x1, y1] = pt(i * a, RAD), [x2, y2] = pt((i + 1) * a, RAD);
      const d = n === 1 ? `M${CX},${CY - RAD}A${RAD},${RAD} 0 1 1 ${CX - 0.01},${CY - RAD}Z` : `M${CX},${CY}L${x1.toFixed(2)},${y1.toFixed(2)}A${RAD},${RAD} 0 ${a > 180 ? 1 : 0} 1 ${x2.toFixed(2)},${y2.toFixed(2)}Z`;
      const mid = (i + 0.5) * a;
      segs += `<path class="seg" data-i="${i}" d="${d}" fill="${COLORS[i % COLORS.length]}" stroke="#fff" stroke-width="2"/>
        <text transform="rotate(${(mid - 90).toFixed(2)} ${CX} ${CY})" x="${CX + 30}" y="${CY + 4.5}" font-size="12.5" font-weight="800" fill="#fff" style="font-family:var(--font)">${esc(short(p.name))}</text>`;
    });
    return `<svg class="wheel" viewBox="0 0 300 300" aria-hidden="true"><g class="wheel-rot" id="wheelRot" style="transform:rotate(${rotation}deg)">${segs}</g>
      <circle cx="${CX}" cy="${CY}" r="${RAD}" fill="none" stroke="var(--heading)" stroke-width="4"/></svg>`;
  }

  R.spin = (seg, q) => {
    const U = ui();
    U.title('Spin the wheel');
    U.setRefresh(() => {});
    fromResults = q.get('from') === 'results' && X.results().length > 0;
    if (!SF) SF = { ...X.defaultFilters(), cat: 'eat' };
    render(true);
  };

  function render(reshuffle) {
    spinning = false;
    const U = ui();
    const list = pool();
    if (reshuffle) { wheel = sample(list); rotation = rotation % 360; }
    const u = X.store.user();
    const chips = (name, opts, cur) => `<div class="chips" role="group" aria-label="${name}">${opts.map(([k, l]) => `<button class="chip" type="button" data-sf="${name}" data-v="${k}" aria-pressed="${cur === k}">${esc(l)}</button>`).join('')}</div>`;
    U.main.innerHTML = `<div class="container">
      <div class="page-head"><div><span class="eyebrow">Can't decide?</span><h1>Spin the wheel</h1><p>Set a few filters and let Explora pick somewhere for you.</p></div></div>
      <div class="spin-layout">
        <section class="card pad spin-opts" aria-label="Wheel options">
          ${X.results().length && X.results().length < X.places.length ? `<label class="check"><input type="checkbox" id="fromRes" ${fromResults ? 'checked' : ''}> Use my current Explore results (${X.results().length})</label>` : ''}
          <fieldset ${fromResults ? 'disabled' : ''}>
            <legend class="h4">What</legend>${chips('cat', CAT_CHOICES, SF.cat)}
            <legend class="h4" style="margin-top:14px">How far</legend>${chips('walk', WALK_CHOICES, SF.walk)}
            <legend class="h4" style="margin-top:14px">Budget</legend>${chips('price', X.PRICE_OPTS.map(o => [o.k, o.label]), SF.price)}
            <div class="spin-toggles">
              <label class="check"><input type="checkbox" data-sft="deals" ${SF.deals ? 'checked' : ''}> Has a student deal</label>
              <label class="check"><input type="checkbox" data-sft="late" ${SF.tags.includes('late') ? 'checked' : ''}> Open late</label>
              <label class="check"><input type="checkbox" data-sft="saved" ${SF.saved ? 'checked' : ''}> Only my saved places</label>
            </div>
          </fieldset>
          <p class="small muted" style="margin-top:12px">${list.length} place${list.length === 1 ? '' : 's'} match. The wheel shows ${Math.min(SIZE, list.length)} of them at random.</p>
          ${SF.price !== 'any' ? `<p class="small muted">${icon('info', 'icon-sm')} Prices are only listed for some places, so a budget narrows the list a lot.</p>` : ''}
          <button class="btn btn-ghost btn-sm" id="reshuffle" ${list.length <= SIZE ? 'disabled' : ''}>${icon('shuffle')} Different places</button>
        </section>
        <section class="spin-stage">
          <div class="wheel-wrap">
            <span class="wheel-pointer" aria-hidden="true"></span>
            ${wheelSVG()}
            <button class="wheel-hub" id="spinBtn" ${wheel.length ? '' : 'disabled'}>Spin</button>
          </div>
          <div id="spinResult" aria-live="polite">${wheel.length ? '' : `<div class="card empty"><h3>Nothing matches</h3><p>Loosen a filter to put places on the wheel.</p></div>`}</div>
          ${u ? `<div class="spin-pet" id="spinPet">${X.pixel.pet(u.species, u.equipped, u.petName, { size: 'sm', idle: true, bubble: wheel.length ? 'Go on, spin it!' : 'Hmm, nothing here…' })}</div>` : ''}
        </section>
      </div></div>`;

    $$('[data-sf]').forEach(b => b.addEventListener('click', () => { SF[b.dataset.sf] = b.dataset.v; render(true); }));
    $$('[data-sft]').forEach(c => c.addEventListener('change', () => {
      const k = c.dataset.sft;
      if (k === 'late') SF.tags = c.checked ? ['late'] : [];
      else SF[k] = c.checked;
      render(true);
    }));
    const fr = $('#fromRes');
    if (fr) fr.addEventListener('change', () => { fromResults = fr.checked; render(true); });
    $('#reshuffle').addEventListener('click', () => render(true));
    $('#spinBtn').addEventListener('click', spin);
  }

  // which segment sits under the pointer (top of the wheel) at a given rotation
  const segAt = (rot, n) => Math.floor((((-rot % 360) + 360) % 360) / (360 / n)) % n;
  function light(i) {
    const svg = $('.wheel');
    if (!svg) return;
    svg.classList.toggle('picking', i != null);
    $$('.wheel .seg').forEach(p => p.classList.toggle('lit', +p.dataset.i === i));
  }
  function tick() {
    const ptr = $('.wheel-pointer');
    if (!ptr) return;
    ptr.classList.remove('tick'); void ptr.getBoundingClientRect(); ptr.classList.add('tick');
  }

  function spin() {
    if (spinning || !wheel.length) return;
    const n = wheel.length, a = 360 / n;
    const i = Math.floor(Math.random() * n);
    const g = $('#wheelRot');
    const btn = $('#spinBtn');
    const svgEl = $('.wheel');
    const alive = () => svgEl.isConnected;   // false once filters change or you leave the page
    spinning = true;
    btn.disabled = true;
    btn.textContent = '…';
    $('#spinResult').innerHTML = '';
    light(null);
    const bub = $('#spinPet .pet-bubble'); if (bub) bub.textContent = 'Round and round…';
    const finish = () => {
      if (!alive()) return;
      spinning = false;
      light(i);
      const b = $('#spinBtn'); if (b) { b.disabled = false; b.textContent = 'Again'; }
      show(wheel[i]);
    };

    // Reduced motion (for example Windows "Animation effects" off): don't rotate
    // anything. A highlight steps round the slices, slows down and stops on the pick.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const steps = n * 2 + ((i - segAt(rotation, n) + n) % n);
      let k = 0, cur = segAt(rotation, n);
      const step = () => {
        if (!alive()) return;
        cur = (cur + 1) % n; k++;
        light(cur);
        if (k >= steps) return void setTimeout(finish, 250);
        const left = steps - k;
        setTimeout(step, left > 6 ? 70 : 70 + (7 - left) * 55);
      };
      if (steps === 0) finish(); else step();
      return;
    }

    // Full spin: 5 to 6 turns, easing out, landing inside slice i (not on an edge).
    const jitter = (Math.random() - 0.5) * a * 0.6;
    const from = rotation;
    const base = from - (((from % 360) + 360) % 360);
    rotation = base + 360 * (5 + (Math.random() < 0.5 ? 0 : 1)) + (360 - ((i + 0.5) * a + jitter));
    const anim = g.animate([{ transform: `rotate(${from}deg)` }, { transform: `rotate(${rotation}deg)` }],
      { duration: 4600, easing: 'cubic-bezier(.12,.67,.16,1)', fill: 'forwards' });
    // the pointer ticks each time a slice passes under it
    let last = segAt(from, n);
    const watch = () => {
      if (!spinning || !alive()) return;
      const m = new DOMMatrix(getComputedStyle(g).transform);
      const now = segAt(Math.atan2(m.b, m.a) * 180 / Math.PI, n);
      if (now !== last) { last = now; tick(); }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
    anim.finished.then(() => {
      g.style.transform = `rotate(${rotation}deg)`;
      anim.cancel();
      if (alive()) finish();
    }, () => {});
  }

  function show(p) {
    const U = ui();
    const box = $('#spinResult');
    if (!box) return;
    box.innerHTML = `<div class="spin-pick"><span class="eyebrow">The wheel says</span>
      ${U.card(p)}
      <div class="actions-row">
        <a class="btn btn-primary btn-sm" href="#/place/${p.id}">Let's go ${icon('right', 'icon-sm')}</a>
        <a class="btn btn-secondary btn-sm" href="#/map?focus=${p.id}">${icon('map', 'icon-sm')} On the map</a>
        ${X.backend.configured && X.store.user() ? `<button class="btn btn-ghost btn-sm" data-share-place="${p.id}">${icon('send', 'icon-sm')} Send to a friend</button>` : ''}
      </div></div>`;
    const bub = $('#spinPet .pet-bubble');
    if (bub) bub.textContent = `Ooh, ${p.name}! ${p.walk <= 10 ? "It's close, too." : 'Worth the walk.'}`;
  }
})();
