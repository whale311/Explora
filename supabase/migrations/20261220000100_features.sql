-- Explora feature pack: Passport check-ins with QR cashback, weekly quests,
-- more companion cosmetics, friends and group chat, personal map pins.
--
-- Run this ONCE, after the four 20261219 migrations (and seed.sql).
-- It keeps existing users, coins, orders and vouchers.
-- Same rules as before: Row Level Security on every table, and every change to
-- coins, cashback, stamps, quests, friendships or chats goes through a
-- SECURITY DEFINER function that checks the caller.

-- ===========================================================================
-- 1. Companion cosmetics: backgrounds, rarity, Passport-only items
-- ===========================================================================
alter table public.companion_items drop constraint if exists companion_items_slot_check;
alter table public.companion_items add constraint companion_items_slot_check
  check (slot in ('hat', 'glasses', 'outfit', 'background'));
alter table public.companion_items add column rarity text not null default 'common'
  check (rarity in ('common', 'rare', 'epic', 'exclusive'));
alter table public.companion_items add column unlock text check (unlock in ('passport')); -- null: buy with coins

update public.companion_items set rarity = 'rare' where id in ('bucket', 'stars', 'varsity', 'vest');
update public.companion_items set rarity = 'epic' where id = 'gradcap';

-- Pixel art for each id is in web/js/pixel.js
insert into public.companion_items (id, name, slot, price_coins, sort, rarity, unlock) values
  ('partyhat',      'Party Hat',          'hat',        90,  10, 'common',    null),
  ('chef',          'Chef Hat',           'hat',        160, 11, 'rare',      null),
  ('songkok',       'Songkok',            'hat',        200, 12, 'rare',      null),
  ('crown',         'Explorer Crown',     'hat',        0,   13, 'exclusive', 'passport'),
  ('hearts',        'Heart Glasses',      'glasses',    160, 20, 'rare',      null),
  ('monocle',       'Monocle',            'glasses',    220, 21, 'epic',      null),
  ('raincoat',      'Raincoat',           'outfit',     150, 30, 'common',    null),
  ('batik',         'Batik Shirt',        'outfit',     240, 31, 'rare',      null),
  ('cape',          'Passport Cape',      'outfit',     0,   32, 'exclusive', 'passport'),
  ('bg-campus',     'Campus Lawn',        'background', 80,  40, 'common',    null),
  ('bg-stars',      'Starry Night',       'background', 120, 41, 'common',    null),
  ('bg-lagoon',     'Lagoon Sunset',      'background', 150, 42, 'rare',      null),
  ('bg-market',     'Night Market',       'background', 200, 43, 'epic',      null),
  ('bg-passport',   'Golden Passport',    'background', 0,   44, 'exclusive', 'passport')
on conflict (id) do nothing;

-- ===========================================================================
-- 2. Wallet ledger: new kinds
-- ===========================================================================
alter table public.wallet_transactions drop constraint if exists wallet_transactions_kind_check;
alter table public.wallet_transactions add constraint wallet_transactions_kind_check
  check (kind in ('welcome_bonus', 'purchase_bonus', 'quest_reward', 'companion_purchase', 'cashback',
                  'checkin_bonus', 'passport_reward'));

-- ===========================================================================
-- 3. Check-ins (the merchant shows a one-time QR, the student scans it)
-- ===========================================================================
alter table public.merchants add column checkin_cashback_pct numeric(5,2) not null default 0
  check (checkin_cashback_pct between 0 and 30);
alter table public.merchants add column checkin_cashback_cap_rm numeric(10,2)
  check (checkin_cashback_cap_rm is null or checkin_cashback_cap_rm between 0 and 20);

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  code text not null unique,              -- 6 characters, typed by the student
  token text not null unique,             -- secret inside the QR
  bill_rm numeric(10,2) check (bill_rm is null or bill_rm between 0.01 and 5000),
  cashback_rm numeric(10,2) not null default 0 check (cashback_rm >= 0),
  coins integer not null default 0 check (coins >= 0),
  expires_at timestamptz not null,
  claimed_by uuid references public.profiles (id) on delete set null,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);
create index checkins_merchant_idx on public.checkins (merchant_id, created_at desc);
create index checkins_claimed_by_idx on public.checkins (claimed_by, claimed_at desc);

-- ===========================================================================
-- 4. Passport: one stamp per store per day; milestone rewards
-- ===========================================================================
create table public.passport_stamps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  source text not null check (source in ('checkin', 'voucher')),
  ref_id uuid,
  stamped_on date not null default ((now() at time zone 'Asia/Kuala_Lumpur')::date),
  created_at timestamptz not null default now(),
  unique (user_id, merchant_id, stamped_on)
);
create index passport_stamps_user_idx on public.passport_stamps (user_id, created_at desc);

create table public.passport_rewards (
  id text primary key,
  title text not null,
  places_needed integer not null check (places_needed > 0),
  reward_coins integer not null default 0 check (reward_coins >= 0),
  reward_item text references public.companion_items (id),
  sort integer not null default 0
);
create table public.user_passport_claims (
  user_id uuid not null references public.profiles (id) on delete cascade,
  reward_id text not null references public.passport_rewards (id) on delete cascade,
  claimed_at timestamptz not null default now(),
  primary key (user_id, reward_id)
);

insert into public.passport_rewards (id, title, places_needed, reward_coins, reward_item, sort) values
  ('places-1',  'First stamp',       1,  20,  null,          0),
  ('places-3',  'Getting around',    3,  50,  null,          1),
  ('places-5',  'Local',             5,  80,  'cape',        2),
  ('places-10', 'Sunway explorer',   10, 150, 'crown',       3),
  ('places-20', 'Passport legend',   20, 300, 'bg-passport', 4)
on conflict (id) do nothing;

-- ===========================================================================
-- 5. Weekly quests (reset every Monday 00:00 Malaysia time)
-- ===========================================================================
alter table public.quests add column period text not null default 'once' check (period in ('once', 'weekly'));
alter table public.quests drop constraint if exists quests_event_check;
alter table public.quests add constraint quests_event_check
  check (event in ('purchase', 'redeem', 'save_place', 'checkin', 'add_friend'));
alter table public.user_quest_progress add column period_start date not null default '2000-01-01';
alter table public.user_quest_progress drop constraint user_quest_progress_pkey;
alter table public.user_quest_progress add primary key (user_id, quest_id, period_start);

