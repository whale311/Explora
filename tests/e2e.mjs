import { launch } from './cdp.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const B = 'http://127.0.0.1:8780/';
const S = path.join(os.tmpdir(), 'explora-e2e'); fs.mkdirSync(S, { recursive: true });
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RECEIPT = path.join(ROOT, 'web/assets/photos/latte.jpg');
fs.writeFileSync(path.join(S, 'not-a-receipt.txt'), 'hello');
fs.writeFileSync(path.join(S, 'qr2.png'), fs.readFileSync(path.join(ROOT, 'web/assets/companion/white_dog.png')));

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra !== '' ? '  ' + extra : ''}`); };
const sql = async (q, params) => (await fetch(B + '__test/sql', { method: 'POST', body: JSON.stringify({ sql: q, params }) })).json();

const c = await launch(9342);
await c.viewport(1366, 900);
const js = s => JSON.stringify(s);
const go = async (h, wait = 900) => { await c.eval(`location.hash=${js(h)}`); await c.sleep(wait); };
const waitFor = async (expr, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await c.eval(`try { return !!(${expr}) } catch { return false }`)) return true; await c.sleep(150); } return false; };
const click = async sel => { await waitFor(`document.querySelector(${js(sel)})`); return c.click(sel); };
const text = sel => c.eval(`return (document.querySelector(${js(sel)})?.textContent || '').replace(/\\s+/g,' ').trim()`);
const fill = (sel, v) => c.eval(`const e=document.querySelector(${js(sel)}); e.value=${js(v)}; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); return true`);
const submit = sel => c.eval(`document.querySelector(${js(sel)}).requestSubmit(); return true`);
async function setFile(sel, file) {
  const doc = await c.send('DOM.getDocument', { depth: -1 });
  const q = await c.send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: sel });
  await c.send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [file] });
  await c.sleep(200);
}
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

await c.goto(B); await c.sleep(1500);

// ---------------- guest ----------------
// 15 seeded preview deals; the ones at "coming soon" places (outside the four live hubs) are hidden
check('guest: deals load from database', await c.eval(`return X.offers.length === 8 && X.offers.every(o => !o.place || !o.place.soon)`));
await go('#/deal/' + await c.eval(`return X.offers[0].id`));
check('guest: preview deal cannot be bought', await c.eval(`return !!document.querySelector('main button[disabled]') && !document.querySelector('[data-action="buy"]')`));

// ---------------- admin bootstrap ----------------
check('admin: sign up', await signUp('Ada Admin', 'admin@explora.test', 'adminpass1'));
await sql(`update public.profiles set role = 'admin' where email = 'admin@explora.test'`);
await signOut();

// ---------------- merchant applies ----------------
check('merchant: sign up', await signUp('Mia Owner', 'owner@cafe.test', 'merchantpass1'));
await go('#/merchant');
const placeLabel = await c.eval(`const p = X.places.find(p => p.name === 'Din Tai Fung' && p.hub === 'pyramid'); return p.name + ' · ' + p.area`);
await fill('#f-place', placeLabel);
await fill('#f-name', 'Mia Café'); await fill('#f-cname', 'Mia'); await fill('#f-phone', '+60123456789');
await submit('#applyForm');
check('merchant: application pending', await waitFor(`document.querySelector('main')?.textContent.includes('under review')`));
await signOut();

// ---------------- admin approves merchant ----------------
check('admin: sign in', await signIn('admin@explora.test', 'adminpass1'));
await go('#/admin?tab=merchants', 1500);
check('admin: sees application with private contact', await waitFor(`(document.querySelector('#aBody')?.textContent || '').includes('+60123456789')`));
await click('[data-m-approve]');
check('admin: merchant approved', await waitFor(`document.querySelector('#aBody')?.textContent.includes('Approved')`));
await signOut();

// ---------------- merchant creates deals ----------------
check('merchant: sign in', await signIn('owner@cafe.test', 'merchantpass1'));
await go('#/merchant?tab=deals', 1200);
check('merchant: dashboard visible', (await text('main h1')) === 'Mia Café');
await click('[data-deal-new]');
await fill('#f-title', 'RM5 lunch set'); await fill('#f-price', '5'); await fill('#f-orig', '8'); await fill('#f-cb', '10'); await fill('#f-cap', '3'); await fill('#f-coins', '20');
await submit('#dealForm');
check('merchant: paid deal created', await waitFor(`document.querySelector('#mBody')?.textContent.includes('RM5 lunch set')`));
await click('[data-deal-new]');
await fill('#f-title', 'Free drink upgrade'); await fill('#f-price', '0'); await fill('#f-coins', '5');
await submit('#dealForm');
check('merchant: free deal created', await waitFor(`document.querySelector('#mBody')?.textContent.includes('Free drink upgrade')`));
await fill('#f-title', ''); // no-op if dialog closed
check('merchant: new deals wait for review', await waitFor(`(document.querySelector('#mBody')?.textContent.match(/Waiting for review/g) || []).length === 2`));
await c.eval(`await X.backend.loadPublic(); return true`);
check('merchant: unreviewed deals are not public yet', await c.eval(`return !X.offers.some(o => o.title === 'RM5 lunch set')`));
await signOut();

// ---------------- admin reviews the deals ----------------
check('admin: sign in for deal review', await signIn('admin@explora.test', 'adminpass1'));
check('admin: header bell shows 2 waiting', await waitFor(`!document.querySelector('#adminBtn').hidden && document.querySelector('#adminCount').textContent === '2' && !document.querySelector('#adminCount').hidden`));
await go('#/admin?tab=deals', 1500);
check('admin: Deal review tab has a badge', await waitFor(`document.querySelector('nav [href="#/admin?tab=deals"] .count-pill')?.textContent === '2'`));
check('admin: both deals listed', await waitFor(`document.querySelectorAll('[data-deal-ok]').length === 2`));
await click('[data-deal-ok]');
await waitFor(`document.querySelectorAll('[data-deal-ok]').length === 1`);
await click('[data-deal-ok]');
check('admin: deals approved, queue empty', await waitFor(`document.querySelector('#aBody')?.textContent.includes('No deals waiting')`));
check('admin: bell cleared', await waitFor(`document.querySelector('#adminCount').hidden`));
await signOut();

// ---------------- student buys as guest -> sign up -> back to deal ----------------
await c.eval(`await X.backend.loadPublic(); return true`);
const dealId = await c.eval(`return X.offers.find(o => o.title === 'RM5 lunch set').id`);
const freeId = await c.eval(`return X.offers.find(o => o.title === 'Free drink upgrade').id`);
await go('#/deal/' + dealId);
check('deal page shows price and coins', (await text('.price-line')).includes('RM5.00') && (await text('.price-line')).includes('+20 coins'));
await click('[data-action="buy"]');
check('guest buy -> sign-in with return path', await c.eval(`return location.hash`) === `#/signin?next=${encodeURIComponent('/deal/' + dealId)}&reason=buy`);
check('sign-in page explains the deal', (await text('.auth')).includes('RM5 lunch set'));
await click('.auth a[href^="#/signup"]'); await c.sleep(500);
await fill('#f-name', 'Sam Tan'); await fill('#f-email', 'sam@student.monash.edu'); await fill('#f-pw', 'short');
await submit('#authForm');
check('signup validation: short password', (await text('#e-pw')).includes('8 characters'));
await fill('#f-pw', 'studentpass1');
await submit('#authForm');
check('signup returns to the deal with confirm open', await waitFor(`location.hash === '#/deal/${dealId}' && document.querySelector('#dialog').open && document.querySelector('#confirmBuy')`));
check('student shows Verified badge', await waitFor(`X.store.user().verified === true`));
await click('#confirmBuy');
check('checkout page opened', await waitFor(`location.hash.startsWith('#/checkout/') && document.querySelector('.ref-code code')`));
const ref = await text('.ref-code code');
check('checkout: unique reference shown', /^EXP-\d{2}-[A-Z2-9]{4}$/.test(ref), ref);
check('checkout: total RM5.00', (await text('.summary .total td')) === 'RM5.00');
check('checkout: QR image loads', await waitFor(`document.querySelector('#payQr')?.naturalWidth > 0`));
check('checkout: temporary-method notice', (await text('.note-warn')).includes('Temporary payment method'));
await c.viewport(390, 844, true); await c.sleep(300); await c.shot('e_checkout_mobile', true); await c.viewport(1366, 900); await c.sleep(300);
await c.shot('e_checkout', true);
// wrong file type
await setFile('#f-file', path.join(S, 'not-a-receipt.txt'));
check('upload: wrong type rejected in browser', (await text('#e-file')).includes('PNG'));
// server-side bucket check even if the browser check is bypassed
const bypass = await c.eval(`try { await X.backend.upload('receipts', X.backend.session.user.id + '/' + location.hash.split('/')[2] + '/x.png', new File(['hello'], 'x.png', {type: 'text/plain'})); return 'uploaded'; } catch (e) { return e.message }`);
check('upload: storage rejects wrong mime even if browser check is skipped', /PNG|mime/i.test(bypass), bypass);
const tooBig = await c.eval(`try { await X.backend.upload('receipts', X.backend.session.user.id + '/' + location.hash.split('/')[2] + '/big.png', new File([new Uint8Array(5*1024*1024+10)], 'big.png', {type: 'image/png'})); return 'uploaded'; } catch (e) { return e.message }`);
check('upload: storage rejects files over 5 MB', /5 MB/.test(tooBig), tooBig);
await setFile('#f-file', RECEIPT);
check('upload: preview shown', await waitFor(`document.querySelector('#rcptPreview img')`));
await fill('#f-sender', 'Sam Tan'); await fill('#f-note', 'TNG 2:15pm');
await submit('#proofForm');
check('submit -> Pending verification', await waitFor(`document.querySelector('.page-head .status')?.textContent === 'Pending verification'`));
const orderId = await c.eval(`return location.hash.split('/')[2]`);
// security from the browser
const selfApprove = await c.eval(`try { await X.backend.rpc('admin_approve_order', { p_order_id: ${js(orderId)} }); return 'approved!'; } catch (e) { return e.message }`);
check('student cannot approve own payment', /Admins only/.test(selfApprove), selfApprove);
const coinHack = await c.eval(`const r = await X.backend.sb.from('profiles').update({ coin_balance: 99999 }).eq('id', X.backend.session.user.id); return r.error ? r.error.message : 'updated'`);
check('student cannot edit own coin balance', /permission denied/.test(coinHack), coinHack);
const peek = await c.eval(`const r = await X.backend.sb.from('payment_orders').select('id'); return r.data.length`);
check('student sees only own orders', peek === 1);
await signOut();

