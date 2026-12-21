// Browser test for the vendor / notification / map update against the local mock
// Supabase (node mock-supabase.mjs): vendor sign-up, deal review, admin
// notification badges, sending a personal pin to a chat, the Sunway-only map.
import { launch } from './cdp.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const B = 'http://127.0.0.1:8780/';
const RUN = Date.now().toString(36).slice(-5);
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra !== '' ? '  ' + extra : ''}`); };
const sql = async (q, params) => (await fetch(B + '__test/sql', { method: 'POST', body: JSON.stringify({ sql: q, params }) })).json();

const c = await launch(9344);
await c.viewport(1366, 900);
const js = s => JSON.stringify(s);
const go = async (h, wait = 900) => { await c.eval(`location.hash=${js(h)}`); await c.sleep(wait); };
const waitFor = async (expr, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await c.eval(`try { return !!(${expr}) } catch { return false }`)) return true; await c.sleep(150); } return false; };
const click = async sel => { await waitFor(`document.querySelector(${js(sel)})`); return c.click(sel); };
const text = sel => c.eval(`return (document.querySelector(${js(sel)})?.textContent || '').replace(/\\s+/g,' ').trim()`);
const fill = (sel, v) => c.eval(`const e=document.querySelector(${js(sel)}); e.value=${js(v)}; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); return true`);
const submit = sel => c.eval(`document.querySelector(${js(sel)}).requestSubmit(); return true`);
async function signUp(name, email, pw, as = '') {
  await go('#/signup' + (as ? '?as=' + as : ''));
  await fill('#f-name', name); await fill('#f-email', email); await fill('#f-pw', pw);
  await submit('#authForm');
  return waitFor(`X.store.user() && X.store.user().email === ${js(email)}`);
}
async function signIn(email, pw, hash = '#/') {
  await go('#/signin?next=' + encodeURIComponent(hash.slice(1)));
  await fill('#f-email', email); await fill('#f-pw', pw);
  await submit('#authForm');
  return waitFor(`X.backend.profile && X.backend.profile.email === ${js(email)} && location.hash === ${js(hash.startsWith('#') ? hash : '#' + hash)}`);
}
const signOut = async () => { await c.eval(`await X.backend.signOut(); return true`); await c.sleep(400); };
const E = n => `${n}.${RUN}@explora.test`;
async function setFile(sel, file) {
  const doc = await c.send('DOM.getDocument', { depth: -1 });
  const q = await c.send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: sel });
  await c.send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [file] });
  await c.sleep(200);
}

await c.goto(B); await c.sleep(1500);

// ====================================================================
// Map: Sunway only, four live hubs, others "coming soon"
// ====================================================================
await go('#/map', 2500);
check('map: detailed OpenStreetMap layer loaded', await waitFor(`document.querySelector('.map-svg .bld') && document.querySelector('.map-svg .bld').getAttribute('d').length > 10000`));
check('map: four live hubs outlined', await c.eval(`return ['pyramid','square','geo','monash'].every(h => document.querySelector('.map-svg .hub-' + h))`));
check('map: hub name tags drawn', await c.eval(`return document.querySelectorAll('.map-svg .hub-tag').length === 4`));
check('map: coming-soon places drawn grey', await c.eval(`return document.querySelectorAll('.map-svg .pin.soon').length > 20`));
check('map: credits OpenStreetMap', await c.eval(`return !!document.querySelector('.map-credit[href*="openstreetmap.org/copyright"]')`));
const vb0 = await c.eval(`return document.querySelector('.map-svg').getAttribute('viewBox').split(' ').map(Number)`);
await c.eval(`for (let i = 0; i < 12; i++) document.querySelector('[data-z="out"]').click(); return 1`); await c.sleep(300);
const vb1 = await c.eval(`return document.querySelector('.map-svg').getAttribute('viewBox').split(' ').map(Number)`);
check('map: zooming out stops at the Sunway area', vb1[2] < 520, vb1.join(' '));
// drag far away: the view stays on Sunway
await c.eval(`const s = document.querySelector('.map-svg'); const r = s.getBoundingClientRect();
  const ev = (t, x, y) => s.dispatchEvent(new PointerEvent(t, { pointerId: 7, clientX: x, clientY: y, bubbles: true }));
  ev('pointerdown', r.left + 100, r.top + 100); for (let i = 1; i <= 20; i++) ev('pointermove', r.left + 100 + i * 60, r.top + 100 + i * 40); ev('pointerup', r.left + 1300, r.top + 900); return 1`);
await c.sleep(300);
const vb2 = await c.eval(`return document.querySelector('.map-svg').getAttribute('viewBox').split(' ').map(Number)`);
const Z = await c.eval(`const a = X.MAP.proj(X.HUB_BOUNDS.n, X.HUB_BOUNDS.w), b = X.MAP.proj(X.HUB_BOUNDS.s, X.HUB_BOUNDS.e); return [a.x, a.y, b.x, b.y]`);
check('map: panning stays on the Sunway area', vb2[0] >= Z[0] - 40 && vb2[1] >= Z[1] - 40, vb2.join(' '));
check('places: a Pyramid shop is live', await c.eval(`const p = X.places.find(p => p.name === 'Din Tai Fung'); return p.hub === 'pyramid' && !p.soon && p.area === 'Sunway Pyramid'`));
check('places: Sunway Square shops sit at the real mall', await c.eval(`const p = X.places.find(p => p.area === 'Sunway Square Mall'); return Math.abs(p.lat - X.HUB.square.lat) < 1e-6`));
const soonId = await c.eval(`return X.places.find(p => p.soon && X.MAP.inBounds(p.lat, p.lng)).id`);
await c.eval(`document.querySelector('[data-z="home"]').click(); return 1`);
await go('#/map?focus=' + soonId, 1500);
check('map: a coming-soon place says so', await waitFor(`document.querySelector('#mapPreview .soon-note')?.textContent.includes('Coming soon')`));
await go('#/place/' + soonId, 800);
check('place page: coming-soon banner', await waitFor(`document.querySelector('.soon-banner')`));
await go('#/explore', 1200);
check('explore: live places listed first', await c.eval(`const r = X.results(); const i = r.findIndex(p => p.soon); return i > 50 && r.slice(i).every(p => p.soon)`));
check('explore: cards for live places have no soon badge', await c.eval(`return !document.querySelector('.pcard:first-child .badge-soon')`));
check('deals: no deals at coming-soon places', await c.eval(`return X.offers.every(o => !o.place || !o.place.soon)`));

// ====================================================================
// Vendor sign-up from the sign-in page
// ====================================================================
await go('#/signin', 600);
check('sign-in page links to vendor registration', await c.eval(`return !!document.querySelector('.auth a[href^="#/signup?as=vendor"]')`));
await go('#/merchant', 600);
check('vendor landing for visitors', await waitFor(`document.querySelector('.vendor-steps') && document.querySelector('.vendor-cta a[href^="#/signup?as=vendor"]')`));
await go('#/', 800);
check('home has a Become a vendor band', await c.eval(`return !!document.querySelector('.vendor-band a[href="#/merchant"]')`));
await go('#/signup?as=vendor&next=%2Fmerchant', 600);
check('sign-up: vendor option preselected', await c.eval(`return document.querySelector('input[name="as"][value="vendor"]').checked && !document.querySelector('.vendor-hint').hidden`));
await fill('#f-name', 'Vic Vendor'); await fill('#f-email', E('vendor')); await fill('#f-pw', 'vendorpass1');
await submit('#authForm');
check('vendor sign-up lands on the store form', await waitFor(`location.hash === '#/merchant' && document.querySelector('#applyForm')`));
check('store form: areas are the four hubs + waitlist', await c.eval(`const o = [...document.querySelectorAll('#f-zone option')].map(o => o.value); return o.length === 5 && o.includes('Sunway Pyramid') && o.includes('Monash University Malaysia') && o.includes('Bandar Sunway')`));
check('store form: directory only lists live places', await c.eval(`const opts = [...document.querySelectorAll('#placeList option')].map(o => o.value); return opts.length > 50 && opts.every(v => X.places.some(p => !p.soon && v === p.name + ' · ' + p.area))`));
// a Pyramid shop no other vendor manages yet (one vendor account per place)
const taken = (await sql(`select place_id from public.merchants where place_id is not null`)).map(r => r.place_id);
const shop = await c.eval(`const p = X.places.find(p => p.hub === 'pyramid' && !p.approx && !${js(taken)}.includes(p.id)); return p.name + ' · ' + p.area`);
await fill('#f-place', shop);
await fill('#f-name', 'Vic Burgers ' + RUN); await fill('#f-cname', 'Vic'); await fill('#f-phone', '+60 12-555 0101');
check('store form: picking a place fills the hub area', await c.eval(`return document.querySelector('#f-zone').value === 'Sunway Pyramid'`));
await submit('#applyForm');
check('vendor application sent', await waitFor(`document.querySelector('main')?.textContent.includes('under review')`));
await signOut();

// ====================================================================
// Admin: notification badges, approve the vendor
// ====================================================================
await signUp('Adam Admin', E('admin'), 'adminpass1');
await sql(`update public.profiles set role = 'admin' where email = $1`, [E('admin')]);
await c.eval(`await X.backend.refreshProfile(); return 1`); await c.sleep(300);
await c.eval(`await X.adminNotify.start(); return 1`);
check('admin: bell appears with a count', await waitFor(`!document.querySelector('#adminBtn').hidden && +document.querySelector('#adminCount').textContent >= 1`));
const before = await c.eval(`return X.adminNotify.counts.merchants`);
check('admin: vendor application counted', before >= 1);
await c.eval(`document.querySelector('#acctBtn').click(); return 1`);
check('admin: account menu Admin link has the count', await waitFor(`!document.querySelector('#acctMenu .menu-admin .count-pill').hidden`));
await c.eval(`document.body.click(); return 1`);
await go('#/admin?tab=merchants', 1500);
check('admin: Vendors tab badge', await waitFor(`document.querySelector('nav [href="#/admin?tab=merchants"] .count-pill:not([hidden])')`));
check('admin: summary line names vendor applications', await waitFor(`document.querySelector('.admin-summary')?.textContent.includes('vendor application')`));
await c.eval(`[...document.querySelectorAll('#aBody .order-row')].find(r => r.textContent.includes('Vic Burgers ${RUN}')).querySelector('[data-m-approve]').click(); return 1`);
check('admin: vendor approved', await waitFor(`X.adminNotify.counts && X.adminNotify.counts.merchants === ${before - 1}`));
await signOut();
check('signed out: bell hidden', await waitFor(`document.querySelector('#adminBtn').hidden`));

// ====================================================================
// Vendor creates a deal; admin rejects, vendor fixes it, admin approves
// ====================================================================
await signIn(E('vendor'), 'vendorpass1', '#/merchant?tab=deals');
check('vendor: dashboard', await waitFor(`document.querySelector('[data-deal-new]')`));
await click('[data-deal-new]');
check('deal form explains the review', await waitFor(`document.querySelector('#dealForm')?.textContent.includes('checks new deals')`));
await fill('#f-title', 'RM9 burger set ' + RUN); await fill('#f-price', '9'); await fill('#f-coins', '10');
await submit('#dealForm');
check('vendor: deal waiting for review', await waitFor(`document.querySelector('#mBody')?.textContent.includes('Waiting for review')`));
await signOut();

await signIn(E('admin'), 'adminpass1');
check('admin: deal shows in the bell count', await waitFor(`X.adminNotify.counts && X.adminNotify.counts.deals >= 1`));
await go('#/admin?tab=deals', 1500);
await c.eval(`const card = [...document.querySelectorAll('.deal-review')].find(r => r.textContent.includes('RM9 burger set ${RUN}')); card.querySelector('[data-deal-no]').click(); return 1`);
await waitFor(`document.querySelector('#dRej')`);
await c.eval(`document.querySelector('#dRej [data-reason]').click(); return 1`);
await submit('#dRej');
check('admin: deal rejected', await waitFor(`!document.querySelector('dialog[open] #dRej') && ![...document.querySelectorAll('.deal-review')].some(r => r.textContent.includes('RM9 burger set ${RUN}'))`));
await signOut();

await signIn(E('vendor'), 'vendorpass1', '#/merchant?tab=deals');
check('vendor: sees the rejection note', await waitFor(`document.querySelector('#mBody')?.textContent.includes('Add the usual price')`));
await c.eval(`[...document.querySelectorAll('[data-deal-edit]')].find(b => b.textContent.includes('resend')).click(); return 1`);
await waitFor(`document.querySelector('#dealForm')`);
await fill('#f-orig', '14');
await submit('#dealForm');
check('vendor: resent for review', await waitFor(`document.querySelector('#mBody')?.textContent.includes('Waiting for review') && !document.querySelector('#mBody').textContent.includes('Add the usual price')`));
await signOut();

await signIn(E('admin'), 'adminpass1');
await go('#/admin?tab=deals', 1500);
await c.eval(`[...document.querySelectorAll('.deal-review')].find(r => r.textContent.includes('RM9 burger set ${RUN}')).querySelector('[data-deal-ok]').click(); return 1`);
check('admin: deal approved', await waitFor(`![...document.querySelectorAll('.deal-review')].some(r => r.textContent.includes('RM9 burger set ${RUN}'))`));
await signOut();
await c.eval(`await X.backend.loadPublic(); return 1`);
const dealId = await c.eval(`return (X.offers.find(o => o.title === 'RM9 burger set ${RUN}') || {}).id || null`);
check('approved deal is public, on the Pyramid place', !!dealId && await c.eval(`return X.offers.find(o => o.id === ${js(dealId)}).place.hub === 'pyramid'`));

// ====================================================================
// Student buys; admin gets notified
// ====================================================================
await signUp('Sue Student', E('sue'), 'studentpass1');
await go('#/deal/' + dealId, 1200);
await click('[data-action="buy"]');
await click('#confirmBuy');
check('student: checkout opened', await waitFor(`location.hash.startsWith('#/checkout/') && document.querySelector('#proofForm')`));
const RECEIPT = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), 'web/assets/photos/latte.jpg');
await setFile('#f-file', RECEIPT);
await submit('#proofForm');
check('student: receipt submitted', await waitFor(`document.querySelector('.page-head .status')?.textContent === 'Pending verification'`));
await signOut();

await signIn(E('admin'), 'adminpass1');
check('admin: payment to verify is counted', await waitFor(`X.adminNotify.counts && X.adminNotify.counts.payments >= 1 && !document.querySelector('#adminCount').hidden`));
// a new receipt arrives while the admin is looking: the next check shows an alert
const p0 = await c.eval(`return X.adminNotify.counts.payments`);
await sql(`insert into public.payment_orders (user_id, order_type, reference_id, item_label, merchant_name, payment_ref_code, amount_rm, status, submitted_at)
  select user_id, order_type, reference_id, item_label, merchant_name, 'EXP-T${RUN}', 12.5, 'pending_verification', now()
    from public.payment_orders where status = 'pending_verification' limit 1`);
await c.eval(`await X.adminNotify.refresh(); return 1`);
check('admin: "new payment to verify" alert with a Review link', await waitFor(`[...document.querySelectorAll('.toast')].some(t => t.textContent.includes('New payment to verify') && t.querySelector('a[href^="#/admin?tab=queue&order="]'))`));
check('admin: count went up by one', await c.eval(`return X.adminNotify.counts.payments === ${p0 + 1}`));
await c.shot('v-admin-bell');
await signOut();

// ====================================================================
// Personal pin -> chat -> friend opens it on the map and saves it
// ====================================================================
await signUp('Pat Pinner', E('pat'), 'patpass123');
const patId = await c.eval(`return X.backend.session.user.id`);
await signOut();
await signUp('Quinn Friend', E('quinn'), 'quinnpass1');
const quinnId = await c.eval(`return X.backend.session.user.id`);
await signOut();
await sql(`insert into public.friendships (requester, addressee, status, responded_at) values ($1, $2, 'accepted', now())`, [patId, quinnId]);
await sql(`with ch as (insert into public.chats (kind, name, created_by) values ('group', 'Lunch crew ${RUN}', $1) returning id)
  insert into public.chat_members (chat_id, user_id, role) select id, $1, 'owner' from ch union all select id, $2, 'member' from ch`, [patId, quinnId]);
await signIn(E('pat'), 'patpass123', '#/map');
await c.eval(`await X.pins.save({ lat: 3.06505, lng: 101.60412, label: 'Study corner ${RUN}', note: 'secret note', icon: 'study', color: 'green' }); return 1`);
await go('#/map', 1500);
await c.eval(`X.pinsUI.host.focus(X.pins.items.find(p => p.label === 'Study corner ${RUN}')); return 1`);
check('pin preview has Send to a chat', await waitFor(`document.querySelector('#mapPreview [data-pin-share]')`));
await click('#mapPreview [data-pin-share]');
check('share dialog lists the group chat', await waitFor(`document.querySelector('dialog[open] #shareForm')?.textContent.includes('Lunch crew ${RUN}')`));
await c.eval(`const r = [...document.querySelectorAll('dialog[open] .pick')].find(l => l.textContent.includes('Lunch crew ${RUN}')).querySelector('input'); r.checked = true; return 1`);
await fill('#f-sh', 'Meet here at 3?');
await submit('#shareForm');
check('pin sent: toast offers to open the chat', await waitFor(`[...document.querySelectorAll('.toast')].some(t => t.textContent.includes('Sent to Lunch crew') && t.querySelector('a[href^="#/chat/"]'))`));
const body = (await sql(`select body from public.messages where user_id = $1 order by id desc limit 1`, [patId]))[0].body;
check('message carries the pin, not the private note', body.startsWith('[pin:3.065050,101.604120,study,green,Study%20corner') && body.endsWith('Meet here at 3?') && !body.includes('secret'), body);
// "My pins" list also offers sending
await go('#/map', 1200);
await c.eval(`document.querySelector('[data-action="my-pins"]').click(); return 1`);
check('My pins list has a send button', await waitFor(`document.querySelector('dialog[open] [data-pin-share]')`));
await c.eval(`document.querySelector('dialog[open] [data-close]').click(); return 1`);
await signOut();

await signIn(E('quinn'), 'quinnpass1', '#/chats');
check('friend: chat list previews the pin', await waitFor(`document.querySelector('main')?.textContent.includes('📌 Study corner ${RUN}')`));
const chatId = (await sql(`select chat_id from public.chat_members where user_id = $1`, [quinnId]))[0].chat_id;
await go('#/chat/' + chatId, 1500);
check('friend: pin shows as a card', await waitFor(`document.querySelector('.msg:not(.mine) .shared-pin')?.textContent.includes('Study corner ${RUN}')`));
check('friend: message text under the card', await c.eval(`return document.querySelector('.msg:not(.mine) .bubble-text')?.textContent === 'Meet here at 3?'`));
await c.shot('v-chat-pin');
await c.eval(`document.querySelector('.msg:not(.mine) .shared-pin').click(); return 1`);
check('friend: opens the map on the shared pin', await waitFor(`location.hash.startsWith('#/map?at=3.065050,101.604120') && document.querySelector('#mapPreview')?.textContent.includes('Shared pin')`));
check('friend: shared pin drawn on the map', await waitFor(`document.querySelector('.map-svg .upin.shared')`));
await c.shot('v-map-shared');
await click('[data-action="save-shared"]');
await waitFor(`document.querySelector('#pinForm')`);
check('save form is prefilled', await c.eval(`return document.querySelector('#f-pl').value === 'Study corner ${RUN}' && document.querySelector('input[name="pi"]:checked').value === 'study'`));
await submit('#pinForm');
check('friend: pin saved to their own pins', await waitFor(`X.pins.items.some(p => p.label === 'Study corner ${RUN}') && !document.querySelector('.map-svg .upin.shared')`));
const rows = await sql(`select user_id from public.user_pins where label = $1`, ['Study corner ' + RUN]);
check('each person owns their own copy', rows.length === 2);
// a hand-made link with junk is ignored
await go('#/map?at=99,999&label=x', 1200);
check('bad shared-pin link is ignored', await c.eval(`return !document.querySelector('.map-svg .upin.shared')`));
await signOut();

// phone layout
await c.viewport(390, 844, true);
await go('#/map', 1800);
check('phone: map fits, no sideways scroll', await c.eval(`return document.documentElement.scrollWidth <= innerWidth`));
await c.shot('v-map-phone');

const errs = c.errors.filter(e => !/Failed to load resource/.test(e));
check('no JS errors', !errs.length, errs.join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
c.close();
process.exit(fail ? 1 : 0);