insert into public.quests (id, title, description, event, target, reward_coins, sort, period) values
  ('first-checkin',   'First stamp',        'Check in at a store with your Passport.',        'checkin',    1, 30, 5,  'once'),
  ('wk-checkin-2',    'Out and about',      'Check in at 2 different places this week.',      'checkin',    2, 60, 20, 'weekly'),
  ('wk-redeem-1',     'Use it',             'Use a voucher at a store this week.',            'redeem',     1, 40, 21, 'weekly'),
  ('wk-purchase-1',   'Treat yourself',     'Buy a paid student deal this week.',             'purchase',   1, 50, 22, 'weekly'),
  ('wk-save-3',       'Wishlist',           'Save 3 places you want to try this week.',       'save_place', 3, 20, 23, 'weekly'),
  ('wk-friend-1',     'Better together',    'Make a new friend on Explora this week.',        'add_friend', 1, 25, 24, 'weekly')
on conflict (id) do nothing;

-- ===========================================================================
-- 6. Friends, blocks, chats, messages, reports
-- ===========================================================================
alter table public.profiles add column username text
  check (username is null or username ~ '^[a-z0-9_]{3,20}$');
create unique index profiles_username_key on public.profiles (username);

create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (requester <> addressee)
);
create unique index friendships_pair_key on public.friendships (least(requester, addressee), greatest(requester, addressee));
create index friendships_addressee_idx on public.friendships (addressee, status);

create table public.user_blocks (
  blocker uuid not null references public.profiles (id) on delete cascade,
  blocked uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);

