/* Personal map pins: your own spots on the Explora map (study corner, meeting
   point, a stall that isn't listed yet). Private to you: stored in your account
   when signed in (row-level security), or in this browser for guests. */
(function () {
  'use strict';
  const X = window.X;
  const { esc, $, $$, icon } = X;
  const B = X.backend;
  const ui = () => X.ui;
  const LS = 'explora.pins';
  const local = {
    read() { try { return JSON.parse(localStorage.getItem(LS)) || []; } catch { return []; } },
    write(list) { try { localStorage.setItem(LS, JSON.stringify(list)); } catch { /* storage full or blocked */ } },
  };
  const ICON_LABEL = { star: 'Star', home: 'Home', food: 'Food', study: 'Study', meet: 'Meet-up', heart: 'Favourite', flag: 'Flag' };
  const COLOR_LABEL = { orange: 'Orange', green: 'Green', blue: 'Blue', pink: 'Pink', purple: 'Purple' };
  const FIELDS = ['lat', 'lng', 'label', 'note', 'icon', 'color'];

  const P = (X.pins = {
    items: [],
    signedIn: () => !!(B.configured && X.store.user()),
    localCount: () => local.read().length,
    byId: id => P.items.find(p => String(p.id) === String(id)),
    async load() {
      P.items = P.signedIn() ? await B.select('user_pins', { where: q => q.order('created_at') }) : local.read();
      return P.items;
    },
    async save(pin) {
      const row = {};
      FIELDS.forEach(k => { row[k] = pin[k]; });
      row.label = String(row.label || '').trim();
      row.note = String(row.note || '').trim();
      if (P.signedIn()) {
        const q = pin.id ? B.sb.from('user_pins').update(row).eq('id', pin.id) : B.sb.from('user_pins').insert(row);
        const r = await q;
        if (r.error) throw new Error(B.friendly(r.error));
      } else {
        const list = local.read();
        if (pin.id) { const i = list.findIndex(p => p.id === pin.id); if (i >= 0) list[i] = { ...list[i], ...row }; }
        else { if (list.length >= 100) throw new Error('You can keep up to 100 pins. Delete some first.'); list.push({ id: 'l' + Date.now().toString(36), ...row, created_at: new Date().toISOString() }); }
        local.write(list);
      }
      await P.load();
      return pin.id ? P.byId(pin.id) : P.items[P.items.length - 1];
    },
    async remove(id) {
      if (P.signedIn()) {
        const r = await B.sb.from('user_pins').delete().eq('id', id);
        if (r.error) throw new Error(B.friendly(r.error));
      } else local.write(local.read().filter(p => p.id !== id));
      await P.load();
    },
    // move pins saved in this browser into the account
    async importLocal() {
      const list = local.read();
      if (!list.length || !P.signedIn()) return 0;
      const rows = list.map(p => { const r = {}; FIELDS.forEach(k => { r[k] = p[k]; }); return r; });
      const r = await B.sb.from('user_pins').insert(rows);
      if (r.error) throw new Error(B.friendly(r.error));
      local.write([]);
      await P.load();
      return rows.length;
    },
  });

  // ------------------------------------------------------------------
  // UI. The map page sets X.pinsUI.host = { render, focus, clearPreview, place }.
  // ------------------------------------------------------------------
  const UI = (X.pinsUI = { host: null });
  const pinGlyph = p => `<span class="pin-glyph" style="--pc:${X.PIN_COLOR[p.color] || X.PIN_COLOR.orange}">${icon(X.PIN_ICON[p.icon] || 'star', 'icon-sm')}</span>`;
  const coords = p => `${(+p.lat).toFixed(5)}, ${(+p.lng).toFixed(5)}`;

  UI.form = function (pin, onSaved) {
    const U = ui();
    const isNew = !pin.id;
    U.openDialog(`<form class="dlg-body" id="pinForm" novalidate>
      <div class="dlg-head"><h2>${isNew ? 'New pin' : 'Edit pin'}</h2><button class="icon-btn" type="button" data-close aria-label="Close">${icon('x')}</button></div>
      <div class="field" style="margin-top:0"><label for="f-pl">Name</label><input id="f-pl" maxlength="40" required value="${esc(pin.label || '')}" placeholder="e.g. Quiet study corner"><span class="err" id="e-pl"></span></div>
      <div class="field"><label for="f-pn">Note <span class="muted">(optional)</span></label><textarea id="f-pn" rows="2" maxlength="200" placeholder="Only you can see this">${esc(pin.note || '')}</textarea><span class="err" id="e-pn"></span></div>
      <fieldset class="field"><legend>Icon</legend><div class="chips pin-icons">${Object.keys(X.PIN_ICON).map(k => `<label class="chip-radio"><input type="radio" name="pi" value="${k}" ${(pin.icon || 'star') === k ? 'checked' : ''}><span>${icon(X.PIN_ICON[k], 'icon-sm')} ${ICON_LABEL[k]}</span></label>`).join('')}</div></fieldset>
      <fieldset class="field"><legend>Colour</legend><div class="chips">${Object.entries(X.PIN_COLOR).map(([k, c]) => `<label class="swatch" title="${COLOR_LABEL[k]}"><input type="radio" name="pc" value="${k}" ${(pin.color || 'orange') === k ? 'checked' : ''} aria-label="${COLOR_LABEL[k]}"><span style="background:${c}"></span></label>`).join('')}</div></fieldset>
      <p class="small muted">${icon('lock', 'icon-sm')} ${P.signedIn() ? 'Private: only you can see your pins.' : 'Saved in this browser. Sign in to keep pins in your account.'}</p>
      <div class="form-error" role="alert" tabindex="-1" hidden></div>
      <div class="dlg-actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">${isNew ? 'Add pin' : 'Save'}</button></div>
    </form>`, d => {
      const f = d.querySelector('#pinForm');
      f.querySelector('#f-pl').focus();
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const label = f.querySelector('#f-pl').value.trim();
        if (!U.fieldErr(f, 'pl', label ? '' : 'Give the pin a name.')) return;
        const btn = f.querySelector('button[type="submit"]'); U.busy(btn, true, 'Saving…');
        try {
          const saved = await P.save({ ...pin, label, note: f.querySelector('#f-pn').value,
            icon: f.querySelector('input[name="pi"]:checked').value, color: f.querySelector('input[name="pc"]:checked').value });
          U.closeDialog();
          U.toast(isNew ? 'Pin added' : 'Pin saved', { icon: 'check' });
          if (onSaved) onSaved(saved);
        } catch (err) { U.busy(btn, false); U.formError(f, err.message); }
      });
    });
  };

  UI.preview = function (id) {
    const p = P.byId(id);
    if (!p) return '';
    return `<div class="preview-top" style="grid-template-columns:auto 1fr auto">${pinGlyph(p)}
        <div><h3 style="font-size:16px">${esc(p.label)}</h3><div class="small muted">My pin · ${esc(coords(p))}</div></div>
        <button class="icon-btn" data-action="close-preview" aria-label="Close preview" style="width:36px;height:36px">${icon('x')}</button></div>
      ${p.note ? `<p class="small">${esc(p.note)}</p>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${B.configured ? `<button class="btn btn-primary btn-sm" data-pin-share="${esc(p.id)}">${icon('send', 'icon-sm')} Send to a chat</button>` : ''}
        <button class="btn btn-secondary btn-sm" data-pin-edit="${esc(p.id)}">${icon('edit', 'icon-sm')} Edit</button>
        <button class="btn btn-ghost btn-sm" data-pin-move="${esc(p.id)}">${icon('pin', 'icon-sm')} Move</button>
        <a class="btn btn-ghost btn-sm" href="https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}" target="_blank" rel="noopener">${icon('external', 'icon-sm')} Directions</a>
        <button class="btn btn-ghost btn-sm danger" data-pin-del="${esc(p.id)}">${icon('trash', 'icon-sm')} Delete</button>
      </div>`;
  };

  // a pin a friend sent in chat (not saved anywhere until you choose to)
  UI.sharedPreview = function (p) {
    return `<div class="preview-top" style="grid-template-columns:auto 1fr auto">${pinGlyph(p)}
        <div><h3 style="font-size:16px">${esc(p.label)}</h3><div class="small muted">Shared pin · ${esc(coords(p))}</div></div>
        <button class="icon-btn" data-action="close-preview" aria-label="Close preview" style="width:36px;height:36px">${icon('x')}</button></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-primary btn-sm" data-action="save-shared">${icon('plus', 'icon-sm')} Save to my pins</button>
        <a class="btn btn-ghost btn-sm" href="https://www.google.com/maps/dir/?api=1&destination=${(+p.lat).toFixed(6)},${(+p.lng).toFixed(6)}&travelmode=walking" target="_blank" rel="noopener">${icon('external', 'icon-sm')} Directions</a>
      </div>`;
  };

  UI.list = function () {
    const U = ui();
    const n = P.localCount();
    U.openDialog(`<div class="dlg-body"><div class="dlg-head"><h2>My pins (${P.items.length})</h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
      ${P.signedIn() && n ? `<div class="note note-info">${icon('info')}<span>${n} pin${n === 1 ? ' is' : 's are'} saved in this browser only. <button class="link-btn" id="pinImport">Move to my account</button></span></div>` : ''}
      ${P.items.length ? `<div class="list-card pin-list">${P.items.map(p => `<div class="list-row">${pinGlyph(p)}
          <div class="person-main"><strong>${esc(p.label)}</strong><span class="small muted">${esc(p.note || coords(p))}</span></div>
          <div class="row-actions">${B.configured ? `<button class="icon-btn" data-pin-share="${esc(p.id)}" aria-label="Send ${esc(p.label)} to a chat" title="Send to a chat">${icon('send', 'icon-sm')}</button>` : ''}<button class="btn btn-secondary btn-sm" data-pin-locate="${esc(p.id)}">Show</button></div></div>`).join('')}</div>`
        : `<p class="muted">No pins yet. Use <strong>Add pin</strong> and tap the map to mark your own places.</p>`}
      </div>`, d => {
      const imp = d.querySelector('#pinImport');
      if (imp) imp.addEventListener('click', async () => {
        U.busy(imp, true);
        try { const k = await P.importLocal(); U.closeDialog(); U.toast(`${k} pin${k === 1 ? '' : 's'} moved to your account`, { icon: 'check' }); UI.host && UI.host.render(); }
        catch (err) { U.busy(imp, false); U.toast(err.message, { icon: 'info' }); }
      });
    });
  };

  document.addEventListener('click', async e => {
    const U = ui();
    const H = UI.host;
    if (!H) return;
    const ed = e.target.closest('[data-pin-edit]');
    const mv = e.target.closest('[data-pin-move]');
    const dl = e.target.closest('[data-pin-del]');
    const lc = e.target.closest('[data-pin-locate]');
    const sh = e.target.closest('[data-pin-share]');
    if (sh) { const p = P.byId(sh.dataset.pinShare); if (p && X.social) X.social.sharePin(p); return; }
    if (ed) UI.form(P.byId(ed.dataset.pinEdit), saved => { H.render(); H.focus(saved); });
    else if (mv) {
      const p = P.byId(mv.dataset.pinMove);
      H.place(async pos => {
        try { const saved = await P.save({ ...p, lat: pos.lat, lng: pos.lng }); H.render(); H.focus(saved); U.toast('Pin moved', { icon: 'check' }); }
        catch (err) { U.toast(err.message, { icon: 'info' }); }
      }, `Tap the new spot for “${p.label}”.`);
    } else if (dl) {
      const p = P.byId(dl.dataset.pinDel);
      U.openDialog(`<div class="dlg-body"><div class="dlg-head"><h2>Delete “${esc(p.label)}”?</h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
        <div class="dlg-actions"><button class="btn btn-ghost" data-close>Keep</button><button class="btn btn-primary" id="doDelPin">Delete pin</button></div></div>`,
      d => d.querySelector('#doDelPin').addEventListener('click', async ev => {
        U.busy(ev.currentTarget, true);
        try { await P.remove(p.id); U.closeDialog(); H.clearPreview(); H.render(); U.toast('Pin deleted', { icon: 'check' }); }
        catch (err) { U.closeDialog(); U.toast(err.message, { icon: 'info' }); }
      }));
    } else if (lc) { U.closeDialog(); H.focus(P.byId(lc.dataset.pinLocate)); }
  });
})();
