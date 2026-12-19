-- Explora: helper functions, row-level security and table grants.
--
-- Rule of thumb: clients may READ what RLS allows, and may WRITE only a few
-- harmless columns directly (their name, saved places, their own deal
-- listings). Everything that moves coins, cashback, vouchers, payments or
-- roles goes through the SECURITY DEFINER functions in the next migration,
-- which validate the request on the server.

-- ---------------------------------------------------------------------------
-- Helpers used by policies (safe to expose: they only describe the caller)
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.my_merchant_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.merchants where owner_id = auth.uid();
$$;

create or replace function public.my_approved_merchant_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.merchants where owner_id = auth.uid() and status = 'approved';
$$;

-- ---------------------------------------------------------------------------
-- Turn on RLS everywhere
-- ---------------------------------------------------------------------------
alter table public.profiles            enable row level security;
alter table public.merchants           enable row level security;
alter table public.merchant_private    enable row level security;
alter table public.deals               enable row level security;
alter table public.promotions          enable row level security;
alter table public.payment_orders      enable row level security;
alter table public.user_vouchers       enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.saved_places        enable row level security;
alter table public.companion_items     enable row level security;
alter table public.user_inventory      enable row level security;
alter table public.quests              enable row level security;
alter table public.user_quest_progress enable row level security;
alter table public.student_tips        enable row level security;
alter table public.app_settings        enable row level security;

-- profiles: you see yourself; admins see everyone
create policy "profiles: read own" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy "profiles: update own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- merchants: approved listings are public; owners and admins see the rest
create policy "merchants: read public or own" on public.merchants for select to anon, authenticated
  using (status = 'approved' or owner_id = (select auth.uid()) or (select public.is_admin()));
create policy "merchants: owner edits" on public.merchants for update to authenticated
  using (owner_id = (select auth.uid()) and status in ('pending', 'approved'))
  with check (owner_id = (select auth.uid()) and status in ('pending', 'approved'));

create policy "merchant_private: owner or admin reads" on public.merchant_private for select to authenticated
  using (merchant_id = (select public.my_merchant_id()) or (select public.is_admin()));
create policy "merchant_private: owner edits" on public.merchant_private for update to authenticated
  using (merchant_id = (select public.my_merchant_id())) with check (merchant_id = (select public.my_merchant_id()));

-- deals: active deals of approved merchants are public; owners manage their own
create policy "deals: read public or own" on public.deals for select to anon, authenticated
  using (
    (is_active and exists (select 1 from public.merchants m where m.id = merchant_id and m.status = 'approved'))
    or merchant_id = (select public.my_merchant_id())
    or (select public.is_admin())
  );
create policy "deals: approved merchant creates" on public.deals for insert to authenticated
  with check (merchant_id = (select public.my_approved_merchant_id()));
create policy "deals: approved merchant edits" on public.deals for update to authenticated
  using (merchant_id = (select public.my_approved_merchant_id()))
  with check (merchant_id = (select public.my_approved_merchant_id()));

-- promotions: owners and admins only (the public feed uses live_promotions())
create policy "promotions: owner or admin reads" on public.promotions for select to authenticated
  using (merchant_id = (select public.my_merchant_id()) or (select public.is_admin()));

-- payments, vouchers, ledger: your own rows; admins see all
create policy "payment_orders: own or admin" on public.payment_orders for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "user_vouchers: own or admin" on public.user_vouchers for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "wallet_transactions: own or admin" on public.wallet_transactions for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- saved places: fully self-service
create policy "saved_places: own read" on public.saved_places for select to authenticated
  using (user_id = (select auth.uid()));
create policy "saved_places: own insert" on public.saved_places for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "saved_places: own delete" on public.saved_places for delete to authenticated
  using (user_id = (select auth.uid()));

-- companion & quests
create policy "companion_items: public" on public.companion_items for select to anon, authenticated using (true);
create policy "user_inventory: own" on public.user_inventory for select to authenticated using (user_id = (select auth.uid()));
create policy "quests: public" on public.quests for select to anon, authenticated using (is_active);
create policy "user_quest_progress: own" on public.user_quest_progress for select to authenticated using (user_id = (select auth.uid()));

-- content & settings
create policy "student_tips: published" on public.student_tips for select to anon, authenticated
  using (is_published or (select public.is_admin()));
create policy "app_settings: public read" on public.app_settings for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------
-- Grants. Start from nothing, then allow exactly what the policies above need.
-- (Supabase grants everything to anon/authenticated by default.)
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated;

grant select on public.merchants, public.deals, public.companion_items, public.quests,
                public.student_tips, public.app_settings to anon, authenticated;
grant select on public.profiles, public.merchant_private, public.promotions, public.payment_orders,
                public.user_vouchers, public.wallet_transactions, public.saved_places,
                public.user_inventory, public.user_quest_progress to authenticated;

-- the only columns a user can change directly
grant update (full_name, companion_species, companion_name) on public.profiles to authenticated;
grant update (name, description, zone, category, price_tier, walk_time_mins, tags, address, logo_url, place_id)
  on public.merchants to authenticated;
grant update (contact_name, contact_phone, business_reg_no) on public.merchant_private to authenticated;
grant insert (merchant_id, title, description, terms, eligibility, original_price_rm, deal_price_rm, cashback_pct,
              cashback_cap_rm, coins_reward, stock_limit, expires_at, is_active)
  on public.deals to authenticated;
grant update (title, description, terms, eligibility, original_price_rm, deal_price_rm, cashback_pct,
              cashback_cap_rm, coins_reward, stock_limit, expires_at, is_active)
  on public.deals to authenticated;
grant insert (user_id, place_id), delete on public.saved_places to authenticated;

-- private schema: never reachable through the API
revoke all on schema private from public;
