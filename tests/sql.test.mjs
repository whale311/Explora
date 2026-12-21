import { makeDb, as, createUser } from './shim.mjs';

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

const db = await makeDb();
ok('migrations + seed apply', true);

// ---------- users & profiles ----------
const admin = await createUser(db, 'admin@explora.test', 'Ada Admin');
await db.query(`update public.profiles set role = 'admin' where id = $1`, [admin.id]);
const stu = await createUser(db, 'sam@student.monash.edu', 'Sam Tan');
const stu2 = await createUser(db, 'lee@gmail.com', 'Lee');
const unconf = await createUser(db, 'new@student.monash.edu', 'New', false);
const mer = await createUser(db, 'owner@cafe.test', 'Mia Owner');
const mer2 = await createUser(db, 'other@shop.test', 'Other Owner');

let p = await as(db, stu, tx => one(tx, 'select * from public.profiles where id = $1', [stu.id]));
ok('profile created with welcome coins', p && p.coin_balance === 100 && p.role === 'student', JSON.stringify(p && { c: p.coin_balance, r: p.role }));
ok('monash email confirmed -> verified', p.student_verified === true);
p = await as(db, stu2, tx => one(tx, 'select student_verified from public.profiles where id = $1', [stu2.id]));
ok('non-monash email -> not verified', p.student_verified === false);
p = await as(db, unconf, tx => one(tx, 'select student_verified from public.profiles where id = $1', [unconf.id]));
ok('unconfirmed monash email -> not verified', p.student_verified === false);
await db.query('update auth.users set email_confirmed_at = now() where id = $1', [unconf.id]);
p = await as(db, unconf, tx => one(tx, 'select student_verified from public.profiles where id = $1', [unconf.id]));
ok('confirming email later -> verified', p.student_verified === true);

// ---------- RLS basics ----------
const anonDeals = await as(db, 'anon', tx => rows(tx, 'select id, is_demo from public.deals'));
ok('anon reads active deals', anonDeals.length === 15);
await err('anon cannot read profiles', as(db, 'anon', tx => rows(tx, 'select * from public.profiles')), /permission denied/);
await err('anon cannot read payment_orders', as(db, 'anon', tx => rows(tx, 'select * from public.payment_orders')), /permission denied/);
const others = await as(db, stu, tx => rows(tx, 'select id from public.profiles'));
ok('student sees only own profile', others.length === 1 && others[0].id === stu.id);
const adminSees = await as(db, admin, tx => rows(tx, 'select id from public.profiles'));
ok('admin sees all profiles', adminSees.length === 6);
await err('student cannot raise own coins', as(db, stu, tx => tx.query('update public.profiles set coin_balance = 99999 where id = $1', [stu.id])), /permission denied/);
await err('student cannot make self admin', as(db, stu, tx => tx.query(`update public.profiles set role = 'admin' where id = $1`, [stu.id])), /permission denied/);
await as(db, stu, tx => tx.query(`update public.profiles set full_name = 'Sam T' where id = $1`, [stu.id]));
p = await as(db, stu, tx => one(tx, 'select full_name from public.profiles where id = $1', [stu.id]));
ok('student can rename self', p.full_name === 'Sam T');
await err('private helpers not callable', as(db, stu, tx => tx.query(`select private.add_wallet($1, 'cashback', 1000, 1000, null, 'x')`, [stu.id])), /permission denied/);

// ---------- demo deal ----------
const demoDeal = anonDeals[0].id;
await err('preview deals cannot be bought', rpc(db, stu, 'create_deal_order', { p_deal_id: demoDeal }), /preview deal/);
await err('anon cannot create orders', rpc(db, 'anon', 'create_deal_order', { p_deal_id: demoDeal }), /permission denied/);

// ---------- merchant onboarding ----------
const app = { p_name: 'Mia Café', p_category: 'Cafe', p_zone: 'SS15', p_place_id: null, p_walk_time_mins: 12,
  p_description: 'Coffee', p_address: 'SS15', p_contact_name: 'Mia', p_contact_phone: '+60123456789', p_business_reg_no: '' };