create table public.chats (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct', 'group')),
  name text check (name is null or char_length(name) between 1 and 40),
  direct_key text unique,                 -- "<uuid>:<uuid>" (sorted) for direct chats
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table public.chat_members (
  chat_id uuid not null references public.chats (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  last_read_at timestamptz not null default now(),
  primary key (chat_id, user_id)
);
create index chat_members_user_idx on public.chat_members (user_id) where left_at is null;

create table public.messages (
  id bigint generated always as identity primary key,
  chat_id uuid not null references public.chats (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,  -- null: system message
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index messages_chat_idx on public.messages (chat_id, id desc);
create index messages_user_recent_idx on public.messages (user_id, created_at desc);

create table public.message_reports (
  id uuid primary key default gen_random_uuid(),
  message_id bigint not null references public.messages (id) on delete cascade,
  reporter uuid not null references public.profiles (id) on delete cascade,
  reason text not null check (char_length(reason) between 3 and 300),
  body_snapshot text not null,
  sender uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id),
  action text check (action in ('dismissed', 'deleted')),
  unique (message_id, reporter)
);

-- Live updates for open chats (Supabase Realtime). Skipped where it doesn't exist.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

-- ===========================================================================
-- 7. Personal map pins
-- ===========================================================================
create table public.user_pins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  lat double precision not null check (lat between 2.9 and 3.25),
  lng double precision not null check (lng between 101.45 and 101.75),
  label text not null check (char_length(trim(label)) between 1 and 40),
  note text not null default '' check (char_length(note) <= 200),
  icon text not null default 'star' check (icon in ('star', 'home', 'food', 'study', 'meet', 'heart', 'flag')),
  color text not null default 'orange' check (color in ('orange', 'green', 'blue', 'pink', 'purple')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index user_pins_user_idx on public.user_pins (user_id);

create or replace function private.user_pins_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and (select count(*) from public.user_pins where user_id = new.user_id) >= 100 then
    raise exception 'You can keep up to 100 pins. Delete some first.';
  end if;
  new.label := trim(new.label);
  new.updated_at := now();
  return new;
end $$;
create trigger user_pins_guard before insert or update on public.user_pins
  for each row execute function private.user_pins_guard();

-- ===========================================================================
-- 8. Row Level Security and grants for the new tables
-- ===========================================================================
alter table public.checkins             enable row level security;
alter table public.passport_stamps      enable row level security;
alter table public.passport_rewards     enable row level security;
alter table public.user_passport_claims enable row level security;
alter table public.friendships          enable row level security;
alter table public.user_blocks          enable row level security;
alter table public.chats                enable row level security;
alter table public.chat_members         enable row level security;
alter table public.messages             enable row level security;
alter table public.message_reports      enable row level security;
alter table public.user_pins            enable row level security;

-- Supabase grants everything on new tables by default: start from nothing.
revoke all on public.checkins, public.passport_stamps, public.passport_rewards, public.user_passport_claims,
              public.friendships, public.user_blocks, public.chats, public.chat_members, public.messages,
              public.message_reports, public.user_pins
  from anon, authenticated;

-- membership helpers used by the policies (definer: no policy recursion)
create or replace function public.chat_joined_at(p_chat uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select joined_at from public.chat_members
   where chat_id = p_chat and user_id = auth.uid() and left_at is null;
$$;
create or replace function public.is_chat_member(p_chat uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.chat_joined_at(p_chat) is not null;
$$;

create policy "passport_rewards: public" on public.passport_rewards for select to anon, authenticated using (true);
create policy "passport_stamps: own" on public.passport_stamps for select to authenticated using (user_id = (select auth.uid()));
create policy "friendships: own" on public.friendships for select to authenticated
  using (requester = (select auth.uid()) or addressee = (select auth.uid()));
create policy "user_blocks: own" on public.user_blocks for select to authenticated using (blocker = (select auth.uid()));
create policy "chats: members" on public.chats for select to authenticated using (public.is_chat_member(id));
create policy "chat_members: members" on public.chat_members for select to authenticated using (public.is_chat_member(chat_id));
-- members read messages sent since they joined
create policy "messages: members since joining" on public.messages for select to authenticated
  using (created_at >= public.chat_joined_at(chat_id));
create policy "user_pins: own read" on public.user_pins for select to authenticated using (user_id = (select auth.uid()));
create policy "user_pins: own insert" on public.user_pins for insert to authenticated with check (user_id = (select auth.uid()));
create policy "user_pins: own update" on public.user_pins for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "user_pins: own delete" on public.user_pins for delete to authenticated using (user_id = (select auth.uid()));
-- checkins, user_passport_claims, message_reports: no direct access (functions only)

grant select on public.passport_rewards to anon, authenticated;
grant select on public.passport_stamps, public.friendships, public.user_blocks, public.chats,
                public.chat_members, public.messages, public.user_pins to authenticated;
grant insert (lat, lng, label, note, icon, color), update (lat, lng, label, note, icon, color), delete
  on public.user_pins to authenticated;
grant update (checkin_cashback_pct, checkin_cashback_cap_rm) on public.merchants to authenticated;

-- ===========================================================================
-- 9. Helpers
-- ===========================================================================
create or replace function private.week_start()
returns date language sql stable set search_path = '' as $$
  select date_trunc('week', now() at time zone 'Asia/Kuala_Lumpur')::date;
$$;
create or replace function private.week_start_ts()
returns timestamptz language sql stable set search_path = '' as $$
  select private.week_start()::timestamp at time zone 'Asia/Kuala_Lumpur';
$$;
create or replace function private.today_myt()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Kuala_Lumpur')::date;
$$;

-- What other users may see about someone: never their email.
create or replace function private.public_profile(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'name', coalesce(nullif(trim(p.full_name), ''), p.username, 'Explora user'),
    'verified', p.student_verified,
    'species', p.companion_species,
    'pet_name', p.companion_name,
    'equipped', coalesce((select jsonb_agg(ui.item_id) from public.user_inventory ui
                           where ui.user_id = p.id and ui.equipped), '[]'::jsonb))
  from public.profiles p where p.id = p_user;
$$;
create or replace function private.display_name(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(trim(p.full_name), ''), p.username, 'Explora user') from public.profiles p where p.id = p_user;
$$;

create or replace function private.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friendships f
                  where f.status = 'accepted'
                    and least(f.requester, f.addressee) = least(a, b)
                    and greatest(f.requester, f.addressee) = greatest(a, b));
$$;
create or replace function private.is_blocked(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_blocks ub
                  where (ub.blocker = a and ub.blocked = b) or (ub.blocker = b and ub.blocked = a));
$$;

-- ===========================================================================
-- 10. Quests: progress is counted from real activity, per period
-- ===========================================================================
create or replace function private.quest_count(p_user uuid, p_event text, p_since timestamptz)
returns integer language sql stable security definer set search_path = '' as $$
  select case p_event
    when 'purchase' then (select count(*) from public.payment_orders o
                           where o.user_id = p_user and o.order_type = 'student_deal' and o.status = 'approved'
                             and o.amount_rm > 0 and coalesce(o.verified_at, o.updated_at) >= p_since)
    when 'redeem' then (select count(*) from public.user_vouchers v
                         where v.user_id = p_user and v.status = 'redeemed' and v.redeemed_at >= p_since)
    when 'save_place' then (select count(*) from public.saved_places s
                             where s.user_id = p_user and s.created_at >= p_since)
    when 'checkin' then (select count(distinct st.merchant_id) from public.passport_stamps st
                          where st.user_id = p_user and st.created_at >= p_since)
    when 'add_friend' then (select count(*) from public.friendships f
                             where f.status = 'accepted' and (f.requester = p_user or f.addressee = p_user)
                               and f.responded_at >= p_since)
    else 0 end::integer;
$$;

-- Same name and arguments as before, so existing callers keep working.
-- p_absolute is no longer needed: progress is always recounted.
create or replace function private.bump_quest(p_user uuid, p_event text, p_absolute integer default null)
returns void language plpgsql security definer set search_path = '' as $$
declare q public.quests; ps date; since timestamptz; n integer;
begin
  for q in select * from public.quests where event = p_event and is_active loop
    if q.period = 'weekly' then ps := private.week_start(); since := private.week_start_ts();
    else ps := '2000-01-01'; since := '-infinity'; end if;
    n := least(private.quest_count(p_user, p_event, since), q.target);
    insert into public.user_quest_progress (user_id, quest_id, period_start, progress, completed_at)
    values (p_user, q.id, ps, n, case when n >= q.target then now() end)
    on conflict (user_id, quest_id, period_start) do update
      set progress = greatest(public.user_quest_progress.progress, excluded.progress),
          completed_at = coalesce(public.user_quest_progress.completed_at, excluded.completed_at);
  end loop;
end $$;

create or replace function public.my_quests()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  return jsonb_build_object(
    'week_start', private.week_start(),
    'resets_at', (private.week_start() + 7)::timestamp at time zone 'Asia/Kuala_Lumpur',
    'quests', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', q.id, 'title', q.title, 'description', q.description, 'period', q.period, 'event', q.event,
      'target', q.target, 'reward_coins', q.reward_coins,
      'progress', least(private.quest_count(uid, q.event,
                    case when q.period = 'weekly' then private.week_start_ts() else '-infinity'::timestamptz end), q.target),
      'claimed', up.claimed_at is not null
    ) order by q.period desc, q.sort)
    from public.quests q
    left join public.user_quest_progress up
      on up.user_id = uid and up.quest_id = q.id
     and up.period_start = case when q.period = 'weekly' then private.week_start() else '2000-01-01'::date end
    where q.is_active), '[]'::jsonb));
end $$;

create or replace function public.claim_quest_reward(p_quest text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  q public.quests;
  ps date;
  n integer;
  ok boolean := false;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  select * into q from public.quests where id = p_quest and is_active;
  if not found then raise exception 'Quest not found.'; end if;
  ps := case when q.period = 'weekly' then private.week_start() else '2000-01-01'::date end;
  n := private.quest_count(uid, q.event, case when q.period = 'weekly' then private.week_start_ts() else '-infinity'::timestamptz end);
  if n < q.target and not exists (select 1 from public.user_quest_progress
                                   where user_id = uid and quest_id = q.id and period_start = ps and completed_at is not null) then
    raise exception 'Finish the quest first.';
  end if;
  insert into public.user_quest_progress (user_id, quest_id, period_start, progress, completed_at, claimed_at)
  values (uid, q.id, ps, least(n, q.target), now(), now())
  on conflict (user_id, quest_id, period_start) do update
    set claimed_at = now(), progress = greatest(public.user_quest_progress.progress, excluded.progress),
        completed_at = coalesce(public.user_quest_progress.completed_at, now())
    where public.user_quest_progress.claimed_at is null
  returning true into ok;
  if not coalesce(ok, false) then raise exception 'You already claimed this reward.'; end if;
  perform private.add_wallet(uid, 'quest_reward', q.reward_coins, 0, null, q.title);
  return jsonb_build_object('quest', q.id, 'coins', q.reward_coins);
end $$;

-- ===========================================================================
-- 11. Companion shop: Passport items can't be bought
-- ===========================================================================
create or replace function public.purchase_companion_item(p_item text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  it public.companion_items;
  bal integer;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  select * into it from public.companion_items where id = p_item and is_active;
  if not found then raise exception 'Item not found.'; end if;
  if it.unlock = 'passport' then
    raise exception '% is a Passport reward. Collect stamps to unlock it.', it.name;
  end if;
  if exists (select 1 from public.user_inventory where user_id = uid and item_id = it.id) then
    raise exception 'You already own %.', it.name;
  end if;
  select coin_balance into bal from public.profiles where id = uid for update;
  if bal < it.price_coins then
    raise exception 'You need % more coins for %.', it.price_coins - bal, it.name;
  end if;
  perform private.add_wallet(uid, 'companion_purchase', -it.price_coins, 0, null, it.name);
  update public.user_inventory set equipped = false
   where user_id = uid and item_id in (select id from public.companion_items where slot = it.slot);
  insert into public.user_inventory (user_id, item_id, equipped) values (uid, it.id, true);
  return jsonb_build_object('item', it.id, 'coin_balance', bal - it.price_coins);
end $$;

-- ===========================================================================
-- 12. Check-ins: merchant side
-- ===========================================================================
create or replace function private.new_checkin_code()
returns text language plpgsql volatile set search_path = '' as $$
declare c text;
begin
  loop
    c := private.random_code(6);
    exit when not exists (select 1 from public.checkins where code = c);
  end loop;
  return c;
end $$;

create or replace function public.merchant_create_checkin(p_bill_rm numeric default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  mid uuid := public.my_approved_merchant_id();
  m public.merchants;
  cash numeric(10,2) := 0;
  c public.checkins;
begin
  if mid is null then raise exception 'Only approved merchants can create check-in codes.' using errcode = '42501'; end if;
  if p_bill_rm is not null and (p_bill_rm <= 0 or p_bill_rm > 5000) then
    raise exception 'Enter a bill amount between RM0.01 and RM5000, or leave it empty.';
  end if;
  if (select count(*) from public.checkins where merchant_id = mid and claimed_at is null and expires_at > now()) >= 10 then
    raise exception 'You have 10 open check-in codes. Wait for them to be used or expire.';
  end if;
  select * into m from public.merchants where id = mid;
  if p_bill_rm is not null and m.checkin_cashback_pct > 0 then
    cash := round(p_bill_rm * m.checkin_cashback_pct / 100, 2);
    if m.checkin_cashback_cap_rm is not null then cash := least(cash, m.checkin_cashback_cap_rm); end if;
    cash := least(cash, 20.00);  -- platform limit per check-in
  end if;
  insert into public.checkins (merchant_id, created_by, code, token, bill_rm, cashback_rm, coins, expires_at)
  values (mid, auth.uid(), private.new_checkin_code(), private.new_token(), p_bill_rm, cash, 10, now() + interval '10 minutes')
  returning * into c;
  return jsonb_build_object('id', c.id, 'code', c.code, 'token', c.token, 'bill_rm', c.bill_rm,
                            'cashback_rm', c.cashback_rm, 'coins', c.coins, 'expires_at', c.expires_at);
end $$;

create or replace function public.merchant_checkin_status(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare mid uuid := public.my_merchant_id(); c public.checkins; p public.profiles;
begin
  select * into c from public.checkins where id = p_id and merchant_id = mid;
  if not found then raise exception 'Check-in code not found.'; end if;
  if c.claimed_by is not null then select * into p from public.profiles where id = c.claimed_by; end if;
  return jsonb_build_object(
    'id', c.id, 'claimed', c.claimed_at is not null, 'claimed_at', c.claimed_at,
    'expired', c.claimed_at is null and c.expires_at <= now(), 'expires_at', c.expires_at,
    'student_first_name', case when p.id is null then null else coalesce(nullif(split_part(trim(p.full_name), ' ', 1), ''), 'Student') end,
    'student_verified', coalesce(p.student_verified, false),
    'bill_rm', c.bill_rm, 'cashback_rm', c.cashback_rm);
end $$;

create or replace function public.merchant_cancel_checkin(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.checkins set expires_at = now()
   where id = p_id and merchant_id = public.my_merchant_id() and claimed_at is null and expires_at > now();
end $$;

create or replace function public.merchant_recent_checkins()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare mid uuid := public.my_merchant_id();
begin
  if mid is null then raise exception 'No merchant account.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'today', (select count(*) from public.checkins where merchant_id = mid and claimed_at is not null
               and (claimed_at at time zone 'Asia/Kuala_Lumpur')::date = private.today_myt()),
    'total', (select count(*) from public.checkins where merchant_id = mid and claimed_at is not null),
    'cashback_rm', (select coalesce(sum(cashback_rm), 0) from public.checkins where merchant_id = mid and claimed_at is not null),
    'recent', coalesce((select jsonb_agg(r order by r->>'claimed_at' desc) from (
      select jsonb_build_object('claimed_at', c.claimed_at, 'bill_rm', c.bill_rm, 'cashback_rm', c.cashback_rm,
               'student_first_name', coalesce(nullif(split_part(trim(p.full_name), ' ', 1), ''), 'Student')) r
        from public.checkins c left join public.profiles p on p.id = c.claimed_by
       where c.merchant_id = mid and c.claimed_at is not null
       order by c.claimed_at desc limit 20) t), '[]'::jsonb));
end $$;

-- ===========================================================================
-- 13. Check-ins: student side (scan the QR or type the code)
-- ===========================================================================
create or replace function public.student_checkin(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  raw text := trim(coalesce(p_code, ''));
  c public.checkins;
  m public.merchants;
  places integer;
  first_visit boolean;
  nxt public.passport_rewards;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  if raw ilike 'EXPLORA-C:%' then
    select * into c from public.checkins where token = substr(raw, 11) for update;
  elsif raw ilike 'EXPLORA-V:%' then
    raise exception 'That is a voucher QR. Show it to the staff instead of scanning it.';
  else
    select * into c from public.checkins where code = upper(regexp_replace(raw, '[^A-Za-z0-9]', '', 'g')) for update;
  end if;
  if c.id is null then raise exception 'That check-in code isn''t valid. Check it and try again.'; end if;
  select * into m from public.merchants where id = c.merchant_id;
  if m.status <> 'approved' then raise exception 'That check-in code isn''t valid. Check it and try again.'; end if;
  if c.claimed_at is not null then raise exception 'This code has already been used. Ask the staff for a new one.'; end if;
  if c.expires_at <= now() then raise exception 'This code has expired. Ask the staff for a new one.'; end if;
  if m.owner_id = uid then raise exception 'You can''t check in at your own store.'; end if;
  if exists (select 1 from public.passport_stamps
              where user_id = uid and merchant_id = m.id and stamped_on = private.today_myt()) then
    raise exception 'You already have today''s stamp from %. Come back another day!', m.name;
  end if;

  first_visit := not exists (select 1 from public.passport_stamps where user_id = uid and merchant_id = m.id);
  update public.checkins set claimed_by = uid, claimed_at = now() where id = c.id;
  insert into public.passport_stamps (user_id, merchant_id, source, ref_id) values (uid, m.id, 'checkin', c.id);
  if c.coins > 0 then
    perform private.add_wallet(uid, 'checkin_bonus', c.coins, 0, c.id, m.name);
  end if;
  if c.cashback_rm > 0 then
    perform private.add_wallet(uid, 'cashback', 0, c.cashback_rm, c.id, m.name || ' check-in');
  end if;
  perform private.bump_quest(uid, 'checkin');

  select count(distinct merchant_id) into places from public.passport_stamps where user_id = uid;
  select * into nxt from public.passport_rewards r
   where not exists (select 1 from public.user_passport_claims cl where cl.user_id = uid and cl.reward_id = r.id)
   order by r.places_needed limit 1;
  return jsonb_build_object(
    'merchant_id', m.id, 'merchant_name', m.name, 'place_id', m.place_id, 'category', m.category, 'zone', m.zone,
    'coins', c.coins, 'cashback_rm', c.cashback_rm, 'bill_rm', c.bill_rm,
    'first_visit', first_visit, 'places', places,
    'reward_ready', nxt.id is not null and places >= nxt.places_needed,
    'next_reward', case when nxt.id is null then null else jsonb_build_object('id', nxt.id, 'title', nxt.title, 'places_needed', nxt.places_needed) end);
end $$;

-- Voucher redemption also stamps the Passport (same function as before, plus the stamp).
create or replace function public.merchant_redeem_voucher(p_code text, p_bill_rm numeric default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.user_vouchers;
  d public.deals;
  base numeric;
  cash numeric(10,2) := 0;
begin
  v := private.merchant_voucher(p_code, true);
  select * into d from public.deals where id = v.deal_id;
  if v.status = 'redeemed' then
    raise exception 'Already redeemed on %.', to_char(v.redeemed_at at time zone 'Asia/Kuala_Lumpur', 'DD Mon YYYY, HH24:MI');
  end if;
  if v.status = 'expired' or (d.expires_at is not null and d.expires_at <= now()) then
    raise exception 'This voucher has expired.';
  end if;
  if p_bill_rm is not null and (p_bill_rm <= 0 or p_bill_rm > 5000) then
    raise exception 'Enter a bill amount between RM0.01 and RM5000.';
  end if;

  if d.cashback_pct > 0 then
    base := coalesce(p_bill_rm, d.deal_price_rm);
    cash := round(base * d.cashback_pct / 100, 2);
    if d.cashback_cap_rm is not null then cash := least(cash, d.cashback_cap_rm); end if;
  end if;

  update public.user_vouchers
     set status = 'redeemed', redeemed_at = now(), redeemed_by = auth.uid(), bill_rm = p_bill_rm, cashback_rm = cash
   where id = v.id;
  if cash > 0 then
    perform private.add_wallet(v.user_id, 'cashback', 0, cash, v.id, d.title);
  end if;
  insert into public.passport_stamps (user_id, merchant_id, source, ref_id)
  values (v.user_id, d.merchant_id, 'voucher', v.id)
  on conflict (user_id, merchant_id, stamped_on) do nothing;
  perform private.bump_quest(v.user_id, 'redeem');
  perform private.bump_quest(v.user_id, 'checkin');
  return jsonb_build_object('id', v.id, 'deal_title', d.title, 'cashback_rm', cash, 'redeemed_at', now());
end $$;

-- ===========================================================================
-- 14. Passport book and rewards
-- ===========================================================================
create or replace function public.my_passport()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); places integer;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  select count(distinct merchant_id) into places from public.passport_stamps where user_id = uid;
  return jsonb_build_object(
    'places', places,
    'visits', (select count(*) from public.passport_stamps where user_id = uid),
    'stamps', coalesce((select jsonb_agg(s order by s->>'last_on' desc) from (
      select jsonb_build_object('merchant_id', m.id, 'name', m.name, 'category', m.category, 'zone', m.zone,
               'place_id', m.place_id, 'visits', count(*), 'first_on', min(st.stamped_on), 'last_on', max(st.stamped_on)) s
        from public.passport_stamps st join public.merchants m on m.id = st.merchant_id
       where st.user_id = uid
       group by m.id) t), '[]'::jsonb),
    'rewards', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'title', r.title, 'places_needed', r.places_needed, 'reward_coins', r.reward_coins,
        'reward_item', r.reward_item, 'item_name', ci.name, 'item_slot', ci.slot,
        'claimed', cl.claimed_at is not null, 'ready', cl.claimed_at is null and places >= r.places_needed
      ) order by r.sort)
      from public.passport_rewards r
      left join public.companion_items ci on ci.id = r.reward_item
      left join public.user_passport_claims cl on cl.user_id = uid and cl.reward_id = r.id), '[]'::jsonb));
end $$;

create or replace function public.claim_passport_reward(p_reward text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.passport_rewards; places integer; item_name text;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  select * into r from public.passport_rewards where id = p_reward;
  if not found then raise exception 'Reward not found.'; end if;
  select count(distinct merchant_id) into places from public.passport_stamps where user_id = uid;
  if places < r.places_needed then
    raise exception 'Collect stamps from % more place%.', r.places_needed - places, case when r.places_needed - places = 1 then '' else 's' end;
  end if;
  insert into public.user_passport_claims (user_id, reward_id) values (uid, r.id)
  on conflict do nothing;
  if not found then raise exception 'You already claimed this reward.'; end if;
  if r.reward_coins > 0 then
    perform private.add_wallet(uid, 'passport_reward', r.reward_coins, 0, null, r.title);
  end if;
  if r.reward_item is not null then
    insert into public.user_inventory (user_id, item_id, equipped) values (uid, r.reward_item, false)
    on conflict do nothing;
    select name into item_name from public.companion_items where id = r.reward_item;
  end if;
  return jsonb_build_object('reward', r.id, 'coins', r.reward_coins, 'item', r.reward_item, 'item_name', item_name);
end $$;

-- ===========================================================================
-- 15. Usernames and friends
-- ===========================================================================
create or replace function public.set_username(p_username text)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); u text := lower(trim(both from regexp_replace(coalesce(p_username, ''), '^@', '')));
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  if u !~ '^[a-z0-9_]{3,20}$' then
    raise exception 'Usernames are 3 to 20 characters: letters, numbers and underscores.';
  end if;
  if u in ('admin', 'explora', 'support', 'staff', 'moderator', 'system') then
    raise exception 'That username is reserved. Try another.';
  end if;
  if exists (select 1 from public.profiles where username = u and id <> uid) then
    raise exception 'That username is taken. Try another.';
  end if;
  update public.profiles set username = u where id = uid;
  return u;
end $$;

create or replace function private.relationship(p_me uuid, p_other uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.user_blocks where blocker = p_me and blocked = p_other) then 'blocked'
    when f.id is null then 'none'
    when f.status = 'accepted' then 'friends'
    when f.requester = p_me then 'requested'
    else 'incoming' end
  from (select 1) one
  left join public.friendships f
    on least(f.requester, f.addressee) = least(p_me, p_other) and greatest(f.requester, f.addressee) = greatest(p_me, p_other);
$$;

create or replace function public.search_users(p_query text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); q text := lower(regexp_replace(trim(coalesce(p_query, '')), '^@', ''));
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  if char_length(q) < 3 then return '[]'::jsonb; end if;
  q := regexp_replace(q, '[^a-z0-9_]', '', 'g');
  return coalesce((select jsonb_agg(private.public_profile(p.id) || jsonb_build_object('relationship', private.relationship(uid, p.id))
                                    order by (p.username = q) desc, p.username)
    from (select id, username from public.profiles
           where username like q || '%' and id <> uid
             and not exists (select 1 from public.user_blocks b where b.blocker = profiles.id and b.blocked = uid)
           order by (username = q) desc, username limit 10) p), '[]'::jsonb);
end $$;

create or replace function public.send_friend_request(p_username text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  other uuid;
  f public.friendships;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  if (select username from public.profiles where id = uid) is null then
    raise exception 'Choose your username first, so friends can find you.';
  end if;
  select id into other from public.profiles where username = lower(regexp_replace(trim(coalesce(p_username, '')), '^@', ''));
  if other is null then raise exception 'No one has that username.'; end if;
  if other = uid then raise exception 'That''s you!'; end if;
  if private.is_blocked(uid, other) then raise exception 'You can''t send a friend request to this person.'; end if;
  select * into f from public.friendships
   where least(requester, addressee) = least(uid, other) and greatest(requester, addressee) = greatest(uid, other)
   for update;
  if f.id is not null then
    if f.status = 'accepted' then raise exception 'You''re already friends.'; end if;
    if f.requester = uid then raise exception 'Request already sent.'; end if;
    update public.friendships set status = 'accepted', responded_at = now() where id = f.id;
    perform private.bump_quest(uid, 'add_friend');
    perform private.bump_quest(other, 'add_friend');
    return 'accepted';
  end if;
  if (select count(*) from public.friendships where requester = uid and status = 'pending') >= 30 then
    raise exception 'You have 30 requests waiting. Wait for some answers first.';
  end if;
  insert into public.friendships (requester, addressee) values (uid, other);
  return 'sent';
end $$;

create or replace function public.respond_friend_request(p_request uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); f public.friendships;
begin
  select * into f from public.friendships where id = p_request and addressee = uid and status = 'pending' for update;
  if not found then raise exception 'That request is no longer waiting.'; end if;
  if p_accept then
    update public.friendships set status = 'accepted', responded_at = now() where id = f.id;
    perform private.bump_quest(uid, 'add_friend');
    perform private.bump_quest(f.requester, 'add_friend');
  else
    delete from public.friendships where id = f.id;
  end if;
end $$;

-- Unfriend, or cancel a request you sent
create or replace function public.remove_friend(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  delete from public.friendships
   where least(requester, addressee) = least(uid, p_user) and greatest(requester, addressee) = greatest(uid, p_user);
end $$;

create or replace function public.block_user(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  if p_user = uid or not exists (select 1 from public.profiles where id = p_user) then raise exception 'User not found.'; end if;
  insert into public.user_blocks (blocker, blocked) values (uid, p_user) on conflict do nothing;
  perform public.remove_friend(p_user);
end $$;

create or replace function public.unblock_user(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.user_blocks where blocker = auth.uid() and blocked = p_user;
end $$;

create or replace function public.my_friends()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  return jsonb_build_object(
    'username', (select username from public.profiles where id = uid),
    'friends', coalesce((select jsonb_agg(private.public_profile(case when f.requester = uid then f.addressee else f.requester end)
                                          || jsonb_build_object('since', f.responded_at)
                                          order by f.responded_at desc)
                           from public.friendships f where f.status = 'accepted' and (f.requester = uid or f.addressee = uid)), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'created_at', f.created_at, 'user', private.public_profile(f.requester))
                                           order by f.created_at desc)
                            from public.friendships f where f.status = 'pending' and f.addressee = uid), '[]'::jsonb),
    'outgoing', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'created_at', f.created_at, 'user', private.public_profile(f.addressee))
                                           order by f.created_at desc)
                            from public.friendships f where f.status = 'pending' and f.requester = uid), '[]'::jsonb),
    'blocked', coalesce((select jsonb_agg(private.public_profile(b.blocked)) from public.user_blocks b where b.blocker = uid), '[]'::jsonb));
