// Tests for 20261222000100_vendor_review.sql: deal review by admins and the
// admin notification counts.
import { makeDb, applyMigration, as, createUser } from './shim.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };
async function err(name, p, re) {
  try { await p; ok(name, false, '(no error)'); }
  catch (e) { ok(name, re.test(e.message), re.test(e.message) ? '' : e.message); }
}
const one = async (tx, sql, args) => (await tx.query(sql, args)).rows[0];
const rows = async (tx, sql, args) => (await tx.query(sql, args)).rows;
const rpc = (db, who, fn, args = {}) => as(db, who, async tx => {
  const keys = Object.keys(args);
  const r = await tx.query(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, keys.map(k => args[k]));
  return r.rows[0].r;
});
const NEW = '20261222000100_vendor_review.sql';

// ====================================================================
// Upgrade: deals that are live today stay live
// ====================================================================
{
  const old = await makeDb({ before: '20261222' });
  const liveBefore = await as(old, 'anon', tx => one(tx, 'select count(*)::int n from public.deals'));
  await applyMigration(old, NEW);
  ok('vendor migration applies on an existing database', true);
  const liveAfter = await as(old, 'anon', tx => one(tx, 'select count(*)::int n from public.deals'));
  ok('existing deals are still visible to everyone', liveBefore.n > 0 && liveAfter.n === liveBefore.n, `${liveBefore.n} -> ${liveAfter.n}`);
  await err('migration is all-or-nothing (second run fails)', applyMigration(old, NEW), /already exists/);
}

// ====================================================================
// Fresh database
// ====================================================================
const db = await makeDb();
const admin = await createUser(db, 'admin@explora.test', 'Ada Admin');
await db.query(`update public.profiles set role = 'admin' where id = $1`, [admin.id]);
const sam = await createUser(db, 'sam@student.monash.edu', 'Sam Tan');
const mer = await createUser(db, 'owner@cafe.test', 'Mia Owner');
const mer2 = await createUser(db, 'other@shop.test', 'Other Owner');
const app = { p_name: 'Mia Café', p_category: 'Cafe', p_zone: 'Sunway Pyramid', p_place_id: null, p_walk_time_mins: 12,
  p_description: 'Coffee', p_address: 'Sunway Pyramid', p_contact_name: 'Mia', p_contact_phone: '+60123456789', p_business_reg_no: '' };

// ---------- notification counts: merchant applications ----------
await err('students cannot read admin counts', rpc(db, sam, 'admin_pending_counts'), /Admins only/);
await err('anon cannot read admin counts', rpc(db, 'anon', 'admin_pending_counts'), /permission denied/);
let c = await rpc(db, admin, 'admin_pending_counts');
ok('counts start at zero', c.payments === 0 && c.merchants === 0 && c.deals === 0 && c.reports === 0 && c.latest_payment === null, JSON.stringify(c));
const store = await rpc(db, mer, 'request_merchant', app);
c = await rpc(db, admin, 'admin_pending_counts');
ok('a vendor application shows up in the admin count', c.merchants === 1);
await err('pending vendors cannot create deals yet', as(db, mer, tx => tx.query(
  `insert into public.deals (merchant_id, title, deal_price_rm) values ($1, 'Too early', 0)`, [store.id])), /row-level security/);
await rpc(db, admin, 'admin_review_merchant', { p_merchant_id: store.id, p_approve: true });
const store2 = await rpc(db, mer2, 'request_merchant', { ...app, p_name: 'Other Shop' });
await rpc(db, admin, 'admin_review_merchant', { p_merchant_id: store2.id, p_approve: true });
c = await rpc(db, admin, 'admin_pending_counts');
ok('approved applications leave the count', c.merchants === 0);

// ---------- a new deal waits for review ----------
const ins = (who, mid, extra = {}) => as(db, who, tx => one(tx,
  `insert into public.deals (merchant_id, title, description, deal_price_rm, original_price_rm, coins_reward)
   values ($1, $2, 'Lunch set', $3, 14, 10) returning id, review_status`, [mid, extra.title || 'RM10 lunch set', extra.price ?? 10]));
const d1 = await ins(mer, store.id);
ok('a merchant\'s new deal starts as pending', d1.review_status === 'pending');
await err('merchant cannot insert a deal as already approved', as(db, mer, tx => tx.query(
  `insert into public.deals (merchant_id, title, review_status) values ($1, 'Sneaky', 'approved')`, [store.id])), /permission denied/);
await err('merchant cannot approve their own deal', as(db, mer, tx => tx.query(
  `update public.deals set review_status = 'approved' where id = $1`, [d1.id])), /permission denied/);
await err('merchant cannot call the admin review function', rpc(db, mer, 'admin_review_deal', { p_deal: d1.id, p_approve: true }), /Admins only/);
let pub = await as(db, 'anon', tx => rows(tx, 'select id from public.deals where id = $1', [d1.id]));
ok('pending deal is hidden from the public', pub.length === 0);
pub = await as(db, sam, tx => rows(tx, 'select id from public.deals where id = $1', [d1.id]));
ok('pending deal is hidden from students', pub.length === 0);
const own = await as(db, mer, tx => rows(tx, 'select id, review_status from public.deals where id = $1', [d1.id]));
ok('the owner still sees their pending deal', own.length === 1 && own[0].review_status === 'pending');
const other = await as(db, mer2, tx => rows(tx, 'select id from public.deals where id = $1', [d1.id]));
ok('other merchants cannot see it', other.length === 0);
await err('students cannot buy a pending deal', rpc(db, sam, 'create_deal_order', { p_deal_id: d1.id }), /not available/);
c = await rpc(db, admin, 'admin_pending_counts');
ok('pending deal shows up in the admin count', c.deals === 1);
const stats = await rpc(db, mer, 'merchant_stats');
ok('merchant dashboard shows the review state', stats.deals[0].review_status === 'pending');