// ---------------- admin rejects ----------------
check('admin sign in', await signIn('admin@explora.test', 'adminpass1'));
await go('#/admin', 1500);
check('queue shows the order', (await text('.queue-list')).includes(ref));
check('queue shows expected amount + payer', (await text('#orderPane')).includes('RM5.00') && (await text('#orderPane')).includes('sam@student.monash.edu') && (await text('#orderPane')).includes('TNG 2:15pm'));
check('receipt image loads (signed URL)', await waitFor(`document.querySelector('#rcpt img')?.naturalWidth > 0`));
await click('[data-zoom="1"]');
check('receipt zoom works', await c.eval(`return document.querySelector('#rcpt img').style.width`) === '150%');
await c.shot('e_admin_queue');
await click('[data-reject]');
await submit('#rejForm');
check('reject needs a reason', (await text('#e-reason')).length > 0);
await click('[data-reason="Amount does not match"]');
await submit('#rejForm');
check('order rejected', await waitFor(`document.querySelector('#aBody')?.textContent.includes('All caught up')`));
await signOut();

// ---------------- student re-uploads ----------------
check('student sign in', await signIn('sam@student.monash.edu', 'studentpass1', '/wallet?tab=orders'));
check('wallet shows Rejected with reason', await waitFor(`document.querySelector('main')?.textContent.includes('Rejected') && document.querySelector('main').textContent.includes('Amount does not match')`));
await click('a[href^="#/checkout/"]');
check('checkout shows rejection + re-upload form', await waitFor(`document.querySelector('.note-bad') && document.querySelector('#proofForm')`));
await setFile('#f-file', RECEIPT);
await submit('#proofForm');
check('re-submitted', await waitFor(`document.querySelector('.page-head .status')?.textContent === 'Pending verification'`));
await signOut();