end $$;

-- ===========================================================================
-- 16. Chats
-- ===========================================================================
create or replace function private.system_message(p_chat uuid, p_body text)
returns void language sql security definer set search_path = '' as $$
  insert into public.messages (chat_id, user_id, body) values (p_chat, null, left(p_body, 1000));
  update public.chats set last_message_at = now() where id = p_chat;
$$;

create or replace function public.open_direct_chat(p_user uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); k text; cid uuid;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  if not private.are_friends(uid, p_user) then raise exception 'You can only message your friends.'; end if;
  if private.is_blocked(uid, p_user) then raise exception 'You can''t message this person.'; end if;
  k := least(uid, p_user)::text || ':' || greatest(uid, p_user)::text;
  select id into cid from public.chats where direct_key = k;
  if cid is null then
    insert into public.chats (kind, direct_key, created_by) values ('direct', k, uid) returning id into cid;
    insert into public.chat_members (chat_id, user_id, role) values (cid, uid, 'member'), (cid, p_user, 'member');
  end if;
  return cid;
end $$;

create or replace function public.create_group_chat(p_name text, p_members uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); nm text := trim(coalesce(p_name, '')); others uuid[]; cid uuid; m uuid;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  if char_length(nm) not between 1 and 40 then raise exception 'Give the group a name (up to 40 characters).'; end if;
  select coalesce(array_agg(distinct x), '{}') into others from unnest(coalesce(p_members, '{}')) x where x <> uid;
  if cardinality(others) < 1 then raise exception 'Add at least one friend.'; end if;
  if cardinality(others) > 30 then raise exception 'A group can have up to 31 people.'; end if;
  foreach m in array others loop
    if not private.are_friends(uid, m) then raise exception 'You can only add your friends to a group.'; end if;
  end loop;
  insert into public.chats (kind, name, created_by) values ('group', nm, uid) returning id into cid;
  insert into public.chat_members (chat_id, user_id, role) values (cid, uid, 'owner');
  insert into public.chat_members (chat_id, user_id) select cid, x from unnest(others) x;
  perform private.system_message(cid, private.display_name(uid) || ' created the group "' || nm || '"');
  return cid;