const mrow = await rpc(db, mer, 'request_merchant', app);
ok('merchant application created as pending', mrow.status === 'pending');
await err('pending merchant cannot create deals', as(db, mer, tx => tx.query(`insert into public.deals (merchant_id, title) values ($1, 'Test deal')`, [mrow.id])), /row-level security/);
await err('student cannot approve merchant', rpc(db, stu, 'admin_review_merchant', { p_merchant_id: mrow.id, p_approve: true }), /Admins only/);
await err('reject needs a reason', rpc(db, admin, 'admin_review_merchant', { p_merchant_id: mrow.id, p_approve: false, p_note: '' }), /reason/);
await rpc(db, admin, 'admin_review_merchant', { p_merchant_id: mrow.id, p_approve: true });
p = await as(db, mer, tx => one(tx, 'select role from public.profiles where id = $1', [mer.id]));
ok('approval makes owner a merchant', p.role === 'merchant');
const priv = await as(db, stu, tx => rows(tx, 'select * from public.merchant_private'));
ok('merchant contact details hidden from others', priv.length === 0);

const m2row = await rpc(db, mer2, 'request_merchant', { ...app, p_name: 'Other Shop' });
await rpc(db, admin, 'admin_review_merchant', { p_merchant_id: m2row.id, p_approve: true });

const deal = await as(db, mer, tx => one(tx, `insert into public.deals (merchant_id, title, deal_price_rm, original_price_rm, coins_reward, cashback_pct, cashback_cap_rm, stock_limit)
  values ($1, 'RM5 lunch set', 5, 8, 20, 10, 3, 2) returning *`, [mrow.id]));
ok('approved merchant creates a deal', !!deal && deal.is_demo === false && deal.review_status === 'pending');
await rpc(db, admin, 'admin_review_deal', { p_deal: deal.id, p_approve: true }); // see vendor.test.mjs
await err('merchant cannot mark deal as demo', as(db, mer, tx => tx.query(`insert into public.deals (merchant_id, title, is_demo) values ($1, 'x deal', true)`, [mrow.id])), /permission denied/);
await err('merchant cannot add deals to another store', as(db, mer2, tx => tx.query(`insert into public.deals (merchant_id, title) values ($1, 'Hijack')`, [mrow.id])), /row-level security/);
const upd = await as(db, mer2, tx => tx.query(`update public.deals set deal_price_rm = 0 where id = $1`, [deal.id]));
const dchk = await one(db, 'select deal_price_rm from public.deals where id = $1', [deal.id]);
ok("merchant cannot edit another store's deal", Number(dchk.deal_price_rm) === 5 && upd.affectedRows === 0);
await err('cashback over 50% rejected', as(db, mer, tx => tx.query(`update public.deals set cashback_pct = 90 where id = $1`, [deal.id])), /check constraint/);

// ---------- order + payment ----------
await err('merchant cannot buy own deal', rpc(db, mer, 'create_deal_order', { p_deal_id: deal.id }), /own store/);
const ord = await rpc(db, stu, 'create_deal_order', { p_deal_id: deal.id });
ok('order created awaiting payment', ord.status === 'awaiting_payment' && Number(ord.amount_rm) === 5, ord.payment_ref_code);
ok('reference code format EXP-YY-XXXX', /^EXP-\d{2}-[A-HJ-NP-Z2-9]{4}$/.test(ord.payment_ref_code));
const ord2 = await rpc(db, stu, 'create_deal_order', { p_deal_id: deal.id });
ok('re-ordering reuses the open order', ord2.id === ord.id);
await err('student cannot approve own order', rpc(db, stu, 'admin_approve_order', { p_order_id: ord.id }), /Admins only/);
await err('student cannot mark order paid directly', as(db, stu, tx => tx.query(`update public.payment_orders set status = 'approved' where id = $1`, [ord.id])), /permission denied/);
const otherOrders = await as(db, stu2, tx => rows(tx, 'select id from public.payment_orders'));
ok("other students can't see the order", otherOrders.length === 0);