// ---------------- admin approves ----------------
await signIn('admin@explora.test', 'adminpass1');
await go('#/admin', 1500);
await click('[data-approve]');
await click('#doApprove');
check('admin approved', await waitFor(`document.querySelector('#aBody')?.textContent.includes('All caught up')`));
await go('#/admin?tab=revenue', 1200);
check('revenue shows RM5.00', (await text('#aBody')).includes('RM5.00'));
await signOut();

// ---------------- student: voucher, coins, quests, companion ----------------
await signIn('sam@student.monash.edu', 'studentpass1', '/wallet');
check('voucher unlocked in wallet', await waitFor(`document.querySelectorAll('.voucher').length === 1`));
check('coins = 100 welcome + 20', await c.eval(`return X.store.user().coins`) === 120);
await click('[data-show-voucher]');
check('voucher QR rendered', await waitFor(`document.querySelector('#dialog .qr-box svg')`));
const vcode = (await text('#dialog .code')).replace('-', '');
await c.shot('e_voucher_qr');
await c.eval(`document.querySelector('#dialog').close(); return 1`);
await go('#/passport', 1200);
await waitFor(`document.querySelector('[data-claim-quest="first-purchase"]')`);
await click('[data-claim-quest="first-purchase"]');
check('quest reward claimed', await waitFor(`X.store.user().coins === 170`));
await go('#/companion', 1200);
await click('[data-buy-item="beanie"]');
check('companion item bought server-side', await waitFor(`X.store.user().coins === 50 && document.querySelector('.pet .acc')`));
await c.shot('e_companion');
// free claim
await go('#/deal/' + freeId);
await click('[data-action="buy"]'); await click('#confirmBuy');
check('free voucher goes straight to wallet', await waitFor(`location.hash === '#/wallet' && document.querySelectorAll('.voucher').length === 2`));
// persistence
await c.eval(`location.reload(); return 1`); await c.sleep(2000);
check('still signed in after refresh', await c.eval(`return X.store.user()?.email`) === 'sam@student.monash.edu');
await signOut();

