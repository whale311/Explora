// Security and behaviour tests for the 20261220 feature migration:
// check-ins + QR cashback, Passport, weekly quests, cosmetics, friends, chat, map pins.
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
const NEW = '20261220000100_features.sql';

// ====================================================================
// Upgrade: a database that already ran the first four migrations + seed
// ====================================================================
{
  const old = await makeDb({ before: '20261220' });
  const u = await createUser(old, 'early@student.monash.edu', 'Early Bird');
  await as(old, u, tx => tx.query('insert into public.saved_places (user_id, place_id) values ($1, 1), ($1, 2)', [u.id]));
  const before = await one(old, 'select coin_balance from public.profiles where id = $1', [u.id]);
  await applyMigration(old, NEW);
  ok('feature migration applies on a database with existing users', true);
  const after = await one(old, 'select coin_balance, username from public.profiles where id = $1', [u.id]);
  ok('existing coins kept, username empty', after.coin_balance === before.coin_balance && after.username === null);
  const qp = await rows(old, `select quest_id, progress, period_start from public.user_quest_progress where user_id = $1`, [u.id]);
  ok('existing quest progress kept as one-time quests', qp.length > 0 && qp.every(r => String(r.period_start).startsWith('2000') || r.period_start.getFullYear?.() === 2000));
  const mq = await rpc(old, u, 'my_quests');
  ok('weekly quests available after upgrade', mq.quests.filter(q => q.period === 'weekly').length === 5);
  ok('save-5 quest progress recounted = 2', mq.quests.find(q => q.id === 'save-5').progress === 2);
  await err('migration is all-or-nothing (second run fails, changes nothing)', applyMigration(old, NEW), /already exists/);
  const items = await one(old, 'select count(*)::int n from public.companion_items');
  ok('items not duplicated by the failed rerun', items.n === 23, items.n);
}

// ====================================================================
// Fresh database with everything
// ====================================================================
const db = await makeDb();
const admin = await createUser(db, 'admin@explora.test', 'Ada Admin');
await db.query(`update public.profiles set role = 'admin' where id = $1`, [admin.id]);
const sam = await createUser(db, 'sam@student.monash.edu', 'Sam Tan');
const lee = await createUser(db, 'lee@gmail.com', 'Lee Wong');
const kim = await createUser(db, 'kim@student.monash.edu', 'Kim Lim');
const mer = await createUser(db, 'owner@cafe.test', 'Mia Owner');
const mer2 = await createUser(db, 'other@shop.test', 'Other Owner');

const app = { p_name: 'Mia Café', p_category: 'Cafe', p_zone: 'SS15', p_place_id: null, p_walk_time_mins: 12,
  p_description: 'Coffee', p_address: 'SS15', p_contact_name: 'Mia', p_contact_phone: '+60123456789', p_business_reg_no: '' };
const store = await rpc(db, mer, 'request_merchant', app);
await rpc(db, admin, 'admin_review_merchant', { p_merchant_id: store.id, p_approve: true });
const store2 = await rpc(db, mer2, 'request_merchant', { ...app, p_name: 'Other Shop' });
await rpc(db, admin, 'admin_review_merchant', { p_merchant_id: store2.id, p_approve: true });

// ---------- grants ----------
await err('anon cannot open a passport', rpc(db, 'anon', 'my_passport'), /permission denied/);
const pr = await as(db, 'anon', tx => rows(tx, 'select id from public.passport_rewards'));
ok('anyone can read the passport reward list', pr.length === 5);
await err('private quest counter not callable', as(db, sam, tx => tx.query(`select private.quest_count($1, 'purchase', now())`, [sam.id])), /permission denied/);
await err('students cannot read check-in codes', as(db, sam, tx => rows(tx, 'select * from public.checkins')), /permission denied/);
await err('students cannot read message reports', as(db, sam, tx => rows(tx, 'select * from public.message_reports')), /permission denied/);
await err('students cannot write stamps directly', as(db, sam, tx => tx.query(`insert into public.passport_stamps (user_id, merchant_id, source) values ($1, $2, 'checkin')`, [sam.id, store.id])), /permission denied/);
const vchk = await rpc(db, sam, 'my_vouchers');
ok('older functions still callable after the grant reset', Array.isArray(vchk));