end $$;

create or replace function public.add_chat_members(p_chat uuid, p_members uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); ch public.chats; m uuid; added text[] := '{}';
begin
  select * into ch from public.chats where id = p_chat;
  if ch.id is null or not public.is_chat_member(p_chat) then raise exception 'Chat not found.'; end if;
  if ch.kind <> 'group' then raise exception 'You can only add people to group chats.'; end if;
  foreach m in array coalesce(p_members, '{}') loop
    continue when m = uid;
    if not private.are_friends(uid, m) then raise exception 'You can only add your friends.'; end if;
    if exists (select 1 from public.chat_members where chat_id = p_chat and user_id = m and left_at is null) then continue; end if;
    insert into public.chat_members (chat_id, user_id) values (p_chat, m)
    on conflict (chat_id, user_id) do update set left_at = null, joined_at = now(), last_read_at = now(), role = 'member';
    added := added || private.display_name(m);
  end loop;
  if (select count(*) from public.chat_members where chat_id = p_chat and left_at is null) > 31 then
    raise exception 'A group can have up to 31 people.';
  end if;
  if cardinality(added) > 0 then
    perform private.system_message(p_chat, private.display_name(uid) || ' added ' || array_to_string(added, ', '));
  end if;
end $$;

create or replace function public.leave_chat(p_chat uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); ch public.chats; was_owner boolean;
begin
  select * into ch from public.chats where id = p_chat;
  if ch.id is null or not public.is_chat_member(p_chat) then raise exception 'Chat not found.'; end if;
  if ch.kind <> 'group' then raise exception 'You can''t leave a direct chat. Remove or block the friend instead.'; end if;
  select role = 'owner' into was_owner from public.chat_members where chat_id = p_chat and user_id = uid;
  update public.chat_members set left_at = now(), role = 'member' where chat_id = p_chat and user_id = uid;
  perform private.system_message(p_chat, private.display_name(uid) || ' left the group');
  if was_owner then
    update public.chat_members set role = 'owner'
     where chat_id = p_chat and user_id = (select user_id from public.chat_members
                                            where chat_id = p_chat and left_at is null order by joined_at limit 1);
  end if;
