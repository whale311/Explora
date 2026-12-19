-- Explora: core schema.
-- Tables only. Row-level security, grants and functions are in the later migrations.
-- Money is numeric(10,2) in RM. Coins are whole numbers.

create schema if not exists private;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('student', 'merchant', 'admin');
create type public.merchant_status as enum ('pending', 'approved', 'rejected', 'suspended');
create type public.placement_type as enum ('featured_banner', 'sponsored_card');
create type public.promo_status as enum ('pending_payment', 'pending_verification', 'active', 'rejected', 'expired', 'cancelled');
create type public.order_type as enum ('student_deal', 'merchant_promotion');
create type public.order_status as enum ('awaiting_payment', 'pending_verification', 'approved', 'rejected', 'cancelled');
create type public.voucher_status as enum ('active', 'redeemed', 'expired');

-- ---------------------------------------------------------------------------
-- Profiles (one per auth user, created by a trigger)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '' check (char_length(full_name) <= 80),
  role public.app_role not null default 'student',
  student_verified boolean not null default false,
  coin_balance integer not null default 0 check (coin_balance >= 0),
  cashback_credit_rm numeric(10,2) not null default 0 check (cashback_credit_rm >= 0),
  companion_species text not null default 'cat' check (companion_species in ('cat', 'dog')),
  companion_name text not null default 'Mocha' check (char_length(companion_name) between 1 and 20),
  created_at timestamptz not null default now()
);
create index profiles_email_idx on public.profiles (lower(email));

-- ---------------------------------------------------------------------------
-- Merchants. Public listing fields live here; contact details and review
-- notes live in merchant_private so they are never readable by the public.
-- ---------------------------------------------------------------------------
create table public.merchants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid unique references public.profiles (id) on delete set null,
  place_id integer,                       -- id in web/data/places.js, when the store is in the directory
  name text not null check (char_length(name) between 2 and 80),
  description text not null default '' check (char_length(description) <= 600),
  zone text not null default 'Bandar Sunway' check (char_length(zone) <= 40),
  category text not null default 'Food' check (category in ('Food', 'Cafe', 'Dessert', 'Fun', 'Outdoors', 'Shops')),
  price_tier smallint check (price_tier between 1 and 4),
  walk_time_mins integer check (walk_time_mins between 0 and 240),
  rating numeric(2,1) check (rating between 0 and 5),   -- set by admins only
  tags text[] not null default '{}',
  address text not null default '' check (char_length(address) <= 200),
  logo_url text check (logo_url is null or logo_url ~ '^https?://'),
  status public.merchant_status not null default 'pending',
  is_demo boolean not null default false, -- seeded preview listing, not a signed-up merchant
  created_at timestamptz not null default now()
);
create index merchants_status_idx on public.merchants (status);
-- one live (pending or approved) merchant account per directory place
create unique index merchants_place_unique on public.merchants (place_id)
  where place_id is not null and not is_demo and status in ('pending', 'approved');

create table public.merchant_private (
  merchant_id uuid primary key references public.merchants (id) on delete cascade,
  contact_name text not null default '' check (char_length(contact_name) <= 80),
  contact_phone text not null default '' check (char_length(contact_phone) <= 30),
  business_reg_no text not null default '' check (char_length(business_reg_no) <= 40),
  review_note text,                       -- rejection reason shown to the applicant
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Deals. deal_price_rm = 0 means a free claim (no payment step).
-- ---------------------------------------------------------------------------
create table public.deals (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 90),
  description text not null default '' check (char_length(description) <= 800),
  terms text not null default '' check (char_length(terms) <= 800),
  eligibility text not null default 'Monash University Malaysia students' check (char_length(eligibility) <= 200),
  original_price_rm numeric(10,2) check (original_price_rm >= 0),
  deal_price_rm numeric(10,2) not null default 0 check (deal_price_rm between 0 and 2000),
  cashback_pct numeric(5,2) not null default 0 check (cashback_pct between 0 and 50),
  cashback_cap_rm numeric(10,2) check (cashback_cap_rm >= 0),
  coins_reward integer not null default 0 check (coins_reward between 0 and 500),
  stock_limit integer check (stock_limit > 0),
  expires_at timestamptz,
  is_active boolean not null default true,
  is_demo boolean not null default false, -- preview only: cannot be bought or claimed
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (original_price_rm is null or original_price_rm >= deal_price_rm)
);
create index deals_merchant_idx on public.deals (merchant_id);

-- ---------------------------------------------------------------------------
-- Paid promotion slots bought by merchants
-- ---------------------------------------------------------------------------
create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  placement_type public.placement_type not null,
  headline text not null check (char_length(headline) between 3 and 80),
  deal_id uuid references public.deals (id) on delete set null,
  start_date date not null,
  end_date date not null,
  fee_rm numeric(10,2) not null check (fee_rm >= 0),
  status public.promo_status not null default 'pending_payment',
  impressions integer not null default 0,
  clicks integer not null default 0,
  created_at timestamptz not null default now(),
  check (end_date >= start_date),
  check (end_date - start_date < 60)
);
create index promotions_live_idx on public.promotions (status, start_date, end_date);