// ====================================================================
// Check-ins and QR cashback
// ====================================================================
await err('students cannot create check-in codes', rpc(db, sam, 'merchant_create_checkin', { p_bill_rm: 10 }), /Only approved merchants/);
await err('merchant cannot set check-in cashback above 30%', as(db, mer, tx => tx.query('update public.merchants set checkin_cashback_pct = 50 where id = $1', [store.id])), /check constraint/);
await as(db, mer, tx => tx.query('update public.merchants set checkin_cashback_pct = 10, checkin_cashback_cap_rm = 5 where id = $1', [store.id]));
const c1 = await rpc(db, mer, 'merchant_create_checkin', { p_bill_rm: 30 });
ok('check-in code: 6 characters, 10 min, RM3.00 cashback (10% of RM30)', /^[A-Z2-9]{6}$/.test(c1.code) && Number(c1.cashback_rm) === 3 && c1.coins === 10, JSON.stringify({ code: c1.code, cb: c1.cashback_rm }));
const cBig = await rpc(db, mer, 'merchant_create_checkin', { p_bill_rm: 400 });
ok('check-in cashback capped by the store (RM5)', Number(cBig.cashback_rm) === 5);
await err('bill of RM0 rejected', rpc(db, mer, 'merchant_create_checkin', { p_bill_rm: 0 }), /between RM0.01/);
const cNoBill = await rpc(db, mer, 'merchant_create_checkin', {});
ok('check-in without a bill: stamp only, no cashback', Number(cNoBill.cashback_rm) === 0);