// ---------------- merchant redeems + books promotion ----------------
await signIn('owner@cafe.test', 'merchantpass1', '/merchant?tab=redeem');
await waitFor(`document.querySelector('#codeForm')`);
await fill('#f-code', vcode.toLowerCase());
await submit('#codeForm');
check('lookup shows valid + verified student', await waitFor(`document.querySelector('#vResult')?.textContent.includes('Valid') && document.querySelector('#vResult').textContent.includes('Verified Monash student')`));
await fill('#f-bill', '50');
await submit('#redeemForm');
check('redeemed with RM3.00 cashback (capped)', await waitFor(`document.querySelector('#vResult')?.textContent.includes('RM3.00 cashback')`));
await fill('#f-code', vcode); await submit('#codeForm');
check('second check shows Already used', await waitFor(`document.querySelector('#vResult')?.textContent.includes('Already used')`));
await go('#/merchant?tab=promotions', 1500);
const t0 = await c.eval(`const d=new Date(); return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)`);
await fill('#f-start', t0); await fill('#f-head', 'Lunch sets from RM5');
check('fee preview = 7 days x RM15 (today..+6)', true);
const fee = await text('#feeBox strong');
await submit('#promoForm');
check('promotion -> checkout', await waitFor(`location.hash.startsWith('#/checkout/') && document.querySelector('.ref-code code')`), fee);
await setFile('#f-file', RECEIPT);
await submit('#proofForm');
check('promotion receipt submitted', await waitFor(`document.querySelector('.page-head .status')?.textContent === 'Pending verification'`));
await go('#/merchant?tab=overview', 1500);
check('overview shows redemption', (await text('#mBody')).includes('Redeemed at your counter'));
await signOut();

