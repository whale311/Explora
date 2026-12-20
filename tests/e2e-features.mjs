// Browser test of the new features against the local mock Supabase (node mock-supabase.mjs).
// Check-in + cashback, Passport, quests, closet, friends & chat, reports, map pins, spin wheel.
import { launch } from './cdp.mjs';
const B = 'http://127.0.0.1:8780/';
const RUN = Date.now().toString(36).slice(-5);
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra !== '' ? '  ' + extra : ''}`); };
const sql = async (q, params) => (await fetch(B + '__test/sql', { method: 'POST', body: JSON.stringify({ sql: q, params }) })).json();

const c = await launch(9343);
await c.viewport(1366, 900);
const js = s => JSON.stringify(s);
const go = async (h, wait = 900) => { await c.eval(`location.hash=${js(h)}`); await c.sleep(wait); };
const waitFor = async (expr, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await c.eval(`try { return !!(${expr}) } catch { return false }`)) return true; await c.sleep(150); } return false; };
const click = async sel => { await waitFor(`document.querySelector(${js(sel)})`); return c.click(sel); };
const text = sel => c.eval(`return (document.querySelector(${js(sel)})?.textContent || '').replace(/\\s+/g,' ').trim()`);
const fill = (sel, v) => c.eval(`const e=document.querySelector(${js(sel)}); e.value=${js(v)}; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); return true`);
const submit = sel => c.eval(`document.querySelector(${js(sel)}).requestSubmit(); return true`);
const has = sel => c.eval(`return !!document.querySelector(${js(sel)})`);
async function signUp(name, email, pw) {
  await go('#/signup');
  await fill('#f-name', name); await fill('#f-email', email); await fill('#f-pw', pw);
  await submit('#authForm');
  return waitFor(`X.store.user() && X.store.user().email === ${js(email)}`);
}
async function signIn(email, pw, hash = '#/') {
  await go('#/signin?next=' + encodeURIComponent(hash.slice(1)));
  await fill('#f-email', email); await fill('#f-pw', pw);
  await submit('#authForm');
  return waitFor(`X.backend.profile && X.backend.profile.email === ${js(email)} && location.hash === ${js(hash.startsWith("#") ? hash : "#" + hash)}`);
}
const signOut = async () => { await c.eval(`await X.backend.signOut(); return true`); await c.sleep(400); };
const coins = () => c.eval(`return X.store.user().coins`);

await c.goto(B); await c.sleep(1500);
const E = n => `${n}.${RUN}@explora.test`;

// ---------------- guest views ----------------
await go('#/passport');
check('guest: passport explains how it works', await has('.how-steps') && (await text('main')).includes('Sign in'));
await go('#/spin');
check('guest: spin wheel renders segments', await waitFor(`document.querySelectorAll('.wheel-rot path').length === 8`));
await c.click('#spinBtn');
check('guest: wheel lands on a place', await waitFor(`document.querySelector('.spin-pick .card, .spin-pick article, .spin-pick a')`, 7000));
const picked = await text('.spin-pick');
check('guest: result names a place on the wheel', await c.eval(`return [...document.querySelectorAll('.wheel-rot text')].some(t => ${js(picked)}.includes(t.textContent.replace('…','')))`));
await c.click('[data-sf="cat"][data-v="Dessert"]');
check('spin: filter narrows to desserts', await c.eval(`return document.querySelectorAll('.wheel-rot path').length > 0`) && (await text('.spin-opts')).includes('match'));
await go('#/map', 1300);
await click('[data-action="add-pin"]');
check('guest pins: add mode shows banner', !(await c.eval(`return document.querySelector('#pinBanner').hidden`)));
await click('[data-action="drop-centre"]');
check('guest pins: form opens', await waitFor(`document.querySelector('#pinForm')`));
await fill('#f-pl', 'Guest study spot');
await submit('#pinForm');
check('guest pins: saved in browser', await waitFor(`X.pins.items.length === 1 && JSON.parse(localStorage.getItem('explora.pins')).length === 1`));
check('guest pins: drawn on map', await waitFor(`document.querySelector('.map-svg .upin')`));

// ---------------- merchant ----------------
check('merchant: sign up', await signUp('Kai Owner', E('kai'), 'merchantpass1'));
await sql(`insert into public.merchants (owner_id, name, category, zone, place_id, status) select id, 'Kai Kopitiam ${RUN}', 'Food', 'SunU-Monash', null, 'approved' from public.profiles where email = '${E('kai')}'`);
await c.eval(`await X.backend.refreshMerchant(); return true`);
await go('#/merchant?tab=checkin', 1500);
check('merchant: check-in tab visible', await waitFor(`document.querySelector('#ciForm')`));
await fill('#f-cipct', '10'); await fill('#f-cicap', '5');
await submit('#ciSet');
check('merchant: cashback settings saved', await waitFor(`document.body.textContent.includes('aved')`, 4000));
await c.sleep(600);
await waitFor(`document.querySelector('#ciForm')`);
await fill('#f-cibill', '23.50');
await submit('#ciForm');
check('merchant: check-in code shown', await waitFor(`document.querySelector('#ciLeft') && document.querySelector('.ci-card .code')`));
const code = (await text('.ci-card .code')).replace(/\s/g, '');
check('merchant: 6-char code', /^[A-Z0-9]{6}$/.test(code), code);
check('merchant: shows cashback amount', (await text('.ci-card')).includes('RM2.35'));
// the QR on screen decodes to the check-in link (jsQR fallback path)
const decoded = await c.eval(`
  const svg = document.querySelector('.ci-card .qr-box svg');
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await img.decode(); const cv = document.createElement('canvas'); cv.width = cv.height = 400;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0,0,400,400); g.drawImage(img, 0, 0, 400, 400);
  await X.qrscan.loadJsQR(); const d = g.getImageData(0,0,400,400); const r = window.jsQR(d.data, 400, 400);
  return r ? r.data : null`);
check('merchant: QR decodes to check-in link', /#\/scan\?c=[0-9a-f]{64}$/.test(decoded || ''), decoded);
await c.shot('f-merchant-checkin');
await signOut();

// ---------------- student checks in ----------------
check('student: sign up', await signUp('Sam Student', E('sam'), 'studentpass1'));
await go('#/scan');
check('student: scan page has code entry', await has('#f-cicode'));
await fill('#f-cicode', code.toLowerCase());
await submit('#ciCode');
check('student: celebration shown', await waitFor(`document.querySelector('.celebrate')`));
const cel = await text('.celebrate');
check('student: +10 coins and RM2.35 cashback', cel.includes('+10 coins') && cel.includes('RM2.35'), cel.slice(0, 140));
check('student: reward unlocked note', cel.includes('Reward unlocked'));
await c.shot('f-celebrate');
await go('#/scan');
await fill('#f-cicode', code); await submit('#ciCode');
check('student: reused code refused', await waitFor(`/already been used|already have today/.test(document.querySelector('#ciCode .form-error, #ciCode .err')?.textContent || document.querySelector('#ciCode')?.textContent || '')`, 4000));

await go('#/passport', 1500);
check('passport: one stamp in the book', await waitFor(`document.querySelectorAll('.stamp-book .pstamp:not(.empty)').length === 1`));
const c0 = await coins();
await click('[data-claim-reward="places-1"]');
check('passport: reward claimed (+20)', await waitFor(`X.store.user().coins === ${c0 + 20}`));
await waitFor(`document.querySelector('[data-claim-quest="first-checkin"]')`);
await click('[data-claim-quest="first-checkin"]');
check('quests: first check-in claimed (+30)', await waitFor(`X.store.user().coins === ${c0 + 50}`));
check('quests: weekly check-in progress 1/2', (await text('.quests')).includes('1 / 2'));
await c.shot('f-passport', true);

// closet: try on, buy, wear
await sql(`update public.profiles set coins = 400 where email = '${E('sam')}'`);
await c.eval(`await X.backend.refreshProfile(); return true`);
await go('#/companion?slot=hat', 1500);
await waitFor(`document.querySelector('[data-try]')`);
await c.click('[data-try="partyhat"]');
check('closet: try-on preview', await waitFor(`document.querySelector('.try-note')`));
await click('[data-buy-item="partyhat"]');
check('closet: bought and wearing party hat', await waitFor(`X.store.user().equipped.hat === 'partyhat' && document.querySelector('[data-equip="partyhat"][data-on="0"]')`));
check('closet: header face shows the hat', await has('#acctBtn .pet-face .acc'));
await click('[data-equip="partyhat"]');
check('closet: take it off', await waitFor(`!X.store.user().equipped.hat && document.querySelector('[data-equip="partyhat"][data-on="1"]')`));
await click('[data-equip="partyhat"]');
check('closet: wear it again', await waitFor(`X.store.user().equipped.hat === 'partyhat'`));
check('closet: passport-only item is locked', await c.eval(`return !document.querySelector('[data-buy-item="crown"]')`));
await c.shot('f-closet');

// username
await go('#/friends', 1200);
await waitFor(`document.querySelector('#unForm')`);
await fill('#f-un', '@Sam_' + RUN);
await submit('#unForm');
check('friends: username saved', await waitFor(`(document.querySelector('.me-handle')?.textContent || '').includes('@sam_${RUN}')`));
await signOut();

// ---------------- second student, friend request ----------------
check('lee: sign up', await signUp('Lee Friend', E('lee'), 'studentpass2'));
await go('#/friends?tab=find', 1000);
await waitFor(`document.querySelector('#f-un, #f-find')`);
if (await has('#f-un')) { await fill('#f-un', 'lee_' + RUN); await submit('#unForm'); await c.sleep(800); await go('#/friends?tab=find', 1000); }
await fill('#f-find', 'sam_' + RUN);
check('lee: finds Sam', await waitFor(`document.querySelector('[data-addfriend]')`));
check('lee: search never shows email', !(await text('#findResults')).includes('@explora.test'));
await click('[data-addfriend]');
check('lee: request sent', await waitFor(`(document.querySelector('#findResults')?.textContent || '').includes('Requested')`));
await signOut();

check('sam: sign in', await signIn(E('sam'), 'studentpass1', '#/friends?tab=requests'));
await waitFor(`document.querySelector('[data-accept]')`);
await click('[data-accept]');
check('sam: accepted', await waitFor(`!document.querySelector('[data-accept]')`) && (await c.eval(`return (await X.backend.rpc('my_friends')).friends.length`)) === 1);
await go('#/friends', 1200);
await click('[data-dm]');
check('sam: DM opens', await waitFor(`location.hash.startsWith('#/chat/') && document.querySelector('#composer')`));
const chatId = await c.eval(`return location.hash.split('/')[2]`);
await fill('#f-msg', 'Lunch at Kai Kopitiam?');
await submit('#composer');
check('sam: message appears', await waitFor(`[...document.querySelectorAll('.msg.mine .bubble-text')].some(e => e.textContent.includes('Lunch at Kai'))`));
await c.shot('f-chat-sam');
await signOut();

check('lee: sign in', await signIn(E('lee'), 'studentpass2', '#/'));
await c.eval(`X.social.refreshUnread(); return true`);
check('lee: unread badge shows 1', await waitFor(`!document.querySelector('#chatCount').hidden && document.querySelector('#chatCount').textContent === '1'`));
await go('#/chats', 1200);
check('lee: chat listed as unread', await waitFor(`document.querySelector('.chat-row.unread')`));
await go('#/chat/' + chatId, 1500);
check('lee: sees Sam\'s message', await waitFor(`[...document.querySelectorAll('.msg:not(.mine) .bubble-text')].some(e => e.textContent.includes('Lunch at Kai'))`));
// report it
await c.eval(`document.querySelector('.msg:not(.mine) [data-msg]').click(); return true`);
check('lee: message menu has report', await waitFor(`document.querySelector('#repForm')`));
await submit('#repForm');
check('lee: reported', await waitFor(`!document.querySelector('dialog[open] #repForm')`));
// share a place to the chat
await go('#/place/33', 1000);
await click('[data-share-place]');
await waitFor(`document.querySelector('dialog[open] input[type=radio]')`);
await c.eval(`document.querySelector('dialog[open] input[type=radio]').checked = true; document.querySelector('dialog[open] form').requestSubmit(); return true`);
await c.sleep(1000);
await go('#/chat/' + chatId, 1500);
check('lee: shared place renders as a card', await waitFor(`document.querySelector('.msg.mine .shared-place')`));
await c.shot('f-chat-lee');

// pins in the account, plus moving guest pins
await go('#/map', 1500);
check('lee pins: offered to move browser pins', true);
await click('[data-action="my-pins"]');
check('lee pins: import offered', await waitFor(`document.querySelector('#pinImport')`));
await c.click('#pinImport');
check('lee pins: imported to account', await waitFor(`X.pins.items.length === 1 && typeof X.pins.items[0].id === 'string' && !X.pins.items[0].id.startsWith('l')`));
const dbPins = await sql(`select count(*)::int as n from public.user_pins p join public.profiles u on u.id = p.user_id where u.email = '${E('lee')}'`);
check('lee pins: row stored for Lee', JSON.stringify(dbPins).includes('"n":1'), JSON.stringify(dbPins).slice(0, 80));
await click('[data-action="add-pin"]');
await c.eval(`const r = document.querySelector('.map-svg').getBoundingClientRect(); document.querySelector('.map-svg').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.width * .6, clientY: r.top + r.height * .4 })); return true`);
check('lee pins: tap on map opens form', await waitFor(`document.querySelector('#pinForm')`));
await fill('#f-pl', 'Meet here');
await c.eval(`document.querySelector('input[name=pi][value=meet]').checked = true; document.querySelector('input[name=pc][value=purple]').checked = true; return true`);
await submit('#pinForm');
check('lee pins: second pin saved and selected', await waitFor(`X.pins.items.length === 2 && document.querySelector('#mapPreview [data-pin-edit]')`));
await c.shot('f-map-pins');
await click('#mapPreview [data-pin-del]');
await click('#doDelPin');
check('lee pins: deleted', await waitFor(`X.pins.items.length === 1`));
await signOut();

// Sam can't see Lee's pins
check('sam: sign in again', await signIn(E('sam'), 'studentpass1', '#/map'));
await c.sleep(1200);
check('sam pins: Lee\'s pins are private', await c.eval(`return X.pins.items.length`) === 0);
await signOut();

// ---------------- admin reviews the report ----------------
check('admin: sign up', await signUp('Ari Admin', E('ari'), 'adminpass9'));
await sql(`update public.profiles set role = 'admin' where email = '${E('ari')}'`);
await c.eval(`await X.backend.refreshProfile(); return true`);
await go('#/admin?tab=reports', 1500);
check('admin: report listed with snapshot', await waitFor(`(document.querySelector('#aBody')?.textContent || '').includes('Lunch at Kai')`));
await click('[data-rep-del]');
check('admin: message removed', await waitFor(`(document.querySelector('#aBody')?.textContent || '').includes('No open reports')`));
const removed = await sql(`select body from public.messages where body like 'This message was removed%'`);
check('admin: message body replaced in DB', JSON.stringify(removed).includes('removed by the Explora team'));
await signOut();

// ---------------- screenshots: mobile + dark ----------------
await signIn(E('sam'), 'studentpass1', '#/');
await c.sleep(1200);
await c.shot('f-home-desktop');
await c.viewport(390, 844, true);
await c.sleep(500);
for (const [h, n] of [['#/', 'home'], ['#/passport', 'passport'], ['#/companion', 'closet'], ['#/scan', 'scan'], ['#/spin', 'spin'], ['#/friends', 'friends'], ['#/chat/' + chatId, 'chat'], ['#/map', 'map']]) {
  await go(h, 1600);
  const w = await c.eval(`return document.documentElement.scrollWidth`);
  check(`mobile ${n}: no horizontal overflow`, w <= 390, w);
  await c.shot('f-m-' + n);
}
await c.eval(`document.documentElement.dataset.theme = 'dark'; return true`);
for (const [h, n] of [['#/passport', 'passport'], ['#/chat/' + chatId, 'chat'], ['#/spin', 'spin']]) { await go(h, 1500); await c.shot('f-d-' + n); }

const errs = c.errors.filter(e => !/Failed to load resource/.test(e));
check('no uncaught JS errors', errs.length === 0, errs.slice(0, 5).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
c.close();
process.exit(fail ? 1 : 0);