end $$;

create or replace function public.rename_chat(p_chat uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare nm text := trim(coalesce(p_name, ''));
begin
  if not public.is_chat_member(p_chat) or not exists (select 1 from public.chats where id = p_chat and kind = 'group') then
    raise exception 'Chat not found.';
  end if;
  if char_length(nm) not between 1 and 40 then raise exception 'Group names are 1 to 40 characters.'; end if;
  update public.chats set name = nm where id = p_chat;
  perform private.system_message(p_chat, private.display_name(auth.uid()) || ' renamed the group to "' || nm || '"');
end $$;

create or replace function public.send_message(p_chat uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  b text := trim(coalesce(p_body, ''));
  ch public.chats;
  other uuid;
  msg public.messages;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  select * into ch from public.chats where id = p_chat;
  if ch.id is null or not public.is_chat_member(p_chat) then raise exception 'Chat not found.'; end if;
  if char_length(b) = 0 then raise exception 'Type a message first.'; end if;
  if char_length(b) > 1000 then raise exception 'Messages can be up to 1000 characters.'; end if;
  if ch.kind = 'direct' then
    select user_id into other from public.chat_members where chat_id = p_chat and user_id <> uid;
    if private.is_blocked(uid, other) then raise exception 'You can''t message this person.'; end if;
    if not private.are_friends(uid, other) then raise exception 'You''re no longer friends, so you can''t reply here.'; end if;
  end if;
  if (select count(*) from public.messages where user_id = uid and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'You''re sending messages too fast. Wait a moment.';
  end if;
  insert into public.messages (chat_id, user_id, body) values (p_chat, uid, b) returning * into msg;
  update public.chats set last_message_at = msg.created_at where id = p_chat;
  update public.chat_members set last_read_at = msg.created_at where chat_id = p_chat and user_id = uid;
  return to_jsonb(msg);
end $$;

create or replace function public.delete_message(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.messages set body = 'This message was deleted.', deleted_at = now()
   where id = p_id and deleted_at is null and user_id is not null
     and (user_id = auth.uid() or public.is_admin());
  if not found then raise exception 'You can only delete your own messages.'; end if;
end $$;

create or replace function public.report_message(p_id bigint, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); msg public.messages; r text := trim(coalesce(p_reason, ''));
begin
  select * into msg from public.messages where id = p_id;
  if msg.id is null or msg.created_at < public.chat_joined_at(msg.chat_id) or public.chat_joined_at(msg.chat_id) is null then
    raise exception 'Message not found.';
  end if;
  if msg.user_id is null or msg.user_id = uid then raise exception 'You can''t report this message.'; end if;
  if char_length(r) not between 3 and 300 then raise exception 'Say briefly what is wrong (3 to 300 characters).'; end if;
  insert into public.message_reports (message_id, reporter, reason, body_snapshot, sender)
  values (msg.id, uid, r, msg.body, msg.user_id)
  on conflict (message_id, reporter) do nothing;
end $$;

create or replace function public.mark_chat_read(p_chat uuid)
returns void language sql security definer set search_path = '' as $$
  update public.chat_members set last_read_at = now()
   where chat_id = p_chat and user_id = auth.uid() and left_at is null;
$$;

create or replace function public.my_chats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.last_message_at desc) from (
    select c.id, c.kind, c.name, c.last_message_at,
      (select count(*) from public.chat_members m2 where m2.chat_id = c.id and m2.left_at is null) as members,
      (select jsonb_build_object('body', m.body, 'user_id', m.user_id, 'created_at', m.created_at,
                                 'sender', case when m.user_id is null then null else private.display_name(m.user_id) end)
         from public.messages m where m.chat_id = c.id and m.created_at >= cm.joined_at
        order by m.id desc limit 1) as last,
      (select count(*) from public.messages m where m.chat_id = c.id and m.created_at > cm.last_read_at
          and m.created_at >= cm.joined_at and m.user_id is distinct from uid) as unread,
      case when c.kind = 'direct' then (select private.public_profile(m3.user_id) from public.chat_members m3
                                         where m3.chat_id = c.id and m3.user_id <> uid limit 1) end as other,
      case when c.kind = 'group' then (select jsonb_agg(private.public_profile(m4.user_id)) from (
             select user_id from public.chat_members where chat_id = c.id and left_at is null and user_id <> uid
              order by joined_at limit 3) m4) end as faces
    from public.chats c join public.chat_members cm on cm.chat_id = c.id and cm.user_id = uid and cm.left_at is null
  ) x), '[]'::jsonb);
end $$;

create or replace function public.chat_unread_count()
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.messages m
    join public.chat_members cm on cm.chat_id = m.chat_id and cm.user_id = auth.uid() and cm.left_at is null
   where m.created_at > cm.last_read_at and m.created_at >= cm.joined_at and m.user_id is distinct from auth.uid();
$$;

create or replace function public.chat_info(p_chat uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); ch public.chats; other uuid;
begin
  select * into ch from public.chats where id = p_chat;
  if ch.id is null or not public.is_chat_member(p_chat) then raise exception 'Chat not found.'; end if;
  if ch.kind = 'direct' then select user_id into other from public.chat_members where chat_id = p_chat and user_id <> uid; end if;
  return jsonb_build_object(
    'id', ch.id, 'kind', ch.kind, 'name', ch.name, 'created_at', ch.created_at,
    'my_role', (select role from public.chat_members where chat_id = p_chat and user_id = uid),
    'can_send', case when ch.kind = 'group' then true
                     else private.are_friends(uid, other) and not private.is_blocked(uid, other) end,
    'members', (select jsonb_agg(private.public_profile(cm.user_id) || jsonb_build_object('role', cm.role, 'left', cm.left_at is not null)
                                 order by cm.left_at nulls first, cm.joined_at)
                  from public.chat_members cm where cm.chat_id = p_chat));
end $$;

-- ===========================================================================
-- 17. Admin: reported messages
-- ===========================================================================
create or replace function public.admin_list_reports(p_open_only boolean default true)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', r.id, 'message_id', r.message_id, 'reason', r.reason, 'body', r.body_snapshot,
      'created_at', r.created_at, 'resolved_at', r.resolved_at, 'action', r.action,
      'message_deleted', m.deleted_at is not null,
      'reporter', jsonb_build_object('name', private.display_name(r.reporter), 'email', rp.email),
      'sender', jsonb_build_object('id', r.sender, 'name', private.display_name(r.sender), 'email', sp.email, 'username', sp.username),
      'sender_reports', (select count(*) from public.message_reports r2 where r2.sender = r.sender)
    ) order by r.created_at desc)
    from public.message_reports r
    left join public.messages m on m.id = r.message_id
    left join public.profiles rp on rp.id = r.reporter
    left join public.profiles sp on sp.id = r.sender
   where not p_open_only or r.resolved_at is null), '[]'::jsonb);