// receipts in storage
const put = (who, name) => as(db, who, tx => tx.query(`insert into storage.objects (bucket_id, name, owner, metadata) values ('receipts', $1, $2, '{"size": 1000, "mimetype": "image/png"}')`, [name, who.id]));
await err('cannot upload into another user folder', put(stu2, `${stu.id}/${ord.id}/r.png`), /row-level security/);
await err("cannot upload against someone else's order", put(stu2, `${stu2.id}/${ord.id}/r.png`), /row-level security/);
await err('cannot upload a non-receipt file type', put(stu, `${stu.id}/${ord.id}/r.exe`), /row-level security/);
await put(stu, `${stu.id}/${ord.id}/receipt-1.png`);
ok('student uploads receipt to own order folder', true);
await err('submit with a path that was never uploaded', rpc(db, stu, 'submit_payment_proof', { p_order_id: ord.id, p_receipt_path: `${stu.id}/${ord.id}/nope.png`, p_sender_name: 'Sam', p_note: '' }), /couldn't find/);
await err('submit with a path outside own folder', rpc(db, stu, 'submit_payment_proof', { p_order_id: ord.id, p_receipt_path: `${stu2.id}/${ord.id}/receipt-1.png`, p_sender_name: 'Sam', p_note: '' }), /Upload a PNG/);
let sub = await rpc(db, stu, 'submit_payment_proof', { p_order_id: ord.id, p_receipt_path: `${stu.id}/${ord.id}/receipt-1.png`, p_sender_name: 'Sam Tan', p_note: 'TNG' });
ok('submit moves order to pending_verification', sub.status === 'pending_verification');
await err('cannot resubmit while pending', rpc(db, stu, 'submit_payment_proof', { p_order_id: ord.id, p_receipt_path: `${stu.id}/${ord.id}/receipt-1.png`, p_sender_name: '', p_note: '' }), /can't take a new receipt/);
const seen2 = await as(db, stu2, tx => rows(tx, `select name from storage.objects where bucket_id = 'receipts'`));
ok("other students can't read the receipt", seen2.length === 0);
const seenA = await as(db, admin, tx => rows(tx, `select name from storage.objects where bucket_id = 'receipts'`));
ok('admin can read the receipt', seenA.length === 1);

// reject -> re-upload -> approve
await err('reject needs a reason', rpc(db, admin, 'admin_reject_order', { p_order_id: ord.id, p_reason: 'no' }), /short reason/);
const rej = await rpc(db, admin, 'admin_reject_order', { p_order_id: ord.id, p_reason: 'Amount does not match' });
ok('admin rejects with reason', rej.status === 'rejected' && rej.rejection_reason === 'Amount does not match');
await put(stu, `${stu.id}/${ord.id}/receipt-2.jpg`);
sub = await rpc(db, stu, 'submit_payment_proof', { p_order_id: ord.id, p_receipt_path: `${stu.id}/${ord.id}/receipt-2.jpg`, p_sender_name: 'Sam Tan', p_note: 'paid again' });
ok('student re-uploads after rejection', sub.status === 'pending_verification' && sub.rejection_reason === null);
const appr = await rpc(db, admin, 'admin_approve_order', { p_order_id: ord.id });
ok('admin approves', appr.status === 'approved' && appr.verified_by === admin.id);
await err('approving twice is refused', rpc(db, admin, 'admin_approve_order', { p_order_id: ord.id }), /Only orders/);
const vouchers = await rpc(db, stu, 'my_vouchers');
ok('approval unlocks exactly one voucher', vouchers.length === 1 && vouchers[0].status === 'active', vouchers[0] && vouchers[0].redemption_code);
p = await as(db, stu, tx => one(tx, 'select coin_balance from public.profiles where id = $1', [stu.id]));
ok('approval awards the deal coins once', p.coin_balance === 120, p.coin_balance);
const qp = await as(db, stu, tx => rows(tx, 'select * from public.user_quest_progress where user_id = $1', [stu.id]));
ok('purchase advances quests', qp.find(x => x.quest_id === 'first-purchase')?.completed_at != null && qp.find(x => x.quest_id === 'regular')?.progress === 1);

// ---------- stock ----------
const stu3 = await createUser(db, 'c@x.test', 'C');
const o2 = await rpc(db, stu2, 'create_deal_order', { p_deal_id: deal.id });
ok('second buyer gets an order', o2.status === 'awaiting_payment');
await err('third buyer sees sold out (stock 2)', rpc(db, stu3, 'create_deal_order', { p_deal_id: deal.id }), /sold out/);
const canc = await rpc(db, stu2, 'cancel_order', { p_order_id: o2.id });
ok('cancel frees the unit', canc.status === 'cancelled');
const o3 = await rpc(db, stu3, 'create_deal_order', { p_deal_id: deal.id });
ok('third buyer can now order', o3.status === 'awaiting_payment');

// ---------- redemption ----------
const code = vouchers[0].redemption_code;
await err('other merchant cannot find the voucher', rpc(db, mer2, 'merchant_lookup_voucher', { p_code: code }), /No voucher/);
await err('students cannot redeem vouchers', rpc(db, stu, 'merchant_redeem_voucher', { p_code: code, p_bill_rm: 50 }), /Only approved merchants/);
const look = await rpc(db, mer, 'merchant_lookup_voucher', { p_code: code.slice(0, 4) + '-' + code.slice(4).toLowerCase() });
ok('merchant looks up by typed code (any case, with dash)', look.status === 'active' && look.student_first_name === 'Sam' && look.student_verified === true);
const look2 = await rpc(db, mer, 'merchant_lookup_voucher', { p_code: 'EXPLORA-V:' + vouchers[0].qr_token });
ok('merchant looks up by QR token', look2.id === look.id);
const red = await rpc(db, mer, 'merchant_redeem_voucher', { p_code: code, p_bill_rm: 50 });
ok('redeem gives cashback capped at RM3', Number(red.cashback_rm) === 3, red.cashback_rm);
await err('redeeming twice is refused', rpc(db, mer, 'merchant_redeem_voucher', { p_code: code, p_bill_rm: 50 }), /Already redeemed/);
p = await as(db, stu, tx => one(tx, 'select cashback_credit_rm from public.profiles where id = $1', [stu.id]));
ok('cashback credited once', Number(p.cashback_credit_rm) === 3);
const tx1 = await as(db, stu, tx => rows(tx, 'select kind from public.wallet_transactions where user_id = $1 order by created_at', [stu.id]));
ok('ledger records each change', JSON.stringify(tx1.map(t => t.kind)) === JSON.stringify(['welcome_bonus', 'purchase_bonus', 'cashback']), JSON.stringify(tx1.map(t => t.kind)));
const stats = await rpc(db, mer, 'merchant_stats');
ok('merchant stats count paid order and redemption', stats.deals[0].orders_paid === 1 && stats.deals[0].redeemed === 1 && Number(stats.deals[0].revenue_rm) === 5);

// ---------- free claim ----------
const free = await as(db, mer, tx => one(tx, `insert into public.deals (merchant_id, title, deal_price_rm, coins_reward) values ($1, 'Free drink upgrade', 0, 5) returning id`, [mrow.id]));
await rpc(db, admin, 'admin_review_deal', { p_deal: free.id, p_approve: true });
const fo = await rpc(db, stu2, 'create_deal_order', { p_deal_id: free.id });
ok('free deal is approved instantly', fo.status === 'approved' && Number(fo.amount_rm) === 0);
ok('free deal voucher is in wallet', (await rpc(db, stu2, 'my_vouchers')).length === 1);
await err('free deal can only be claimed once', rpc(db, stu2, 'create_deal_order', { p_deal_id: free.id }), /already claimed/);

// ---------- quests & companion ----------
await err('cannot claim an unfinished quest', rpc(db, stu, 'claim_quest_reward', { p_quest: 'regular' }), /Finish the quest/);
const cq = await rpc(db, stu, 'claim_quest_reward', { p_quest: 'first-purchase' });
ok('claim quest reward', cq.coins === 50);
await err('claim reward only once', rpc(db, stu, 'claim_quest_reward', { p_quest: 'first-purchase' }), /already claimed/);
await err('cannot afford grad cap', rpc(db, stu, 'purchase_companion_item', { p_item: 'gradcap' }), /more coins/);
const buy = await rpc(db, stu, 'purchase_companion_item', { p_item: 'beanie' });
ok('buy beanie deducts coins server-side', buy.coin_balance === 170 - 120, buy.coin_balance);
await err('cannot buy the same item twice', rpc(db, stu, 'purchase_companion_item', { p_item: 'beanie' }), /already own/);
await err('cannot equip unowned item', rpc(db, stu, 'equip_companion_item', { p_item: 'shades', p_equip: true }), /don't own/);
await err('cannot insert inventory directly', as(db, stu, tx => tx.query(`insert into public.user_inventory (user_id, item_id) values ($1, 'gradcap')`, [stu.id])), /permission denied/);

// saved places
for (const pid of [1, 2, 3, 4, 5]) await as(db, stu, tx => tx.query('insert into public.saved_places (user_id, place_id) values ($1, $2)', [stu.id, pid]));
await err("cannot save into someone else's list", as(db, stu, tx => tx.query('insert into public.saved_places (user_id, place_id) values ($1, 9)', [stu2.id])), /row-level security/);
const sq = await as(db, stu, tx => one(tx, `select * from public.user_quest_progress where user_id = $1 and quest_id = 'save-5'`, [stu.id]));
ok('saving 5 places completes the scout quest', sq.progress === 5 && sq.completed_at != null);

// ---------- promotions ----------
const today = new Date().toISOString().slice(0, 10);
const in2 = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
await err('students cannot buy promotions', rpc(db, stu, 'create_promotion_order', { p_placement: 'featured_banner', p_start: today, p_end: in2, p_headline: 'Hi there' }), /approved merchants/);
await err('promotion cannot start in the past', rpc(db, mer, 'create_promotion_order', { p_placement: 'featured_banner', p_start: '2020-01-01', p_end: in2, p_headline: 'Hi there' }), /past/);
const po = await rpc(db, mer, 'create_promotion_order', { p_placement: 'featured_banner', p_start: today, p_end: in2, p_headline: 'Lunch sets from RM5', p_deal_id: deal.id });
ok('banner fee = 3 days x RM15', Number(po.amount_rm) === 45, po.amount_rm);
ok('promotion not live before payment', (await rpc(db, 'anon', 'live_promotions')).length === 0);
await rpc(db, admin, 'admin_approve_order', { p_order_id: po.id });
const live = await rpc(db, 'anon', 'live_promotions');
ok('approved promotion appears on the public feed', live.length === 1 && live[0].headline === 'Lunch sets from RM5');
await rpc(db, 'anon', 'track_promotion', { p_id: live[0].id, p_kind: 'impression' });
await rpc(db, 'anon', 'track_promotion', { p_id: live[0].id, p_kind: 'click' });
const pr = await as(db, mer, tx => one(tx, 'select impressions, clicks, status from public.promotions where id = $1', [live[0].id]));
ok('impressions and clicks tracked', pr.impressions === 1 && pr.clicks === 1 && pr.status === 'active');
await err('anon cannot read promotions table', as(db, 'anon', tx => rows(tx, 'select * from public.promotions')), /permission denied/);
const prS = await as(db, stu, tx => rows(tx, 'select * from public.promotions'));
ok("students can't read promotion billing rows", prS.length === 0);

// ---------- gateway hook ----------
await err('browser users cannot confirm gateway payments', rpc(db, stu3, 'confirm_gateway_payment', { p_ref: o3.payment_ref_code, p_amount: 5, p_provider: 'x', p_txn_id: '1' }), /permission denied/);
await err('gateway amount mismatch refused', rpc(db, 'service', 'confirm_gateway_payment', { p_ref: o3.payment_ref_code, p_amount: 4, p_provider: 'fpx', p_txn_id: '1' }), /mismatch/);
const gw = await rpc(db, 'service', 'confirm_gateway_payment', { p_ref: o3.payment_ref_code, p_amount: 5, p_provider: 'fpx', p_txn_id: 'T1' });
const gw2 = await rpc(db, 'service', 'confirm_gateway_payment', { p_ref: o3.payment_ref_code, p_amount: 5, p_provider: 'fpx', p_txn_id: 'T1' });
ok('gateway confirmation approves once (idempotent)', gw.status === 'approved' && gw2.id === gw.id && (await rpc(db, stu3, 'my_vouchers')).length === 1);

// ---------- admin ----------
await err('cannot change own role', rpc(db, admin, 'admin_set_role', { p_user_id: admin.id, p_role: 'student' }), /own role/);
await err('student cannot change roles', rpc(db, stu, 'admin_set_role', { p_user_id: stu2.id, p_role: 'admin' }), /Admins only/);
await err('student cannot change payment QR', rpc(db, stu, 'admin_update_settings', { p_qr_url: 'https://evil.test/qr.png', p_recipient: 'X', p_instructions: '', p_banner_rate: null, p_card_rate: null }), /Admins only/);
await err('settings reject javascript: URLs', rpc(db, admin, 'admin_update_settings', { p_qr_url: 'javascript:alert(1)', p_recipient: 'X', p_instructions: '', p_banner_rate: null, p_card_rate: null }), /http/);
const ov = await rpc(db, admin, 'admin_overview');
ok('admin overview totals', Number(ov.revenue_total) === 55 && Number(ov.revenue_promotions) === 45, JSON.stringify({ t: ov.revenue_total, d: ov.revenue_deals, p: ov.revenue_promotions }));
await err('students cannot read the overview', rpc(db, stu, 'admin_overview'), /Admins only/);

// approving the real store suspends the seeded preview listing of the same place
const kha = await create('kha@x.test');
async function create(e) { return createUser(db, e, 'Kha Owner'); }
const km = await rpc(db, kha, 'request_merchant', { ...app, p_name: 'Kha Coffee Roaster', p_place_id: 22 });
await rpc(db, admin, 'admin_review_merchant', { p_merchant_id: km.id, p_approve: true });
const demoKha = await as(db, 'anon', tx => rows(tx, 'select d.id from public.deals d join public.merchants m on m.id = d.merchant_id where m.place_id = 22'));
ok('preview listing hidden once the real store is approved', demoKha.length === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
