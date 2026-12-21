-- Explora: vendor deal review and admin notifications.
--
-- Run this ONCE in the SQL Editor, after 20261220000100_features.sql.
-- Paste and run the whole file: the SQL Editor runs it as one transaction.
--
-- What changes:
--  * Deals a merchant creates, or changes (title, prices, cashback, terms…),
--    wait for an admin to approve them before students can see or buy them.
--    Deals that are live today stay live.
--  * admin_pending_counts() feeds the admin notification badge.
--  * payment_orders is added to Realtime so the badge updates the moment a
--    student uploads a receipt (Row Level Security still applies: a student
--    only ever receives their own orders, an admin receives all).

-- ===========================================================================
-- 1. Deal review
-- ===========================================================================
create type public.deal_review as enum ('pending', 'approved', 'rejected');

-- Existing deals keep 'approved' (the column default for rows written without
-- a signed-in user, e.g. seed.sql). Merchants' own inserts are forced to
-- 'pending' by the trigger below.
alter table public.deals
  add column review_status public.deal_review not null default 'approved',
  add column review_note text check (char_length(review_note) <= 300),
  add column submitted_at timestamptz,
  add column reviewed_by uuid references public.profiles (id),
  add column reviewed_at timestamptz;
create index deals_review_pending_idx on public.deals (submitted_at) where review_status = 'pending';

-- Clients have no column grant on the review columns, so only this trigger
-- (for merchants) and admin_review_deal (for admins) can change them.
create or replace function private.deals_review_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- SQL Editor, seeds and service jobs run without a signed-in user; admins are trusted
  if auth.uid() is null or public.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.review_status := 'pending';
    new.review_note := null; new.reviewed_by := null; new.reviewed_at := null;
    new.submitted_at := now();
    return new;
  end if;
  new.review_status := old.review_status; new.review_note := old.review_note;
  new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at; new.submitted_at := old.submitted_at;
  -- anything a student relies on changed, or a rejected deal was edited: back to the queue.
  -- Pausing, stock and end date don't need a new review.
  if (new.title, new.description, new.terms, new.eligibility, new.original_price_rm, new.deal_price_rm,
      new.cashback_pct, new.cashback_cap_rm, new.coins_reward)
     is distinct from
     (old.title, old.description, old.terms, old.eligibility, old.original_price_rm, old.deal_price_rm,
      old.cashback_pct, old.cashback_cap_rm, old.coins_reward)
     or old.review_status = 'rejected' then
    new.review_status := 'pending';
    new.review_note := null;
    new.submitted_at := now();
  end if;
  return new;
end $$;
create trigger deals_review before insert or update on public.deals
  for each row execute function private.deals_review_guard();

-- Students only see approved deals. Owners and admins see everything.
drop policy "deals: read public or own" on public.deals;
create policy "deals: read public or own" on public.deals for select to anon, authenticated
  using (
    (is_active and review_status = 'approved'
      and exists (select 1 from public.merchants m where m.id = merchant_id and m.status = 'approved'))
    or merchant_id = (select public.my_merchant_id())
    or (select public.is_admin())
  );

-- Same as before, plus: the deal must be approved.
create or replace function public.create_deal_order(p_deal_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  d public.deals;
  m public.merchants;
  o public.payment_orders;
  held integer;
begin
  if uid is null then raise exception 'Sign in to get this deal.' using errcode = '28000'; end if;

  -- lock the deal so two buyers can't both take the last unit
  select * into d from public.deals where id = p_deal_id for update;
  if not found or not d.is_active then raise exception 'This deal is not available.'; end if;
  if d.review_status <> 'approved' then raise exception 'This deal is not available.'; end if;
  if d.is_demo then raise exception 'This is a preview deal. It is not on sale yet.'; end if;
  if d.expires_at is not null and d.expires_at <= now() then raise exception 'This deal has expired.'; end if;
  select * into m from public.merchants where id = d.merchant_id;
  if m.status <> 'approved' then raise exception 'This merchant is not taking orders right now.'; end if;
  if m.owner_id = uid then raise exception 'You can''t buy a deal from your own store.'; end if;

  -- reuse an open order for the same deal instead of making duplicates
  select * into o from public.payment_orders
   where user_id = uid and order_type = 'student_deal' and reference_id = d.id
     and status in ('awaiting_payment', 'pending_verification', 'rejected')
   order by created_at desc limit 1;
  if found then return to_jsonb(o); end if;

  if d.deal_price_rm = 0 and exists (select 1 from public.user_vouchers where user_id = uid and deal_id = d.id) then
    raise exception 'You already claimed this deal. It''s in your wallet.';
  end if;
  if (select count(*) from public.payment_orders where user_id = uid and status = 'awaiting_payment') >= 5 then
    raise exception 'You have 5 unpaid orders. Pay or cancel one first.';
  end if;
  if d.stock_limit is not null then
    select count(*) into held from public.payment_orders
     where order_type = 'student_deal' and reference_id = d.id
       and (status in ('approved', 'pending_verification')
            or (status = 'awaiting_payment' and created_at > now() - interval '24 hours'));
    if held >= d.stock_limit then raise exception 'Sorry, this deal is sold out.'; end if;
  end if;

  insert into public.payment_orders
    (user_id, order_type, reference_id, item_label, merchant_name, payment_ref_code, amount_rm, coins_to_earn,
     status, provider, verified_at)
  values
    (uid, 'student_deal', d.id, d.title, m.name, private.new_payment_ref(), d.deal_price_rm, d.coins_reward,
     case when d.deal_price_rm = 0 then 'approved'::public.order_status else 'awaiting_payment'::public.order_status end,
     case when d.deal_price_rm = 0 then 'free_claim' else 'manual_qr' end,
     case when d.deal_price_rm = 0 then now() end)
  returning * into o;

  if o.status = 'approved' then
    perform private.fulfil_order(o.id);
  end if;
  return to_jsonb(o);
end $$;

-- Promotions only link to deals students can open. Dates are Malaysian dates
-- (the database clock is UTC, so before 8am MYT "current_date" was still yesterday).
create or replace function public.live_promotions()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'placement_type', p.placement_type, 'headline', p.headline,
    'deal_id', (select d.id from public.deals d where d.id = p.deal_id and d.is_active and d.review_status = 'approved'),
    'merchant_id', m.id, 'merchant_name', m.name, 'place_id', m.place_id, 'category', m.category,
    'zone', m.zone, 'logo_url', m.logo_url
  ) order by p.start_date, p.created_at), '[]'::jsonb)
  from public.promotions p join public.merchants m on m.id = p.merchant_id
  where p.status = 'active' and m.status = 'approved'
    and private.today_myt() between p.start_date and p.end_date;