end $$;

create or replace function public.admin_resolve_report(p_report uuid, p_delete_message boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.message_reports;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  select * into r from public.message_reports where id = p_report for update;
  if not found then raise exception 'Report not found.'; end if;
  if p_delete_message then
    update public.messages set body = 'This message was removed by the Explora team.', deleted_at = now()
     where id = r.message_id and deleted_at is null;
  end if;
  -- resolve every open report about the same message
  update public.message_reports
     set resolved_at = now(), resolved_by = auth.uid(), action = case when p_delete_message then 'deleted' else 'dismissed' end
   where message_id = r.message_id and resolved_at is null;
end $$;

-- ===========================================================================
-- 18. Function privileges
-- ===========================================================================
-- Start from nothing again (covers Supabase's default grants on new functions),
-- then grant exactly what the site calls: the earlier list plus the new one.
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;

grant execute on function
  public.is_admin(), public.my_merchant_id(), public.my_approved_merchant_id(),
  public.live_promotions(), public.track_promotion(uuid, text)
to anon, authenticated;

grant execute on function
  public.chat_joined_at(uuid), public.is_chat_member(uuid),
  public.create_deal_order(uuid),
  public.create_promotion_order(public.placement_type, date, date, text, uuid),
  public.submit_payment_proof(uuid, text, text, text),
  public.cancel_order(uuid),
  public.my_vouchers(),
  public.merchant_lookup_voucher(text),
  public.merchant_redeem_voucher(text, numeric),
  public.merchant_stats(),
  public.purchase_companion_item(text),
  public.equip_companion_item(text, boolean),
  public.claim_quest_reward(text),
  public.request_merchant(text, text, text, integer, integer, text, text, text, text, text),
  public.admin_approve_order(uuid),
  public.admin_reject_order(uuid, text),
  public.admin_review_merchant(uuid, boolean, text),
  public.admin_set_merchant_status(uuid, public.merchant_status),
  public.admin_set_role(uuid, public.app_role),
  public.admin_update_settings(text, text, text, numeric, numeric),
  public.admin_overview(),
  public.my_quests(),
  public.merchant_create_checkin(numeric),
  public.merchant_checkin_status(uuid),
  public.merchant_cancel_checkin(uuid),
  public.merchant_recent_checkins(),
  public.student_checkin(text),
  public.my_passport(),
  public.claim_passport_reward(text),
  public.set_username(text),
  public.search_users(text),
  public.send_friend_request(text),
  public.respond_friend_request(uuid, boolean),
  public.remove_friend(uuid),
  public.block_user(uuid),
  public.unblock_user(uuid),
  public.my_friends(),
  public.open_direct_chat(uuid),
  public.create_group_chat(text, uuid[]),
  public.add_chat_members(uuid, uuid[]),
  public.leave_chat(uuid),
  public.rename_chat(uuid, text),
  public.send_message(uuid, text),
  public.delete_message(bigint),
  public.report_message(bigint, text),
  public.mark_chat_read(uuid),
  public.my_chats(),
  public.chat_unread_count(),
  public.chat_info(uuid),
  public.admin_list_reports(boolean),
  public.admin_resolve_report(uuid, boolean)
to authenticated;

grant execute on function public.confirm_gateway_payment(text, numeric, text, text) to service_role;