// ---------- reject, then fix and resubmit ----------
await err('rejecting needs a reason', rpc(db, admin, 'admin_review_deal', { p_deal: d1.id, p_approve: false, p_note: '' }), /short reason/);
const rj = await rpc(db, admin, 'admin_review_deal', { p_deal: d1.id, p_approve: false, p_note: 'Add the usual price' });
ok('admin rejects with a note', rj.review_status === 'rejected' && rj.review_note === 'Add the usual price' && rj.reviewed_by === admin.id);
const seen = await as(db, mer, tx => one(tx, 'select review_status, review_note from public.deals where id = $1', [d1.id]));
ok('merchant sees the rejection note', seen.review_status === 'rejected' && seen.review_note === 'Add the usual price');
await as(db, mer, tx => tx.query(`update public.deals set stock_limit = 20 where id = $1`, [d1.id]));
const resub = await as(db, mer, tx => one(tx, 'select review_status, review_note from public.deals where id = $1', [d1.id]));
ok('editing a rejected deal sends it back for review', resub.review_status === 'pending' && resub.review_note === null);
await rpc(db, admin, 'admin_review_deal', { p_deal: d1.id, p_approve: true });
pub = await as(db, 'anon', tx => rows(tx, 'select id from public.deals where id = $1', [d1.id]));
ok('approved deal is public', pub.length === 1);
c = await rpc(db, admin, 'admin_pending_counts');
ok('reviewed deals leave the count', c.deals === 0);

// ---------- edits after approval ----------
await as(db, mer, tx => tx.query(`update public.deals set is_active = false where id = $1`, [d1.id]));
await as(db, mer, tx => tx.query(`update public.deals set is_active = true, stock_limit = 30, expires_at = now() + interval '30 days' where id = $1`, [d1.id]));
let st = await one(db, 'select review_status from public.deals where id = $1', [d1.id]);
ok('pausing, stock and end date need no new review', st.review_status === 'approved');
await as(db, mer, tx => tx.query(`update public.deals set deal_price_rm = 1 where id = $1`, [d1.id]));
st = await one(db, 'select review_status, submitted_at from public.deals where id = $1', [d1.id]);
ok('changing the price sends the deal back for review', st.review_status === 'pending' && st.submitted_at);
pub = await as(db, 'anon', tx => rows(tx, 'select id from public.deals where id = $1', [d1.id]));
ok('and hides it until approved again', pub.length === 0);
await rpc(db, admin, 'admin_review_deal', { p_deal: d1.id, p_approve: true });

// ---------- promotions don't link to unreviewed deals ----------
const d2 = await ins(mer, store.id, { title: 'Free cookie', price: 0 });
await db.query(`insert into public.promotions (merchant_id, placement_type, headline, deal_id, start_date, end_date, fee_rm, status)
  values ($1, 'featured_banner', 'Cookies!', $2, current_date, current_date + 3, 0, 'active')`, [store.id, d2.id]);
let lp = await rpc(db, 'anon', 'live_promotions');
ok('live promotion hides a link to a pending deal', lp.length === 1 && lp[0].deal_id === null);
await rpc(db, admin, 'admin_review_deal', { p_deal: d2.id, p_approve: true });
lp = await rpc(db, 'anon', 'live_promotions');
ok('and links it once approved', lp[0].deal_id === d2.id);

// ---------- payments in the admin count ----------
const o = await rpc(db, sam, 'create_deal_order', { p_deal_id: d1.id });
c = await rpc(db, admin, 'admin_pending_counts');
ok('a started purchase counts as awaiting payment', c.awaiting === 1 && c.payments === 0);
await db.query(`insert into storage.objects (bucket_id, name) values ('receipts', $1)`, [`${sam.id}/${o.id}/r.png`]);
await rpc(db, sam, 'submit_payment_proof', { p_order_id: o.id, p_receipt_path: `${sam.id}/${o.id}/r.png`, p_sender_name: 'Sam', p_note: '' });
c = await rpc(db, admin, 'admin_pending_counts');
ok('an uploaded receipt is a payment to verify', c.payments === 1 && c.awaiting === 0);
ok('latest payment is included for the alert', c.latest_payment && c.latest_payment.ref === o.payment_ref_code && Number(c.latest_payment.amount_rm) === 1);
await rpc(db, admin, 'admin_approve_order', { p_order_id: o.id });
c = await rpc(db, admin, 'admin_pending_counts');
ok('approved payment leaves the count', c.payments === 0);

// ---------- admin-made and seeded deals ----------
await err('admins cannot insert deals for a store directly (RLS), only merchants',
  as(db, admin, tx => tx.query(`insert into public.deals (merchant_id, title) values ($1, 'Admin-made')`, [store.id])), /row-level security/);
const demo = await one(db, `select count(*)::int n from public.deals where is_demo and review_status = 'approved'`);
ok('seeded preview deals are approved', demo.n > 0);
await err('preview deals are not reviewed in the app', rpc(db, admin, 'admin_review_deal', { p_deal: (await one(db, 'select id from public.deals where is_demo limit 1')).id, p_approve: false, p_note: 'nope' }), /seed\.sql/);

// ---------- function grants ----------
await err('trigger function is not callable', as(db, mer, tx => tx.query('select private.deals_review_guard()')), /permission denied|trigger functions/);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