$$;

create or replace function public.track_promotion(p_id uuid, p_kind text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_kind = 'impression' then
    update public.promotions set impressions = impressions + 1
     where id = p_id and status = 'active' and private.today_myt() between start_date and end_date;
  elsif p_kind = 'click' then
    update public.promotions set clicks = clicks + 1
     where id = p_id and status = 'active' and private.today_myt() between start_date and end_date;
  end if;
end $$;

-- Merchant dashboard: include each deal's review state.
create or replace function public.merchant_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare mid uuid := public.my_merchant_id();
begin
  if mid is null then raise exception 'No merchant account.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'deals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'title', d.title, 'is_active', d.is_active, 'deal_price_rm', d.deal_price_rm,
        'review_status', d.review_status, 'review_note', d.review_note,
        'orders_paid', (select count(*) from public.payment_orders o where o.order_type = 'student_deal' and o.reference_id = d.id and o.status = 'approved'),
        'revenue_rm', (select coalesce(sum(amount_rm), 0) from public.payment_orders o where o.order_type = 'student_deal' and o.reference_id = d.id and o.status = 'approved'),
        'vouchers', (select count(*) from public.user_vouchers v where v.deal_id = d.id),
        'redeemed', (select count(*) from public.user_vouchers v where v.deal_id = d.id and v.status = 'redeemed'),
        'cashback_rm', (select coalesce(sum(cashback_rm), 0) from public.user_vouchers v where v.deal_id = d.id)
      ) order by d.created_at desc)
      from public.deals d where d.merchant_id = mid), '[]'::jsonb),
    'recent_redemptions', coalesce((
      select jsonb_agg(r) from (
        select jsonb_build_object('deal_title', d.title, 'redeemed_at', v.redeemed_at, 'bill_rm', v.bill_rm, 'cashback_rm', v.cashback_rm) r
          from public.user_vouchers v join public.deals d on d.id = v.deal_id
         where d.merchant_id = mid and v.status = 'redeemed'
         order by v.redeemed_at desc limit 10) t), '[]'::jsonb)
  );
end $$;

create or replace function public.admin_review_deal(p_deal uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.deals;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if p_approve is null then raise exception 'Choose approve or reject.'; end if;
  if not p_approve and char_length(trim(coalesce(p_note, ''))) not between 3 and 300 then
    raise exception 'Give the merchant a short reason (3 to 300 characters).';
  end if;
  select * into d from public.deals where id = p_deal for update;
  if not found then raise exception 'Deal not found.'; end if;
  if d.is_demo then raise exception 'Preview deals are managed in seed.sql.'; end if;
  update public.deals
     set review_status = case when p_approve then 'approved'::public.deal_review else 'rejected'::public.deal_review end,
         review_note = case when p_approve then null else trim(p_note) end,
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = d.id
  returning * into d;
  return to_jsonb(d);
end $$;

-- ===========================================================================
-- 2. Admin notifications
-- ===========================================================================
create or replace function public.admin_pending_counts()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'payments', (select count(*) from public.payment_orders where status = 'pending_verification'),
    'awaiting', (select count(*) from public.payment_orders where status = 'awaiting_payment'),
    'merchants', (select count(*) from public.merchants where status = 'pending' and not is_demo),
    'deals', (select count(*) from public.deals d join public.merchants m on m.id = d.merchant_id
               where d.review_status = 'pending' and not d.is_demo and m.status = 'approved'),
    'reports', (select count(*) from public.message_reports where resolved_at is null),
    'latest_payment', (select jsonb_build_object('id', o.id, 'ref', o.payment_ref_code, 'amount_rm', o.amount_rm,
                                                 'item', o.item_label, 'submitted_at', o.submitted_at)
                         from public.payment_orders o where o.status = 'pending_verification'
                        order by o.submitted_at desc nulls last limit 1)
  );
end $$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.payment_orders;
  end if;
end $$;

-- ===========================================================================
-- 3. Function privileges
-- ===========================================================================
revoke execute on function private.deals_review_guard() from public, anon, authenticated;
revoke execute on function public.admin_review_deal(uuid, boolean, text), public.admin_pending_counts() from public, anon;
grant execute on function public.admin_review_deal(uuid, boolean, text), public.admin_pending_counts() to authenticated;