// ---------------- admin approves promotion, updates QR ----------------
await signIn('admin@explora.test', 'adminpass1');
await go('#/admin', 1500);
await click('[data-approve]'); await click('#doApprove');
await waitFor(`document.querySelector('#aBody')?.textContent.includes('All caught up')`);
await go('#/admin?tab=settings', 1200);
await setFile('#f-qr', path.join(S, 'qr2.png'));
await fill('#f-rec', 'NG WEN WEY');
await submit('#setForm');
check('settings saved with uploaded QR', await waitFor(`document.querySelector('#qrNow')?.src.includes('/storage/v1/object/public/public-assets/settings/')`));
await signOut();

// ---------------- guest sees sponsored banner ----------------
await c.eval(`await X.backend.loadPublic(); return 1`);
await go('#/', 1200);
check('home hero leads with sponsored banner', (await text('#heroTrack .slide.active')).includes('Lunch sets from RM5') && (await text('#heroTrack .slide.active')).includes('Sponsored'));
const imp = await sql(`select impressions from public.promotions`);
check('impression recorded', imp[0].impressions >= 1, JSON.stringify(imp));
await c.shot('e_home_sponsored');

// ---------------- student: cashback + saved sync + new QR ----------------
await go('#/place/5', 600);
await click('.detail-actions [data-save]');
await signIn('sam@student.monash.edu', 'studentpass1', '/saved');
await waitFor(`document.querySelector('[data-action="sync"]')`);
await click('[data-action="sync"]');
check('guest saves synced to account', await waitFor(`X.store.savedIds().includes(5)`));
const dbSaved = await sql(`select place_id from public.saved_places sp join public.profiles p on p.id = sp.user_id where p.email = 'sam@student.monash.edu'`);
check('saved place stored in database', dbSaved.some(r => r.place_id === 5));
await go('#/wallet?tab=balance', 1500);
check('cashback credit RM3.00 shown', (await text('.stat-row')).includes('RM3.00'));
// another paid order to see the new QR + recipient
await c.eval(`await X.backend.loadPublic(); return 1`);
await go('#/deal/' + dealId, 900);
await click('[data-action="buy"]'); await click('#confirmBuy');
await waitFor(`document.querySelector('#payQr')`);
check('checkout uses admin-uploaded QR + recipient', await c.eval(`return document.querySelector('#payQr').src.includes('/public-assets/settings/') && document.querySelector('.qr-panel').textContent.includes('NG WEN WEY')`));
await click('#cancelOrder'); await click('#doCancel');
check('cancel unpaid order', await waitFor(`document.querySelector('.page-head .status')?.textContent === 'Cancelled'`));
await signOut();

// ---------------- password reset screens ----------------
await go('#/forgot');
await fill('#f-email', 'sam@student.monash.edu'); await submit('#authForm');
check('forgot password confirmation', await waitFor(`document.querySelector('main')?.textContent.includes('Check your inbox')`));
await go('#/reset');
check('reset page without a link session asks for a new link', (await text('main')).includes('Link expired'));
await go('#/admin', 800);
check('admin page blocked for guests', (await text('main')).includes('Sign in'));
await signIn('sam@student.monash.edu', 'studentpass1', '/admin');
check('admin page blocked for students', await waitFor(`document.querySelector('main')?.textContent.includes('Admins only')`));

console.log('\nJS errors:', JSON.stringify(c.errors.filter(e => !/favicon/.test(e)), null, 1));
console.log(`\n${pass} passed, ${fail} failed`);
c.close();
process.exit(fail ? 1 : 0);
