/* Friends and chat: usernames, friend requests, direct messages, group chats.
   Messages are read with row-level security (members only, since they joined)
   and written only through database functions (membership, friendship, block
   and rate-limit checks). Live updates use Supabase Realtime when available,
   otherwise the open chat polls every few seconds. */
(function () {
  'use strict';
  const X = window.X;
  const { esc, $, $$, icon } = X;
  const B = X.backend;
  const R = (X.routes = X.routes || {});
  const ui = () => X.ui;
  const PX = () => X.pixel;

  const face = p => PX().face(p.species, PX().slotsFrom(p.equipped), p.name);
  const handle = p => (p.username ? '@' + p.username : '');
  const fmtTime = iso => new Date(iso).toLocaleTimeString('en-MY', { hour: 'numeric', minute: '2-digit' });
  function fmtWhen(iso) {
    const d = new Date(iso), now = new Date();
    if (d.toDateString() === now.toDateString()) return fmtTime(iso);
    const y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'Yesterday';
    return d.toLocaleDateString('en-MY', { day: 'numeric', month: 'short' });
  }
  const person = (p, extra = '') => `<div class="person">${face(p)}<div class="person-main"><strong>${esc(p.name)}</strong>
      <span class="small muted">${esc(handle(p))}${p.verified ? ` · <span class="verified">${icon('check', 'icon-sm')} Monash</span>` : ''}</span>${extra}</div></div>`;
  async function act(btn, fn, done) {
    const U = ui();
    U.busy(btn, true);
    try { const r = await fn(); if (done) done(r); U.rerender(); }
    catch (err) { U.busy(btn, false); U.toast(err.message, { icon: 'info' }); }
  }

  // ==================================================================
  // Unread badge (header) — polls lightly while signed in
  // ==================================================================
  let unreadTimer = null;
  async function refreshUnread() {
    const el = $('#chatCount');
    const btn = $('#chatBtn');
    if (!btn) return;
    const signedIn = !!(B.configured && X.store.user());
    btn.hidden = !signedIn;
    if (!signedIn) return;
    try {
      const n = await B.rpc('chat_unread_count');
      el.hidden = !n; el.textContent = n > 99 ? '99+' : n;
      btn.setAttribute('aria-label', n ? `Chats, ${n} unread` : 'Chats');
    } catch { /* offline: keep the last value */ }
  }
  function startUnread() {
    clearInterval(unreadTimer);
    refreshUnread();
    unreadTimer = setInterval(() => { if (!document.hidden) refreshUnread(); }, 30000);
  }
  B.on(what => { if (what === 'auth' || what === 'ready') startUnread(); });
  window.addEventListener('hashchange', () => setTimeout(refreshUnread, 300));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshUnread(); });

  function needSignIn(title, next) {
    const U = ui();
    if (X.store.user() && B.configured) return false;
    U.main.innerHTML = `<div class="container narrow"><div class="page-head"><div><h1>${esc(title)}</h1><p>Add friends, chat and plan where to go together.</p></div></div>
      ${U.signInPrompt('Sign in to see your friends', 'Friends and chats belong to your account.', next)}</div>`;
    return true;
  }

  // ==================================================================
  // FRIENDS
  // ==================================================================
  let lastSearch = '';
  R.friends = (seg, q) => {
    const U = ui();
    U.title('Friends');
    U.setRefresh(() => U.rerender());
    if (needSignIn('Friends', '/friends')) return;
    const tab = ['friends', 'requests', 'find', 'blocked'].includes(q.get('tab')) ? q.get('tab') : 'friends';
    U.main.innerHTML = `<div class="container narrow">${U.loadingHTML()}</div>`;
    const tok = U.token();
    B.rpc('my_friends').then(d => { if (U.alive(tok)) renderFriends(tab, d); })
      .catch(e => { if (U.alive(tok)) U.main.innerHTML = `<div class="container narrow">${U.errorHTML(e.message)}</div>`; });
  };

  function usernameForm(current) {
    return `<form class="card pad username-card" id="unForm" novalidate>
      <h2 class="h3">${current ? 'Change your username' : 'Choose your username'}</h2>
      <p class="small muted">Friends find you by your username. They see your name and companion, never your email.</p>
      <div class="field"><label for="f-un">Username</label><div class="input-prefix"><span>@</span><input id="f-un" maxlength="21" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(current || '')}" placeholder="e.g. sam_tan"></div>
        <span class="hint">3 to 20 characters: letters, numbers and underscores.</span><span class="err" id="e-un"></span></div>
      <div class="form-error" role="alert" tabindex="-1" hidden></div>
      <button class="btn btn-primary btn-sm" type="submit" style="margin-top:10px">Save username</button>
    </form>`;
  }
  function bindUsernameForm() {
    const f = $('#unForm');
    if (!f) return;
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const U = ui();
      const v = $('#f-un').value.trim().replace(/^@/, '').toLowerCase();
      if (!U.fieldErr(f, 'un', /^[a-z0-9_]{3,20}$/.test(v) ? '' : '3 to 20 characters: letters, numbers and underscores.')) return;
      const btn = f.querySelector('button'); U.busy(btn, true, 'Saving…');
      try { await B.rpc('set_username', { p_username: v }); await B.refreshProfile(); U.toast('Username saved', { icon: 'check' }); U.rerender(); }
      catch (err) { U.busy(btn, false); U.formError(f, err.message); }
    });
  }

  function renderFriends(tab, d) {
    const U = ui();
    const tabs = [['friends', `Friends (${d.friends.length})`], ['requests', `Requests${d.incoming.length ? ` (${d.incoming.length})` : ''}`], ['find', 'Find people']];
    if (d.blocked.length) tabs.push(['blocked', `Blocked (${d.blocked.length})`]);
    let body = '';
    if (!d.username) body = usernameForm('');
    else if (tab === 'friends') {
      body = d.friends.length ? `<div class="card list-card">${d.friends.map(f => `<div class="list-row">${person(f)}
          <div class="row-actions"><button class="btn btn-primary btn-sm" data-dm="${f.id}">${icon('chat', 'icon-sm')} Message</button>
          <button class="icon-btn sm" data-fmenu="${f.id}" data-fname="${esc(f.name)}" aria-label="More options for ${esc(f.name)}">${icon('more')}</button></div></div>`).join('')}</div>`
        : `<div class="card empty"><div class="empty-icon">${icon('users')}</div><h3>No friends yet</h3><p>Find classmates by their username.</p>
           <div class="actions"><a class="btn btn-primary" href="#/friends?tab=find">${icon('userPlus')} Find people</a></div></div>`;
    } else if (tab === 'requests') {
      body = `<h2 class="h4" style="margin-bottom:8px">Waiting for you</h2>
        ${d.incoming.length ? `<div class="card list-card">${d.incoming.map(r => `<div class="list-row">${person(r.user, `<span class="small muted">Sent ${esc(fmtWhen(r.created_at))}</span>`)}
          <div class="row-actions"><button class="btn btn-primary btn-sm" data-accept="${r.id}">Accept</button><button class="btn btn-ghost btn-sm" data-decline="${r.id}">Decline</button></div></div>`).join('')}</div>`
          : '<p class="small muted">No requests waiting.</p>'}
        <h2 class="h4" style="margin:20px 0 8px">Sent by you</h2>
        ${d.outgoing.length ? `<div class="card list-card">${d.outgoing.map(r => `<div class="list-row">${person(r.user)}
          <div class="row-actions"><span class="small muted">Requested</span><button class="btn btn-ghost btn-sm" data-unfriend="${r.user.id}">Cancel</button></div></div>`).join('')}</div>`
          : '<p class="small muted">None.</p>'}`;
    } else if (tab === 'find') {
      body = `<form class="search friend-search" id="findForm" role="search"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <label class="sr-only" for="f-find">Search by username</label><input id="f-find" type="search" autocomplete="off" autocapitalize="none" placeholder="Search by username, e.g. @sam" value="${esc(lastSearch)}"></form>
        <div id="findResults" style="margin-top:14px"><p class="small muted">Type at least 3 characters of a username.</p></div>`;
    } else {
      body = `<div class="card list-card">${d.blocked.map(p => `<div class="list-row">${person(p)}<div class="row-actions"><button class="btn btn-secondary btn-sm" data-unblock="${p.id}">Unblock</button></div></div>`).join('')}</div>`;
    }
    U.main.innerHTML = `<div class="container narrow">
      <div class="page-head"><div><span class="eyebrow">Community</span><h1>Friends</h1><p>Add friends by username, then message them or start a group.</p></div>
        <a class="btn btn-secondary" href="#/chats">${icon('chat')} Chats</a></div>
      ${d.username ? `<div class="me-handle small">Your username: <strong>@${esc(d.username)}</strong> <button class="link-btn" id="chgUn">Change</button></div>
        <nav class="segmented tabs scroll-x" aria-label="Friends sections" style="margin:12px 0 18px">${tabs.map(([k, l]) => `<a href="#/friends?tab=${k}" ${tab === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>` : ''}
      <div id="frBody">${body}</div></div>`;
    bindUsernameForm();
    const chg = $('#chgUn');
    if (chg) chg.addEventListener('click', () => { $('#frBody').innerHTML = usernameForm(d.username); bindUsernameForm(); $('#f-un').focus(); });
    if (tab === 'find' && d.username) bindFind();
  }

  function bindFind() {
    const U = ui();
    const input = $('#f-find');
    let t, seq = 0;
    const run = async () => {
      const v = input.value.trim();
      lastSearch = v;
      const out = $('#findResults');
      if (v.replace(/^@/, '').length < 3) { out.innerHTML = '<p class="small muted">Type at least 3 characters of a username.</p>'; return; }
      const mine = ++seq;
      out.innerHTML = U.loadingHTML('Searching…');
      try {
        const list = await B.rpc('search_users', { p_query: v });
        if (mine !== seq) return;
        out.innerHTML = list.length ? `<div class="card list-card">${list.map(p => `<div class="list-row">${person(p)}<div class="row-actions">${
          p.relationship === 'friends' ? `<button class="btn btn-secondary btn-sm" data-dm="${p.id}">${icon('chat', 'icon-sm')} Message</button>`
          : p.relationship === 'requested' ? '<span class="small muted">Requested</span>'
          : p.relationship === 'incoming' ? `<button class="btn btn-primary btn-sm" data-addfriend="${esc(p.username)}">Accept</button>`
          : p.relationship === 'blocked' ? '<span class="small muted">Blocked</span>'
          : `<button class="btn btn-primary btn-sm" data-addfriend="${esc(p.username)}">${icon('userPlus', 'icon-sm')} Add friend</button>`}</div></div>`).join('')}</div>`
          : `<p class="small muted">No one with a username starting “${esc(v.replace(/^@/, ''))}”.</p>`;
      } catch (err) { out.innerHTML = U.errorHTML(err.message, false); }
    };
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 300); });
    $('#findForm').addEventListener('submit', e => { e.preventDefault(); clearTimeout(t); run(); });
    if (lastSearch) run();
    input.focus();
  }

  document.addEventListener('click', e => {
    const U = ui();
    const b = e.target.closest('[data-addfriend],[data-accept],[data-decline],[data-unfriend],[data-unblock],[data-dm],[data-fmenu]');
    if (!b) return;
    if (b.dataset.addfriend) return act(b, () => B.rpc('send_friend_request', { p_username: b.dataset.addfriend }),
      r => U.toast(r === 'accepted' ? 'You are now friends!' : 'Friend request sent', { icon: 'check' }));
    if (b.dataset.accept) return act(b, () => B.rpc('respond_friend_request', { p_request: b.dataset.accept, p_accept: true }), () => U.toast('You are now friends!', { icon: 'check' }));
    if (b.dataset.decline) return act(b, () => B.rpc('respond_friend_request', { p_request: b.dataset.decline, p_accept: false }));
    if (b.dataset.unfriend) return act(b, () => B.rpc('remove_friend', { p_user: b.dataset.unfriend }));
    if (b.dataset.unblock) return act(b, () => B.rpc('unblock_user', { p_user: b.dataset.unblock }), () => U.toast('Unblocked', { icon: 'check' }));
    if (b.dataset.dm) {
      U.busy(b, true);
      B.rpc('open_direct_chat', { p_user: b.dataset.dm }).then(id => { U.closeDialog(); location.hash = '#/chat/' + id; })
        .catch(err => { U.busy(b, false); U.toast(err.message, { icon: 'info' }); });
      return;
    }
    if (b.dataset.fmenu) {
      const id = b.dataset.fmenu, name = b.dataset.fname;
      U.openDialog(`<div class="dlg-body"><div class="dlg-head"><h2>${esc(name)}</h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
        <div class="menu-list">
          <button class="btn btn-ghost" id="mRemove">${icon('users')} Remove friend</button>
          <button class="btn btn-ghost danger" id="mBlock">${icon('block')} Block ${esc(name)}</button>
        </div><p class="small muted">Blocking removes the friendship and stops messages and friend requests between you. They aren't told.</p></div>`, d => {
        d.querySelector('#mRemove').addEventListener('click', ev => act(ev.currentTarget, () => B.rpc('remove_friend', { p_user: id }), () => { U.closeDialog(); U.toast('Friend removed', { icon: 'check' }); }));
        d.querySelector('#mBlock').addEventListener('click', ev => act(ev.currentTarget, () => B.rpc('block_user', { p_user: id }), () => { U.closeDialog(); U.toast(`${name} is blocked`, { icon: 'check' }); }));
      });
    }
  });

  // ==================================================================
  // CHAT LIST
  // ==================================================================
  function chatAvatar(c) {
    if (c.kind === 'direct' && c.other) return face(c.other);
    const faces = (c.faces || []).slice(0, 2);
    return `<span class="face-stack">${faces.map(face).join('') || `<span class="pet-face empty-face">${icon('users')}</span>`}</span>`;
  }
  const chatName = c => (c.kind === 'direct' ? (c.other ? c.other.name : 'Former friend') : c.name);
  function preview(c) {
    if (!c.last) return c.kind === 'group' ? 'Group created' : 'Say hi!';
    const body = c.last.body.replace(/^\[place:(\d+)\]\s*/, (m, id) => `📍 ${X.byId[+id] ? X.byId[+id].name : 'a place'} `)
      .replace(PIN_RE, (m, lat, lng, ic, col, label) => `📌 ${safeLabel(label)} ${m.slice(m.indexOf(']') + 1).trim()}`.trim());
    if (!c.last.user_id) return body;
    const me = B.session && c.last.user_id === B.session.user.id;
    return `${me ? 'You' : c.kind === 'group' ? c.last.sender.split(' ')[0] : ''}${me || c.kind === 'group' ? ': ' : ''}${body}`;
  }

  R.chats = () => {
    const U = ui();
    U.title('Chats');
    U.setRefresh(() => U.rerender());
    if (needSignIn('Chats', '/chats')) return;
    U.main.innerHTML = `<div class="container narrow">${U.loadingHTML()}</div>`;
    const tok = U.token();
    B.rpc('my_chats').then(list => {
      if (!U.alive(tok)) return;
      U.main.innerHTML = `<div class="container narrow">
        <div class="page-head"><div><span class="eyebrow">Community</span><h1>Chats</h1><p>Plan meet-ups and share places with friends.</p></div>
          <div class="head-actions"><a class="btn btn-ghost" href="#/friends">${icon('users')} Friends</a><button class="btn btn-primary" data-newgroup>${icon('plus')} New group</button></div></div>
        ${list.length ? `<div class="card list-card chat-list">${list.map(c => `<a class="list-row chat-row ${c.unread ? 'unread' : ''}" href="#/chat/${c.id}">
            ${chatAvatar(c)}
            <div class="person-main"><strong>${esc(chatName(c))}</strong><span class="small muted chat-prev">${esc(preview(c))}</span></div>
            <div class="chat-meta"><span class="small muted">${esc(fmtWhen(c.last ? c.last.created_at : c.last_message_at))}</span>${c.unread ? `<span class="count-pill" aria-label="${c.unread} unread">${c.unread}</span>` : ''}</div>
          </a>`).join('')}</div>`
          : `<div class="card empty"><div class="empty-icon">${icon('chat')}</div><h3>No chats yet</h3><p>Message a friend from your Friends list, or start a group.</p>
             <div class="actions"><a class="btn btn-primary" href="#/friends">${icon('users')} Go to Friends</a></div></div>`}
      </div>`;
      refreshUnread();
    }).catch(e => { if (U.alive(tok)) U.main.innerHTML = `<div class="container narrow">${U.errorHTML(e.message)}</div>`; });
  };

  // pick friends (for a new group, or to add to one)
  async function pickFriends(title, exclude, withName, onDone) {
    const U = ui();
    let d;
    try { d = await B.rpc('my_friends'); } catch (err) { U.toast(err.message, { icon: 'info' }); return; }
    const list = d.friends.filter(f => !exclude.includes(f.id));
    U.openDialog(`<form class="dlg-body" id="pickForm" novalidate>
      <div class="dlg-head"><h2>${esc(title)}</h2><button class="icon-btn" type="button" data-close aria-label="Close">${icon('x')}</button></div>
      ${withName ? `<div class="field" style="margin-top:0"><label for="f-gname">Group name</label><input id="f-gname" maxlength="40" required placeholder="e.g. Lunch crew"><span class="err" id="e-gname"></span></div>` : ''}
      ${list.length ? `<fieldset><legend class="small" style="font-weight:700">Friends</legend><div class="pick-list">${list.map(f => `<label class="pick">${face(f)}<span><strong>${esc(f.name)}</strong><br><span class="small muted">${esc(handle(f))}</span></span><input type="checkbox" value="${f.id}"></label>`).join('')}</div></fieldset>
        <span class="err" id="e-pick"></span>` : `<p class="muted">${d.friends.length ? 'All your friends are already here.' : 'Add some friends first.'}</p>`}
      <div class="form-error" role="alert" tabindex="-1" hidden></div>
      <div class="dlg-actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button>${list.length ? `<button class="btn btn-primary" type="submit">${withName ? 'Create group' : 'Add'}</button>` : ''}</div>
    </form>`, dl => {
      const f = dl.querySelector('#pickForm');
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const ids = $$('input[type="checkbox"]', f).filter(c => c.checked).map(c => c.value);
        let ok = true;
        if (withName) ok = U.fieldErr(f, 'gname', f.querySelector('#f-gname').value.trim() ? '' : 'Give the group a name.');
        ok = U.fieldErr(f, 'pick', ids.length ? '' : 'Pick at least one friend.') && ok;
        if (!ok) return;
        const btn = f.querySelector('button[type="submit"]'); U.busy(btn, true);
        try { await onDone(ids, withName ? f.querySelector('#f-gname').value.trim() : null); U.closeDialog(); }
        catch (err) { U.busy(btn, false); U.formError(f, err.message); }
      });
    });
  }
  document.addEventListener('click', e => {
    if (!e.target.closest('[data-newgroup]')) return;
    pickFriends('New group', [], true, async (ids, name) => {
      const id = await B.rpc('create_group_chat', { p_name: name, p_members: ids });
      location.hash = '#/chat/' + id;
    });
  });

  // ==================================================================
  // CONVERSATION
  // ==================================================================
  const PAGE = 40;
  R.chat = seg => {
    const U = ui();
    const id = seg[1];
    U.title('Chat');
    U.setRefresh(() => {});
    if (needSignIn('Chat', '/chat/' + id)) return;
    U.main.innerHTML = `<div class="container narrow">${U.loadingHTML()}</div>`;
    const tok = U.token();
    Promise.all([
      B.rpc('chat_info', { p_chat: id }),
      B.select('messages', { cols: 'id,chat_id,user_id,body,created_at,deleted_at', where: x => x.eq('chat_id', id).order('id', { ascending: false }).limit(PAGE) }),
      B.rpc('my_friends'),
    ]).then(([info, msgs, fr]) => { if (U.alive(tok)) openChat(info, msgs.reverse(), fr, tok); })
      .catch(e => { if (U.alive(tok)) U.main.innerHTML = `<div class="container narrow">${U.errorHTML(e.message)}<p style="margin-top:12px"><a class="link" href="#/chats">Back to chats</a></p></div>`; });
  };

  function msgBody(m) {
    const pin = !m.deleted_at && parsePin(m.body);
    if (pin) {
      return `<a class="shared-place shared-pin" href="${esc(X.sharedPinLink(pin))}"><span class="pin-glyph" style="--pc:${X.PIN_COLOR[pin.color]}">${icon(X.PIN_ICON[pin.icon], 'icon-sm')}</span><span><strong>${esc(pin.label)}</strong><span class="small">Map pin · tap to open on the map</span></span></a>${pin.text ? `<div class="bubble-text">${esc(pin.text)}</div>` : ''}`;
    }
    const pm = m.body.match(/^\[place:(\d+)\]\s*([\s\S]*)$/);
    if (pm && !m.deleted_at && X.byId[+pm[1]]) {
      const p = X.byId[+pm[1]];
      return `<a class="shared-place" href="#/place/${p.id}"><img src="${p.photo}" alt=""><span><strong>${esc(p.name)}</strong><span class="small">${esc(X.CAT_LABEL[p.cat])} · ${p.walk} min walk</span></span></a>${pm[2] ? `<div class="bubble-text">${esc(pm[2])}</div>` : ''}`;
    }
    return `<div class="bubble-text">${esc(m.body)}</div>`;
  }

  function openChat(info, msgs, fr, tok) {
    const U = ui();
    const me = B.session.user.id;
    const members = Object.fromEntries(info.members.map(p => [p.id, p]));
    const blocked = new Set(fr.blocked.map(p => p.id));
    const other = info.kind === 'direct' ? info.members.find(p => p.id !== me) : null;
    const title = info.kind === 'direct' ? (other ? other.name : 'Chat') : info.name;
    const active = info.members.filter(p => !p.left);
    let oldest = msgs.length ? msgs[0].id : null;
    let newest = msgs.length ? msgs[msgs.length - 1].id : 0;
    const seen = new Set(msgs.map(m => m.id));
    U.title(title);

    U.main.innerHTML = `<div class="container narrow chat-page">
      <div class="card chat-card">
        <header class="chat-head">
          <a class="icon-btn sm" href="#/chats" aria-label="Back to chats">${icon('left')}</a>
          ${other ? face(other) : `<span class="face-stack">${active.filter(p => p.id !== me).slice(0, 2).map(face).join('')}</span>`}
          <div class="person-main"><strong>${esc(title)}</strong><span class="small muted">${other ? esc(handle(other)) : `${active.length} members`}</span></div>
          <button class="icon-btn sm" id="chatMenu" aria-label="Chat options">${icon('more')}</button>
        </header>
        <div class="chat-log" id="chatLog" role="log" aria-live="polite" aria-label="Messages">
          ${msgs.length >= PAGE ? '<button class="btn btn-ghost btn-sm older" id="older">Load older messages</button>' : ''}
          <div id="msgs"></div>
        </div>
        ${info.can_send ? `<form class="composer" id="composer" novalidate>
            <label class="sr-only" for="f-msg">Message</label>
            <textarea id="f-msg" rows="1" maxlength="1000" placeholder="Message${other ? ' ' + esc(other.name.split(' ')[0]) : ''}…" enterkeyhint="send"></textarea>
            <button class="btn btn-primary icon-only" type="submit" aria-label="Send">${icon('send')}</button>
          </form>`
          : `<div class="note" style="margin:12px">${icon('info')}<span>You can't reply here because you're no longer friends${other && blocked.has(other.id) ? ' (you blocked them)' : ''}.</span></div>`}
      </div></div>`;

    const log = $('#chatLog');
    const box = $('#msgs');
    const atBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    function render(list, mode) {
      let html = '', prev = null;
      list.forEach(m => {
        const mine = m.user_id === me;
        if (!m.user_id) { html += `<div class="sys-msg">${esc(m.body)} · ${esc(fmtWhen(m.created_at))}</div>`; prev = null; return; }
        const p = members[m.user_id] || { name: 'Former member', species: 'cat', equipped: [] };
        const startRun = !prev || prev.user_id !== m.user_id || new Date(m.created_at) - new Date(prev.created_at) > 5 * 60000;
        const hidden = !mine && blocked.has(m.user_id);
        html += `<div class="msg ${mine ? 'mine' : ''} ${startRun ? 'run-start' : ''}" data-mid="${m.id}">
          ${!mine ? `<span class="msg-face">${startRun ? face(p) : ''}</span>` : ''}
          <div class="msg-col">
            ${startRun && !mine && info.kind === 'group' ? `<span class="msg-name">${esc(p.name)}</span>` : ''}
            <div class="bubble ${m.deleted_at ? 'deleted' : ''}" title="${esc(new Date(m.created_at).toLocaleString('en-MY'))}">
              ${hidden ? '<div class="bubble-text">Message from someone you blocked.</div>' : msgBody(m)}
            </div>
            ${startRun ? `<span class="msg-time">${esc(fmtWhen(m.created_at))}</span>` : ''}
          </div>
          ${m.deleted_at || hidden ? '' : `<button class="icon-btn xs msg-more" data-msg="${m.id}" aria-label="Message options">${icon('more')}</button>`}
        </div>`;
        prev = m;
      });
      if (mode === 'prepend') box.insertAdjacentHTML('afterbegin', html); else box.insertAdjacentHTML('beforeend', html);
    }
    render(msgs);
    log.scrollTop = log.scrollHeight;
    let readTimer;
    const markRead = () => { clearTimeout(readTimer); readTimer = setTimeout(() => B.rpc('mark_chat_read', { p_chat: info.id }).then(refreshUnread).catch(() => {}), 800); };
    markRead();

    const addNew = list => {
      const fresh = list.filter(m => !seen.has(m.id));
      if (!fresh.length) return;
      fresh.forEach(m => { seen.add(m.id); newest = Math.max(newest, m.id); });
      const stick = atBottom() || fresh.some(m => m.user_id === me);
      render(fresh);
      if (stick) log.scrollTop = log.scrollHeight;
      if (!document.hidden) markRead();
    };
    const updated = m => {
      const el = box.querySelector(`[data-mid="${m.id}"] .bubble`);
      if (el && m.deleted_at) { el.classList.add('deleted'); el.innerHTML = msgBody(m); const more = el.closest('.msg').querySelector('.msg-more'); if (more) more.remove(); }
    };

    // live updates
    let channel = null, poll = null;
    if (B.realtime) {
      channel = B.sb.channel('chat-' + info.id)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `chat_id=eq.${info.id}` }, p => addNew([p.new]))
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `chat_id=eq.${info.id}` }, p => updated(p.new))
        .subscribe();
    }
    const pollOnce = async () => {
      try { addNew(await B.select('messages', { cols: 'id,chat_id,user_id,body,created_at,deleted_at', where: x => x.eq('chat_id', info.id).gt('id', newest).order('id').limit(100) })); }
      catch { /* try again */ }
    };
    poll = setInterval(() => { if (!document.hidden && U.alive(tok)) pollOnce(); }, B.realtime ? 20000 : 3000);
    U.onLeave = () => { clearInterval(poll); clearTimeout(readTimer); if (channel) B.sb.removeChannel(channel); };

    const older = $('#older');
    if (older) older.addEventListener('click', async () => {
      U.busy(older, true);
      try {
        const list = (await B.select('messages', { cols: 'id,chat_id,user_id,body,created_at,deleted_at', where: x => x.eq('chat_id', info.id).lt('id', oldest).order('id', { ascending: false }).limit(PAGE) })).reverse();
        const h = log.scrollHeight;
        list.forEach(m => seen.add(m.id));
        render(list, 'prepend');
        if (list.length) oldest = list[0].id;
        log.scrollTop = log.scrollHeight - h;
        if (list.length < PAGE) older.remove(); else U.busy(older, false);
      } catch (err) { U.busy(older, false); U.toast(err.message, { icon: 'info' }); }
    });

    const form = $('#composer');
    if (form) {
      const ta = $('#f-msg');
      const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 140) + 'px'; };
      ta.addEventListener('input', grow);
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const text = ta.value.trim();
        if (!text) return;
        const btn = form.querySelector('button'); btn.disabled = true;
        try { const m = await B.rpc('send_message', { p_chat: info.id, p_body: text }); ta.value = ''; grow(); addNew([m]); }
        catch (err) { U.toast(err.message, { icon: 'info' }); }
        finally { btn.disabled = false; ta.focus(); }
      });
      if (matchMedia('(pointer:fine)').matches) ta.focus();
    }

    // message options: copy, delete (own), report (others)
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-msg]');
      if (!b) return;
      const mid = +b.dataset.msg;
      const mine = b.closest('.msg').classList.contains('mine');
      const text = b.closest('.msg').querySelector('.bubble-text');
      U.openDialog(`<div class="dlg-body"><div class="dlg-head"><h2>Message</h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
        <div class="menu-list">
          ${text ? `<button class="btn btn-ghost" id="mCopy">${icon('copy')} Copy text</button>` : ''}
          ${mine ? `<button class="btn btn-ghost danger" id="mDel">${icon('trash')} Delete for everyone</button>`
            : `<form id="repForm" novalidate><div class="field" style="margin-top:0"><label for="f-rep">Report to the Explora team</label>
                <select id="f-rep" class="select"><option>Spam</option><option>Harassment or bullying</option><option>Hate speech</option><option>Scam or fraud</option><option>Something else</option></select></div>
                <button class="btn btn-secondary btn-sm" style="margin-top:10px" type="submit">${icon('flag', 'icon-sm')} Report message</button></form>`}
        </div></div>`, d => {
        const c = d.querySelector('#mCopy');
        if (c) c.addEventListener('click', () => { navigator.clipboard && navigator.clipboard.writeText(text.textContent); U.closeDialog(); U.toast('Copied', { icon: 'check' }); });
        const del = d.querySelector('#mDel');
        if (del) del.addEventListener('click', async () => {
          U.busy(del, true);
          try { await B.rpc('delete_message', { p_id: mid }); U.closeDialog(); updated({ id: mid, deleted_at: new Date().toISOString(), body: 'This message was deleted.' }); }
          catch (err) { U.busy(del, false); U.toast(err.message, { icon: 'info' }); }
        });
        const rf = d.querySelector('#repForm');
        if (rf) rf.addEventListener('submit', async ev => {
          ev.preventDefault();
          const btn = rf.querySelector('button'); U.busy(btn, true);
          try { await B.rpc('report_message', { p_id: mid, p_reason: rf.querySelector('#f-rep').value }); U.closeDialog(); U.toast('Reported. Thanks for keeping Explora friendly.', { icon: 'check' }); }
          catch (err) { U.busy(btn, false); U.toast(err.message, { icon: 'info' }); }
        });
      });
    });

    // chat options
    $('#chatMenu').addEventListener('click', () => {
      U.openDialog(`<div class="dlg-body"><div class="dlg-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
        ${info.kind === 'group' ? `<h3 class="h4">Members (${active.length})</h3>
          <div class="list-card members">${active.map(p => `<div class="list-row">${person(p, p.role === 'owner' ? '<span class="badge badge-muted" style="margin-top:4px">Owner</span>' : '')}</div>`).join('')}</div>
          <div class="menu-list" style="margin-top:12px">
            <button class="btn btn-ghost" id="gAdd">${icon('userPlus')} Add friends</button>
            <form id="gRename" class="inline-form" novalidate><label class="sr-only" for="f-rn">Group name</label><input id="f-rn" maxlength="40" value="${esc(info.name)}"><button class="btn btn-secondary btn-sm" type="submit">Rename</button></form>
            <button class="btn btn-ghost danger" id="gLeave">${icon('logout')} Leave group</button>
          </div>`
        : `<div class="menu-list">${other ? `<a class="btn btn-ghost" href="#/friends">${icon('users')} Friends list</a>
            <button class="btn btn-ghost danger" id="dBlock">${icon('block')} Block ${esc(other.name)}</button>` : ''}</div>`}
      </div>`, d => {
        const add = d.querySelector('#gAdd');
        if (add) add.addEventListener('click', () => pickFriends('Add to group', active.map(p => p.id), false, async ids => {
          await B.rpc('add_chat_members', { p_chat: info.id, p_members: ids });
          U.toast('Added', { icon: 'check' }); U.rerender();
        }));
        const rn = d.querySelector('#gRename');
        if (rn) rn.addEventListener('submit', ev => { ev.preventDefault(); act(rn.querySelector('button'), () => B.rpc('rename_chat', { p_chat: info.id, p_name: rn.querySelector('#f-rn').value }), () => U.closeDialog()); });
        const lv = d.querySelector('#gLeave');
        if (lv) lv.addEventListener('click', async () => {
          U.busy(lv, true);
          try { await B.rpc('leave_chat', { p_chat: info.id }); U.closeDialog(); U.toast('You left the group', { icon: 'check' }); location.hash = '#/chats'; }
          catch (err) { U.busy(lv, false); U.toast(err.message, { icon: 'info' }); }
        });
        const bl = d.querySelector('#dBlock');
        if (bl) bl.addEventListener('click', () => act(bl, () => B.rpc('block_user', { p_user: other.id }), () => { U.closeDialog(); U.toast(`${other.name} is blocked`, { icon: 'check' }); }));
      });
    });
  }

  // ==================================================================
  // Share a place or a map pin to a chat
  // ==================================================================
  // Pins travel as "[pin:lat,lng,icon,colour,label] optional message". The
  // label is URI-encoded so it can't break the format; the private note is
  // never sent.
  const PIN_RE = /^\[pin:(-?\d{1,3}\.\d{1,7}),(-?\d{1,3}\.\d{1,7}),([a-z]{1,10}),([a-z]{1,10}),([^\]\s]{1,200})\]/;
  function safeLabel(enc) { try { return decodeURIComponent(enc).slice(0, 40); } catch { return 'Map pin'; } }
  function parsePin(body) {
    const m = String(body).match(PIN_RE);
    if (!m) return null;
    const lat = +m[1], lng = +m[2];
    if (lat < 2.9 || lat > 3.25 || lng < 101.45 || lng > 101.75) return null;
    return { lat, lng, icon: X.PIN_ICON[m[3]] ? m[3] : 'star', color: X.PIN_COLOR[m[4]] ? m[4] : 'orange', label: safeLabel(m[5]) || 'Map pin', text: body.slice(m[0].length).trim() };
  }
  const pinBody = (pin, text) => `[pin:${(+pin.lat).toFixed(6)},${(+pin.lng).toFixed(6)},${pin.icon || 'star'},${pin.color || 'orange'},${encodeURIComponent(String(pin.label).slice(0, 40))}] ${text}`.trim();

  function sharePlace(placeId) {
    const p = X.byId[placeId];
    shareDialog(p.name, '/place/' + placeId, text => `[place:${placeId}] ${text}`.trim(), 'Lunch here at 1?');
  }
  function sharePin(pin) {
    shareDialog(pin.label, '/map', text => pinBody(pin, text), 'Meet here?');
  }
  async function shareDialog(name, backPath, makeBody, hint) {
    const U = ui();
    if (!X.store.user() || !B.configured) { U.go(`#/signin?next=${encodeURIComponent(backPath)}`); return; }
    let chats;
    try { chats = await B.rpc('my_chats'); } catch (err) { U.toast(err.message, { icon: 'info' }); return; }
    U.openDialog(`<form class="dlg-body" id="shareForm" novalidate>
      <div class="dlg-head"><h2>Send ${esc(name)}</h2><button class="icon-btn" type="button" data-close aria-label="Close">${icon('x')}</button></div>
      ${chats.length ? '<p class="small muted" style="margin:0 0 6px">Choose a friend or group chat.</p>' : ''}
      ${chats.length ? `<div class="pick-list">${chats.map((c, i) => `<label class="pick">${chatAvatar(c)}<span><strong>${esc(chatName(c))}</strong></span><input type="radio" name="chat" value="${c.id}" ${i ? '' : 'checked'}></label>`).join('')}</div>
        <div class="field"><label for="f-sh">Add a message <span class="muted">(optional)</span></label><input id="f-sh" maxlength="300" placeholder="${esc(hint)}"></div>
        <div class="form-error" role="alert" tabindex="-1" hidden></div>
        <div class="dlg-actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">${icon('send')} Send</button></div>`
        : `<p class="muted">You have no chats yet. Add a friend first.</p><div class="dlg-actions"><a class="btn btn-primary" href="#/friends">Find friends</a></div>`}
    </form>`, d => {
      const f = d.querySelector('#shareForm');
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const chat = f.querySelector('input[name="chat"]:checked');
        if (!chat) return;
        const btn = f.querySelector('button[type="submit"]'); U.busy(btn, true, 'Sending…');
        try {
          await B.rpc('send_message', { p_chat: chat.value, p_body: makeBody(f.querySelector('#f-sh').value.trim()) });
          const c = chats.find(x => x.id === chat.value);
          U.closeDialog();
          U.toast(`Sent to ${c ? chatName(c) : 'the chat'}`, { icon: 'check', link: { label: 'Open chat', href: '#/chat/' + chat.value } });
        } catch (err) { U.busy(btn, false); U.formError(f, err.message); }
      });
    });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-share-place]');
    if (b) sharePlace(+b.dataset.sharePlace);
  });

  X.social = { refreshUnread, startUnread, sharePin, parsePin };
})();