await err('anon cannot check in', rpc(db, 'anon', 'student_checkin', { p_code: c1.code }), /permission denied/);
await err('wrong code', rpc(db, sam, 'student_checkin', { p_code: 'ZZZZZZ' }), /isn't valid/);
await err('voucher QR scanned by mistake', rpc(db, sam, 'student_checkin', { p_code: 'EXPLORA-V:abc' }), /voucher QR/);
await err('owner cannot check in at own store', rpc(db, mer, 'student_checkin', { p_code: c1.code }), /own store/);
const typed = c1.code.slice(0, 3).toLowerCase() + '-' + c1.code.slice(3).toLowerCase();
const r1 = await rpc(db, sam, 'student_checkin', { p_code: typed });
ok('student checks in by typing the code (any case, with dash)', r1.merchant_name === 'Mia Café' && r1.first_visit === true && r1.places === 1);
ok('check-in gives RM3.00 cashback and 10 coins', Number(r1.cashback_rm) === 3 && r1.coins === 10);
ok('first reward is ready', r1.reward_ready === true && r1.next_reward.id === 'places-1');
let sp = await one(db, 'select coin_balance, cashback_credit_rm from public.profiles where id = $1', [sam.id]);
ok('balance: 100 + 10 coins, RM3.00 cashback', sp.coin_balance === 110 && Number(sp.cashback_credit_rm) === 3);
await err('same code cannot be used twice', rpc(db, lee, 'student_checkin', { p_code: c1.code }), /already been used/);
await err('one stamp per store per day', rpc(db, sam, 'student_checkin', { p_code: cBig.code }), /today's stamp/);
const st = await rpc(db, mer, 'merchant_checkin_status', { p_id: cBig.id });
ok('code stays unused after a refused check-in', st.claimed === false && st.expired === false);
const r2 = await rpc(db, lee, 'student_checkin', { p_code: 'EXPLORA-C:' + cBig.token });
ok('student checks in by scanning the QR token', r2.places === 1 && Number(r2.cashback_rm) === 5);
const st2 = await rpc(db, mer, 'merchant_checkin_status', { p_id: cBig.id });
ok('merchant sees who checked in (first name only)', st2.claimed === true && st2.student_first_name === 'Lee');
await err("other merchants can't see this code", rpc(db, mer2, 'merchant_checkin_status', { p_id: cBig.id }), /not found/);
await db.query(`update public.checkins set expires_at = now() - interval '1 second' where id = $1`, [cNoBill.id]);
await err('expired code refused', rpc(db, kim, 'student_checkin', { p_code: cNoBill.code }), /expired/);
const rc = await rpc(db, mer, 'merchant_recent_checkins');
ok('merchant check-in history', rc.total === 2 && rc.today === 2 && Number(rc.cashback_rm) === 8 && rc.recent.length === 2);
for (let i = 0; i < 10; i++) { try { await rpc(db, mer2, 'merchant_create_checkin', {}); } catch { /* counted below */ } }
await err('at most 10 open codes per store', rpc(db, mer2, 'merchant_create_checkin', {}), /10 open/);
const cancelMe = await one(db, `select id from public.checkins where merchant_id = $1 and claimed_at is null limit 1`, [store2.id]);
await rpc(db, mer2, 'merchant_cancel_checkin', { p_id: cancelMe.id });
const cancelled = await rpc(db, mer2, 'merchant_checkin_status', { p_id: cancelMe.id });
ok('merchant can cancel an open code', cancelled.expired === true);

// ====================================================================
// Passport
// ====================================================================
const ownStamps = await as(db, sam, tx => rows(tx, 'select * from public.passport_stamps'));
ok('students see only their own stamps', ownStamps.length === 1 && ownStamps[0].user_id === sam.id);
// pretend Sam's stamp was last week, so he can visit again today
await db.query(`update public.passport_stamps set stamped_on = stamped_on - 8, created_at = created_at - interval '8 days' where user_id = $1`, [sam.id]);
const c3 = await rpc(db, mer, 'merchant_create_checkin', {});
const r3 = await rpc(db, sam, 'student_checkin', { p_code: c3.code });
ok('repeat visit on another day: new stamp, same place', r3.first_visit === false && r3.places === 1);
let pp = await rpc(db, sam, 'my_passport');
ok('passport: 1 place, 2 visits', pp.places === 1 && pp.visits === 2 && pp.stamps[0].visits === 2);
const rew1 = await rpc(db, sam, 'claim_passport_reward', { p_reward: 'places-1' });
ok('claim first-stamp reward: +20 coins', rew1.coins === 20);
await err('cannot claim a reward twice', rpc(db, sam, 'claim_passport_reward', { p_reward: 'places-1' }), /already claimed/);
await err('cannot claim before collecting enough places', rpc(db, sam, 'claim_passport_reward', { p_reward: 'places-3' }), /2 more places/);
await err('passport-only items cannot be bought', rpc(db, sam, 'purchase_companion_item', { p_item: 'cape' }), /Passport reward/);
// four more places (preview merchants), stamped today
const demos = await rows(db, 'select id from public.merchants where is_demo order by name limit 4');
for (const d of demos) await db.query(`insert into public.passport_stamps (user_id, merchant_id, source) values ($1, $2, 'checkin')`, [sam.id, d.id]);
await rpc(db, sam, 'claim_passport_reward', { p_reward: 'places-3' });
const rew5 = await rpc(db, sam, 'claim_passport_reward', { p_reward: 'places-5' });
ok('5 places: coins + Passport Cape', rew5.coins === 80 && rew5.item === 'cape');
const inv = await as(db, sam, tx => rows(tx, `select item_id, equipped from public.user_inventory where item_id = 'cape'`));
ok('cape added to the closet, not forced on', inv.length === 1 && inv[0].equipped === false);
await rpc(db, sam, 'equip_companion_item', { p_item: 'cape', p_equip: true });
ok('reward item can be worn', (await one(db, `select equipped from public.user_inventory where user_id = $1 and item_id = 'cape'`, [sam.id])).equipped === true);
const bought = await rpc(db, sam, 'purchase_companion_item', { p_item: 'bg-campus' });
ok('new background cosmetics can be bought', bought.item === 'bg-campus');

// voucher redemption also stamps the passport
const freeDeal = await as(db, mer, tx => one(tx, `insert into public.deals (merchant_id, title, deal_price_rm, coins_reward) values ($1, 'Free cookie', 0, 5) returning id`, [store.id]));
if (await one(db, `select 1 from pg_type where typname = 'deal_review'`)) await rpc(db, admin, 'admin_review_deal', { p_deal: freeDeal.id, p_approve: true });
await rpc(db, kim, 'create_deal_order', { p_deal_id: freeDeal.id });
const kv = await one(db, 'select redemption_code from public.user_vouchers where user_id = $1', [kim.id]);
await rpc(db, mer, 'merchant_redeem_voucher', { p_code: kv.redemption_code });
const kp = await rpc(db, kim, 'my_passport');
ok('using a voucher at the store gives a stamp', kp.places === 1 && kp.stamps[0].name === 'Mia Café');

// ====================================================================
// Weekly quests
// ====================================================================
let mq = await rpc(db, sam, 'my_quests');
const wk = id => mq.quests.find(q => q.id === id);
ok('my_quests reports the week and reset time', !!mq.week_start && !!mq.resets_at && new Date(mq.resets_at) > new Date());
ok('weekly check-in quest counts different places this week (capped at 2)', wk('wk-checkin-2').progress === 2, JSON.stringify(wk('wk-checkin-2')));
const cq = await rpc(db, sam, 'claim_quest_reward', { p_quest: 'wk-checkin-2' });
ok('claim weekly quest: +60 coins', cq.coins === 60);
await err('weekly quest claimed once per week', rpc(db, sam, 'claim_quest_reward', { p_quest: 'wk-checkin-2' }), /already claimed/);
await rpc(db, sam, 'claim_quest_reward', { p_quest: 'first-checkin' });
ok('one-time check-in quest claimed', true);
await err('unfinished weekly quest cannot be claimed', rpc(db, sam, 'claim_quest_reward', { p_quest: 'wk-purchase-1' }), /Finish the quest/);
// a new week starts: move this week's activity and claims back 7 days
await db.query(`update public.passport_stamps set created_at = created_at - interval '7 days' where user_id = $1`, [sam.id]);
await db.query(`update public.user_quest_progress set period_start = period_start - 7 where user_id = $1 and period_start > '2000-01-01'`, [sam.id]);
mq = await rpc(db, sam, 'my_quests');
ok('next week: weekly quest starts again at 0, unclaimed', wk('wk-checkin-2').progress === 0 && wk('wk-checkin-2').claimed === false);
ok('one-time quests stay claimed', wk('first-checkin').claimed === true);
await err('new week: must do it again', rpc(db, sam, 'claim_quest_reward', { p_quest: 'wk-checkin-2' }), /Finish the quest/);
// save quest: unsaving and saving the same place again can't be farmed
await as(db, sam, tx => tx.query('insert into public.saved_places (user_id, place_id) values ($1, 10), ($1, 11)', [sam.id]));
await as(db, sam, tx => tx.query('delete from public.saved_places where user_id = $1 and place_id = 11', [sam.id]));
await as(db, sam, tx => tx.query('insert into public.saved_places (user_id, place_id) values ($1, 11)', [sam.id]));
mq = await rpc(db, sam, 'my_quests');
ok('weekly save quest counts places, not clicks (2 of 3)', wk('wk-save-3').progress === 2, String(wk('wk-save-3').progress));

// ====================================================================
// Usernames and friends
// ====================================================================
await err('friend request needs your own username first', rpc(db, sam, 'send_friend_request', { p_username: 'lee' }), /Choose your username/);
await err('username too short', rpc(db, sam, 'set_username', { p_username: 'ab' }), /3 to 20/);
await err('username with spaces', rpc(db, sam, 'set_username', { p_username: 'sam tan' }), /3 to 20/);
await err('reserved username', rpc(db, sam, 'set_username', { p_username: 'Admin' }), /reserved/);
ok('username saved in lower case', (await rpc(db, sam, 'set_username', { p_username: '@Sam_Tan' })) === 'sam_tan');
await err('username taken', rpc(db, lee, 'set_username', { p_username: 'SAM_TAN' }), /taken/);
await rpc(db, lee, 'set_username', { p_username: 'lee_wong' });
await rpc(db, kim, 'set_username', { p_username: 'kimlim' });
await err('student cannot set username by direct update', as(db, sam, tx => tx.query(`update public.profiles set username = 'x_hack' where id = $1`, [sam.id])), /permission denied/);
ok('search needs 3 characters', (await rpc(db, lee, 'search_users', { p_query: 'sa' })).length === 0);
const found = await rpc(db, lee, 'search_users', { p_query: '@sam' });
ok('search finds by username, without email', found.length === 1 && found[0].username === 'sam_tan' && !('email' in found[0]) && found[0].relationship === 'none');
ok('search result shows the companion', found[0].species === 'cat' && found[0].equipped.includes('cape'));
ok('friend request sent', (await rpc(db, sam, 'send_friend_request', { p_username: 'lee_wong' })) === 'sent');
await err('duplicate request', rpc(db, sam, 'send_friend_request', { p_username: 'lee_wong' }), /already sent/);
await err('request to yourself', rpc(db, sam, 'send_friend_request', { p_username: 'sam_tan' }), /That's you/);
await err('request to unknown user', rpc(db, sam, 'send_friend_request', { p_username: 'nobody_here' }), /No one/);
let lf = await rpc(db, lee, 'my_friends');
ok('incoming request listed', lf.incoming.length === 1 && lf.incoming[0].user.username === 'sam_tan');
ok('requesting back accepts it', (await rpc(db, lee, 'send_friend_request', { p_username: 'sam_tan' })) === 'accepted');
lf = await rpc(db, lee, 'my_friends');
ok('now friends', lf.friends.length === 1 && lf.friends[0].username === 'sam_tan');
mq = await rpc(db, lee, 'my_quests');
ok('weekly friend quest done for both', wk('wk-friend-1').progress === 1 && (await rpc(db, sam, 'my_quests')).quests.find(q => q.id === 'wk-friend-1').progress === 1);
// decline, then accept
await rpc(db, kim, 'send_friend_request', { p_username: 'sam_tan' });
let sf = await rpc(db, sam, 'my_friends');
await rpc(db, sam, 'respond_friend_request', { p_request: sf.incoming[0].id, p_accept: false });
sf = await rpc(db, sam, 'my_friends');
ok('declined request removed', sf.incoming.length === 0 && sf.friends.length === 1);
await rpc(db, kim, 'send_friend_request', { p_username: 'sam_tan' });
sf = await rpc(db, sam, 'my_friends');
await err("can't accept a request sent to someone else", rpc(db, lee, 'respond_friend_request', { p_request: sf.incoming[0].id, p_accept: true }), /no longer waiting/);
await rpc(db, sam, 'respond_friend_request', { p_request: sf.incoming[0].id, p_accept: true });
sf = await rpc(db, sam, 'my_friends');
ok('accepted request: 2 friends', sf.friends.length === 2);
const kimSees = await as(db, kim, tx => rows(tx, 'select * from public.friendships'));
ok("others' friendships are private", kimSees.length === 1);

// ====================================================================
// Chats
// ====================================================================
const dm = await rpc(db, sam, 'open_direct_chat', { p_user: lee.id });
ok('direct chat opened', !!dm);
ok('opening it again returns the same chat', (await rpc(db, lee, 'open_direct_chat', { p_user: sam.id })) === dm);
await err('cannot message a non-friend', rpc(db, sam, 'open_direct_chat', { p_user: mer.id }), /only message your friends/);
await err('empty message', rpc(db, sam, 'send_message', { p_chat: dm, p_body: '   ' }), /Type a message/);
await err('message over 1000 characters', rpc(db, sam, 'send_message', { p_chat: dm, p_body: 'x'.repeat(1001) }), /1000/);
const m1 = await rpc(db, sam, 'send_message', { p_chat: dm, p_body: '  Lunch at Mia Café? <b>hi</b> ' });
ok('message sent and trimmed (stored as text)', m1.body === 'Lunch at Mia Café? <b>hi</b>');
await err('outsider cannot post', rpc(db, kim, 'send_message', { p_chat: dm, p_body: 'hey' }), /Chat not found/);
await err('cannot insert messages directly', as(db, sam, tx => tx.query(`insert into public.messages (chat_id, user_id, body) values ($1, $2, 'x')`, [dm, sam.id])), /permission denied/);
ok('member reads the message', (await as(db, lee, tx => rows(tx, 'select * from public.messages where chat_id = $1', [dm]))).length === 1);
ok("outsider can't read it", (await as(db, kim, tx => rows(tx, 'select * from public.messages where chat_id = $1', [dm]))).length === 0);
ok("outsider can't see the chat or members", (await as(db, kim, tx => rows(tx, 'select * from public.chat_members where chat_id = $1', [dm]))).length === 0);
ok('admins cannot browse private chats either', (await as(db, admin, tx => rows(tx, 'select * from public.messages'))).length === 0);
await err('anon cannot read messages', as(db, 'anon', tx => rows(tx, 'select * from public.messages')), /permission denied/);
let lc = await rpc(db, lee, 'my_chats');
ok('chat list: unread 1, shows the other person', lc[0].unread === 1 && lc[0].other.username === 'sam_tan' && lc[0].last.sender === 'Sam Tan');
ok('unread badge count', (await rpc(db, lee, 'chat_unread_count')) === 1);
await rpc(db, lee, 'mark_chat_read', { p_chat: dm });
ok('marked read', (await rpc(db, lee, 'chat_unread_count')) === 0);
for (let i = 0; i < 19; i++) await rpc(db, sam, 'send_message', { p_chat: dm, p_body: 'msg ' + i });
await err('rate limit: 20 messages a minute', rpc(db, sam, 'send_message', { p_chat: dm, p_body: 'one too many' }), /too fast/);
await db.query(`update public.messages set created_at = created_at - interval '2 minutes' where user_id = $1`, [sam.id]);

// groups
await err('group needs a name', rpc(db, sam, 'create_group_chat', { p_name: ' ', p_members: [lee.id] }), /name/);
await err('only friends can be added', rpc(db, lee, 'create_group_chat', { p_name: 'Study', p_members: [sam.id, kim.id] }), /only add your friends/);
const grp = await rpc(db, sam, 'create_group_chat', { p_name: 'Lunch crew', p_members: [lee.id] });
let info = await rpc(db, lee, 'chat_info', { p_chat: grp });
ok('group created: owner + member, system message', info.kind === 'group' && info.members.length === 2 && info.my_role === 'member');
const g1 = await rpc(db, lee, 'send_message', { p_chat: grp, p_body: 'before Kim joined' });
await db.query(`update public.messages set created_at = created_at - interval '1 second' where chat_id = $1`, [grp]);
await rpc(db, sam, 'add_chat_members', { p_chat: grp, p_members: [kim.id] });
const kimMsgs = await as(db, kim, tx => rows(tx, 'select body from public.messages where chat_id = $1', [grp]));
ok("new member doesn't see older messages", !kimMsgs.some(m => m.body === 'before Kim joined') && kimMsgs.some(m => /added Kim Lim/.test(m.body)), JSON.stringify(kimMsgs));
const g2 = await rpc(db, lee, 'send_message', { p_chat: grp, p_body: 'Kim, Mia Café at 1?' });
ok('new member sees new messages', (await as(db, kim, tx => rows(tx, 'select id from public.messages where id = $1', [g2.id]))).length === 1);
await err('cannot delete someone else\'s message', rpc(db, kim, 'delete_message', { p_id: g2.id }), /own messages/);
await rpc(db, lee, 'delete_message', { p_id: g1.id });
ok('own message deleted (text replaced)', (await one(db, 'select body, deleted_at from public.messages where id = $1', [g1.id])).deleted_at !== null);
await err('cannot report own message', rpc(db, lee, 'report_message', { p_id: g2.id, p_reason: 'test' }), /can't report/);
await err('report needs a reason', rpc(db, kim, 'report_message', { p_id: g2.id, p_reason: 'x' }), /3 to 300/);
await rpc(db, kim, 'report_message', { p_id: g2.id, p_reason: 'Spam' });
await err('students cannot list reports', rpc(db, kim, 'admin_list_reports', {}), /Admins only/);
const reps = await rpc(db, admin, 'admin_list_reports', {});
ok('admin sees the report with a copy of the message', reps.length === 1 && reps[0].body === 'Kim, Mia Café at 1?' && reps[0].reason === 'Spam');
await rpc(db, admin, 'admin_resolve_report', { p_report: reps[0].id, p_delete_message: true });
ok('admin removed the message', /removed by the Explora team/.test((await one(db, 'select body from public.messages where id = $1', [g2.id])).body));
ok('report resolved', (await rpc(db, admin, 'admin_list_reports', {})).length === 0);
await rpc(db, sam, 'rename_chat', { p_chat: grp, p_name: 'Lunch gang' });
await rpc(db, sam, 'leave_chat', { p_chat: grp });
info = await rpc(db, lee, 'chat_info', { p_chat: grp });
ok('owner left: ownership passes on', info.my_role === 'owner' && info.name === 'Lunch gang');
ok('after leaving, no more access', (await as(db, sam, tx => rows(tx, 'select id from public.messages where chat_id = $1', [grp]))).length === 0);
await err('left member cannot post', rpc(db, sam, 'send_message', { p_chat: grp, p_body: 'hi' }), /Chat not found/);
await err("can't leave a direct chat", rpc(db, sam, 'leave_chat', { p_chat: dm }), /direct chat/);

// blocking
await rpc(db, sam, 'block_user', { p_user: lee.id });
await err('blocked: cannot message', rpc(db, lee, 'send_message', { p_chat: dm, p_body: 'hello?' }), /can't message/);
ok('blocked: friendship removed', (await rpc(db, sam, 'my_friends')).friends.every(f => f.id !== lee.id));
await err('blocked: cannot send a new request', rpc(db, lee, 'send_friend_request', { p_username: 'sam_tan' }), /can't send/);
ok('blocked: hidden from their search', (await rpc(db, lee, 'search_users', { p_query: 'sam_tan' })).length === 0);
ok('chat says replying is off', (await rpc(db, sam, 'chat_info', { p_chat: dm })).can_send === false);
await rpc(db, sam, 'unblock_user', { p_user: lee.id });
await err('unblocked but no longer friends: still cannot reply', rpc(db, sam, 'send_message', { p_chat: dm, p_body: 'sorry' }), /no longer friends/);

// ====================================================================
// Map pins
// ====================================================================
const pin = await as(db, sam, tx => one(tx, `insert into public.user_pins (lat, lng, label, note, icon, color) values (3.065, 101.60, '  Study spot ', 'quiet table', 'study', 'blue') returning *`));
ok('pin saved to own account, label trimmed', pin.user_id === sam.id && pin.label === 'Study spot');
ok("other users can't see it", (await as(db, lee, tx => rows(tx, 'select * from public.user_pins'))).length === 0);
const hij = await as(db, lee, tx => tx.query(`update public.user_pins set label = 'mine' where id = $1`, [pin.id]));
ok("other users can't edit it", hij.affectedRows === 0);
await err("can't create a pin for someone else", as(db, lee, tx => tx.query(`insert into public.user_pins (user_id, lat, lng, label) values ($1, 3.06, 101.6, 'x')`, [sam.id])), /permission denied/);
await err('pin must be near Sunway', as(db, sam, tx => tx.query(`insert into public.user_pins (lat, lng, label) values (1.35, 103.8, 'Singapore')`)), /check constraint/);
await err('pin needs a label', as(db, sam, tx => tx.query(`insert into public.user_pins (lat, lng, label) values (3.06, 101.6, '  ')`)), /check constraint/);
await as(db, sam, async tx => { for (let i = 0; i < 99; i++) await tx.query(`insert into public.user_pins (lat, lng, label) values (3.06, 101.6, $1)`, ['p' + i]); });
await err('at most 100 pins', as(db, sam, tx => tx.query(`insert into public.user_pins (lat, lng, label) values (3.06, 101.6, 'one more')`)), /100 pins/);
await as(db, sam, tx => tx.query('delete from public.user_pins where id = $1', [pin.id]));
ok('own pin deleted', (await one(db, 'select count(*)::int n from public.user_pins where id = $1', [pin.id])).n === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