-- ---------------------------------------------------------------------------
-- Payment orders (manual QR transfer now, a payment gateway later)
-- ---------------------------------------------------------------------------
create table public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  order_type public.order_type not null,
  reference_id uuid not null,             -- deals.id or promotions.id
  item_label text not null,               -- snapshot for receipts and the admin queue
  merchant_name text not null,
  payment_ref_code text not null unique,  -- e.g. EXP-26-4F9K, typed in the transfer remark
  amount_rm numeric(10,2) not null check (amount_rm >= 0),
  coins_to_earn integer not null default 0,
  receipt_path text,                      -- object path in the private "receipts" bucket
  sender_name text check (char_length(sender_name) <= 80),
  payer_note text check (char_length(payer_note) <= 300),
  status public.order_status not null default 'awaiting_payment',
  rejection_reason text,
  provider text not null default 'manual_qr',
  provider_txn_id text,
  submitted_at timestamptz,
  verified_by uuid references public.profiles (id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payment_orders_user_idx on public.payment_orders (user_id, created_at desc);
create index payment_orders_status_idx on public.payment_orders (status, submitted_at);
create index payment_orders_ref_idx on public.payment_orders (order_type, reference_id);

-- ---------------------------------------------------------------------------
-- Vouchers in a student's wallet
-- ---------------------------------------------------------------------------
create table public.user_vouchers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  deal_id uuid not null references public.deals (id) on delete cascade,
  order_id uuid unique references public.payment_orders (id) on delete set null,
  redemption_code text not null unique,   -- short code the merchant can type
  qr_token text not null unique,          -- long secret encoded in the voucher QR
  status public.voucher_status not null default 'active',
  redeemed_at timestamptz,
  redeemed_by uuid references public.profiles (id),
  bill_rm numeric(10,2),
  cashback_rm numeric(10,2),
  created_at timestamptz not null default now()
);
create index user_vouchers_user_idx on public.user_vouchers (user_id, created_at desc);
create index user_vouchers_deal_idx on public.user_vouchers (deal_id);

-- Ledger of every coin and cashback change (balances on profiles are derived from these events)
create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('welcome_bonus', 'purchase_bonus', 'quest_reward', 'companion_purchase', 'cashback')),
  coins_delta integer not null default 0,
  cashback_delta_rm numeric(10,2) not null default 0,
  ref_id uuid,
  note text not null default '',
  created_at timestamptz not null default now()
);
create index wallet_transactions_user_idx on public.wallet_transactions (user_id, created_at desc);

-- Saved places (directory ids from web/data/places.js)
create table public.saved_places (
  user_id uuid not null references public.profiles (id) on delete cascade,
  place_id integer not null check (place_id > 0),
  created_at timestamptz not null default now(),
  primary key (user_id, place_id)
);

-- ---------------------------------------------------------------------------
-- Companion & quests
-- ---------------------------------------------------------------------------
create table public.companion_items (
  id text primary key,
  name text not null,
  slot text not null check (slot in ('hat', 'glasses', 'outfit')),
  price_coins integer not null check (price_coins >= 0),
  sort integer not null default 0,
  is_active boolean not null default true
);

create table public.user_inventory (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_id text not null references public.companion_items (id),
  equipped boolean not null default false,
  acquired_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

create table public.quests (
  id text primary key,
  title text not null,
  description text not null default '',
  event text not null check (event in ('purchase', 'redeem', 'save_place')),
  target integer not null check (target > 0),
  reward_coins integer not null check (reward_coins >= 0),
  sort integer not null default 0,
  is_active boolean not null default true
);

create table public.user_quest_progress (
  user_id uuid not null references public.profiles (id) on delete cascade,
  quest_id text not null references public.quests (id) on delete cascade,
  progress integer not null default 0,
  completed_at timestamptz,
  claimed_at timestamptz,
  primary key (user_id, quest_id)
);

-- ---------------------------------------------------------------------------
-- Content & settings
-- ---------------------------------------------------------------------------
create table public.student_tips (
  id text primary key,
  title text not null,
  summary text not null default '',
  accent text not null default 'green' check (accent in ('green', 'orange', 'blue', 'beige')),
  icon text not null default 'info',
  photo text,
  sections jsonb not null default '[]',
  sort integer not null default 0,
  is_published boolean not null default true
);

create table public.app_settings (
  id integer primary key default 1 check (id = 1),
  payment_qr_url text,                    -- null: the site falls back to web/assets/payment-qr.png
  recipient_name text,
  payment_instructions text not null default 'Scan the QR code with your banking app or e-wallet, pay the exact amount, and type your payment reference in the transfer remark.',
  featured_banner_rate_rm numeric(10,2) not null default 15.00 check (featured_banner_rate_rm >= 0),
  sponsored_card_rate_rm numeric(10,2) not null default 6.00 check (sponsored_card_rate_rm >= 0),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id) values (1);
