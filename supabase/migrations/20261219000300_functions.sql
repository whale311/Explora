-- Explora: server-side logic.
-- Every function that changes money, coins, vouchers, payments or roles is
-- SECURITY DEFINER, checks who is calling (auth.uid()) and validates input.
-- Internal helpers live in the "private" schema, which the API cannot reach.

-- ===========================================================================
-- Internal helpers
-- ===========================================================================
create or replace function private.random_code(len integer)
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; -- no 0/O, 1/I/L
  b bytea := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
  out text := '';
  i integer;
begin
  for i in 0..len - 1 loop
    -- skip the fixed version/variant bytes of each UUIDv4 (6, 8, 22, 24)
    out := out || substr(alphabet, (get_byte(b, (array[0,1,2,3,4,5,7,9,10,11,12,13,14,15,16,17,18,19,20,21,23,25,26,27,28,29,30,31])[(i % 28) + 1]) % length(alphabet)) + 1, 1);
  end loop;
  return out;
end $$;

create or replace function private.new_payment_ref()
returns text language plpgsql volatile set search_path = '' as $$
declare ref text; tries integer := 0;
begin
  loop
    tries := tries + 1;
    ref := 'EXP-' || to_char(now(), 'YY') || '-' || private.random_code(case when tries < 8 then 4 else 6 end);
    exit when not exists (select 1 from public.payment_orders where payment_ref_code = ref);
  end loop;
  return ref;
end $$;

create or replace function private.new_redemption_code()
returns text language plpgsql volatile set search_path = '' as $$
declare c text;
begin
  loop
    c := private.random_code(8);
    exit when not exists (select 1 from public.user_vouchers where redemption_code = c);
  end loop;
  return c;
end $$;

-- 64 hex characters from two UUIDv4s: the secret inside a voucher QR
create or replace function private.new_token()
returns text language sql volatile set search_path = '' as $$
  select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
$$;

-- Apply a coin/cashback change and record it in the ledger.
create or replace function private.add_wallet(p_user uuid, p_kind text, p_coins integer, p_cash numeric, p_ref uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles
     set coin_balance = coin_balance + p_coins,
         cashback_credit_rm = cashback_credit_rm + p_cash
   where id = p_user;
  insert into public.wallet_transactions (user_id, kind, coins_delta, cashback_delta_rm, ref_id, note)
  values (p_user, p_kind, p_coins, p_cash, p_ref, coalesce(p_note, ''));
end $$;

-- Advance quests for an event. p_absolute sets progress to a count instead of +1.
create or replace function private.bump_quest(p_user uuid, p_event text, p_absolute integer default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_quest_progress (user_id, quest_id)
  select p_user, q.id from public.quests q where q.event = p_event and q.is_active
  on conflict do nothing;

  update public.user_quest_progress up
     set progress = np.v,
         completed_at = case when np.v >= np.target then now() end
    from (
      select q.id, q.target,
             case when p_absolute is null then least(u.progress + 1, q.target)
                  else greatest(u.progress, least(p_absolute, q.target)) end as v
        from public.quests q
        join public.user_quest_progress u on u.quest_id = q.id and u.user_id = p_user
       where q.event = p_event and q.is_active and u.completed_at is null
    ) np
   where up.user_id = p_user and up.quest_id = np.id;
end $$;

-- Deliver what an approved order paid for. Idempotent.
-- Called by admin approval today, and by confirm_gateway_payment() once a
-- payment gateway sends webhooks.
create or replace function private.fulfil_order(p_order_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.payment_orders;
begin
  select * into o from public.payment_orders where id = p_order_id;
  if o.status <> 'approved' then
    raise exception 'Order % is not approved', o.payment_ref_code;
  end if;

  if o.order_type = 'student_deal' then
    if exists (select 1 from public.user_vouchers where order_id = o.id) then
      return;
    end if;
    insert into public.user_vouchers (user_id, deal_id, order_id, redemption_code, qr_token)
    values (o.user_id, o.reference_id, o.id, private.new_redemption_code(), private.new_token());
    if o.coins_to_earn > 0 then
      perform private.add_wallet(o.user_id, 'purchase_bonus', o.coins_to_earn, 0, o.id, o.item_label);
    end if;
    if o.amount_rm > 0 then
      perform private.bump_quest(o.user_id, 'purchase');
    end if;
  else
    update public.promotions
       set status = case when end_date < current_date then 'expired'::public.promo_status else 'active'::public.promo_status end
     where id = o.reference_id and status not in ('active', 'expired');
  end if;
end $$;

-- ===========================================================================
-- Auth triggers: create the profile, keep email + student verification in sync
-- ===========================================================================
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, student_verified)
  values (
    new.id,
    coalesce(new.email, ''),
    left(trim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')), 80),
    new.email_confirmed_at is not null and right(lower(coalesce(new.email, '')), 19) = '@student.monash.edu'
  );
  perform private.add_wallet(new.id, 'welcome_bonus', 100, 0, null, 'Welcome to Explora');
  return new;
end $$;

create or replace function private.handle_user_updated()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles
     set email = coalesce(new.email, email),
         student_verified = new.email_confirmed_at is not null
                            and right(lower(coalesce(new.email, '')), 19) = '@student.monash.edu'
   where id = new.id;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();
create trigger on_auth_user_updated after update of email, email_confirmed_at on auth.users
  for each row execute function private.handle_user_updated();

-- saved places count towards the "save places" quests
create or replace function private.on_saved_place()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.bump_quest(new.user_id, 'save_place',
    (select count(*)::integer from public.saved_places where user_id = new.user_id));
  return new;
end $$;
create trigger saved_places_quest after insert on public.saved_places
  for each row execute function private.on_saved_place();

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger deals_touch before update on public.deals
  for each row execute function private.touch_updated_at();

-- ===========================================================================
-- Checkout (paymentsService on the client wraps these)
-- ===========================================================================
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

create or replace function public.create_promotion_order(
  p_placement public.placement_type, p_start date, p_end date, p_headline text, p_deal_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  mid uuid := public.my_approved_merchant_id();
  m public.merchants;
  s public.app_settings;
  days integer;
  fee numeric(10,2);
  pid uuid;
  o public.payment_orders;
begin
  if mid is null then raise exception 'Only approved merchants can buy promotion slots.' using errcode = '42501'; end if;
  if p_start is null or p_end is null then raise exception 'Choose a start and end date.'; end if;
  if p_start < current_date then raise exception 'The start date can''t be in the past.'; end if;
  if p_start > current_date + 90 then raise exception 'Book at most 90 days ahead.'; end if;
  if p_end < p_start then raise exception 'The end date must be on or after the start date.'; end if;
  days := p_end - p_start + 1;
  if days > 60 then raise exception 'A promotion can run for at most 60 days.'; end if;
  if char_length(trim(coalesce(p_headline, ''))) < 3 then raise exception 'Write a short headline (3 to 80 characters).'; end if;
  if p_deal_id is not null and not exists (select 1 from public.deals where id = p_deal_id and merchant_id = mid) then
    raise exception 'That deal doesn''t belong to your store.';
  end if;
  if (select count(*) from public.promotions where merchant_id = mid and status in ('pending_payment', 'pending_verification')) >= 5 then
    raise exception 'You have 5 unpaid promotions. Pay or cancel one first.';
  end if;

  select * into m from public.merchants where id = mid;
  select * into s from public.app_settings where id = 1;
  fee := days * case when p_placement = 'featured_banner' then s.featured_banner_rate_rm else s.sponsored_card_rate_rm end;

  insert into public.promotions (merchant_id, placement_type, headline, deal_id, start_date, end_date, fee_rm)
  values (mid, p_placement, left(trim(p_headline), 80), p_deal_id, p_start, p_end, fee)
  returning id into pid;

  insert into public.payment_orders
    (user_id, order_type, reference_id, item_label, merchant_name, payment_ref_code, amount_rm)
  values
    (auth.uid(), 'merchant_promotion', pid,
     case when p_placement = 'featured_banner' then 'Featured banner' else 'Sponsored card' end
       || ' · ' || days || (case when days = 1 then ' day' else ' days' end)
       || ' (' || to_char(p_start, 'DD Mon') || ' – ' || to_char(p_end, 'DD Mon YYYY') || ')',
     m.name, private.new_payment_ref(), fee)
  returning * into o;

  if fee = 0 then
    update public.payment_orders set status = 'approved', provider = 'free_claim', verified_at = now()
     where id = o.id returning * into o;
    perform private.fulfil_order(o.id);
  end if;
  return to_jsonb(o);
end $$;

create or replace function public.submit_payment_proof(p_order_id uuid, p_receipt_path text, p_sender_name text, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  o public.payment_orders;
begin
  select * into o from public.payment_orders where id = p_order_id and user_id = uid for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.status not in ('awaiting_payment', 'rejected') then
    raise exception 'This order can''t take a new receipt (it is %).', replace(o.status::text, '_', ' ');
  end if;
  if p_receipt_path is null
     or p_receipt_path !~* ('^' || uid::text || '/' || o.id::text || '/[a-z0-9._-]{1,80}\.(png|jpe?g|webp|pdf)$') then
    raise exception 'Upload a PNG, JPG, WEBP or PDF receipt.';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'receipts' and name = p_receipt_path) then
    raise exception 'We couldn''t find the uploaded receipt. Please upload it again.';
  end if;
  if char_length(coalesce(p_sender_name, '')) > 80 or char_length(coalesce(p_note, '')) > 300 then
    raise exception 'Sender name or note is too long.';
  end if;

  update public.payment_orders
     set receipt_path = p_receipt_path,
         sender_name = nullif(trim(p_sender_name), ''),
         payer_note = nullif(trim(p_note), ''),
         status = 'pending_verification',
         rejection_reason = null,
         submitted_at = now(),
         updated_at = now()
   where id = o.id
  returning * into o;

  if o.order_type = 'merchant_promotion' then
    update public.promotions set status = 'pending_verification' where id = o.reference_id;
  end if;
  return to_jsonb(o);
end $$;

create or replace function public.cancel_order(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.payment_orders;
begin
  select * into o from public.payment_orders where id = p_order_id and user_id = auth.uid() for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.status not in ('awaiting_payment', 'rejected') then
    raise exception 'Only unpaid or rejected orders can be cancelled.';
  end if;
  update public.payment_orders set status = 'cancelled', updated_at = now() where id = o.id returning * into o;
  if o.order_type = 'merchant_promotion' then
    update public.promotions set status = 'cancelled' where id = o.reference_id;
  end if;
  return to_jsonb(o);
end $$;

-- ===========================================================================
-- Admin: payment verification
-- ===========================================================================
create or replace function public.admin_approve_order(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  o public.payment_orders;
  d public.deals;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  select * into o from public.payment_orders where id = p_order_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.status not in ('pending_verification', 'awaiting_payment') then
    raise exception 'Only orders that are waiting for payment or verification can be approved (this one is %).', replace(o.status::text, '_', ' ');
  end if;
  if o.order_type = 'student_deal' then
    select * into d from public.deals where id = o.reference_id for update;
    if d.stock_limit is not null and
       (select count(*) from public.payment_orders
         where order_type = 'student_deal' and reference_id = d.id and status = 'approved') >= d.stock_limit then
      raise exception 'This deal is sold out. Reject the order and refund the payer.';
    end if;
  end if;

  update public.payment_orders
     set status = 'approved', verified_by = auth.uid(), verified_at = now(), rejection_reason = null, updated_at = now()
   where id = o.id
  returning * into o;
  perform private.fulfil_order(o.id);
  return to_jsonb(o);
end $$;

create or replace function public.admin_reject_order(p_order_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.payment_orders;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_reason, ''))) not between 3 and 300 then
    raise exception 'Give a short reason (3 to 300 characters).';
  end if;
  select * into o from public.payment_orders where id = p_order_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.status not in ('pending_verification', 'awaiting_payment') then
    raise exception 'Only orders that are waiting for payment or verification can be rejected (this one is %).', replace(o.status::text, '_', ' ');
  end if;
  update public.payment_orders
     set status = 'rejected', rejection_reason = trim(p_reason), verified_by = auth.uid(), verified_at = now(), updated_at = now()
   where id = o.id
  returning * into o;
  if o.order_type = 'merchant_promotion' then
    update public.promotions set status = 'rejected' where id = o.reference_id;
  end if;
  return to_jsonb(o);
end $$;

-- For a future payment gateway webhook (Supabase Edge Function using the
-- service-role key). Not callable from the browser.
create or replace function public.confirm_gateway_payment(p_ref text, p_amount numeric, p_provider text, p_txn_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.payment_orders;
begin
  select * into o from public.payment_orders where payment_ref_code = p_ref for update;
  if not found then raise exception 'Unknown payment reference %', p_ref; end if;
  if o.status = 'approved' then return to_jsonb(o); end if; -- webhooks may retry
  if o.status not in ('awaiting_payment', 'pending_verification', 'rejected') then
    raise exception 'Order % is %', p_ref, o.status;
  end if;
  if p_amount <> o.amount_rm then
    raise exception 'Amount mismatch for %: expected %, got %', p_ref, o.amount_rm, p_amount;
  end if;
  update public.payment_orders
     set status = 'approved', provider = p_provider, provider_txn_id = p_txn_id, verified_at = now(), updated_at = now()
   where id = o.id
  returning * into o;
  perform private.fulfil_order(o.id);
  return to_jsonb(o);
end $$;

-- ===========================================================================
-- Wallet reads
-- ===========================================================================
create or replace function public.my_vouchers()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x ->> 'created_at' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', v.id, 'deal_id', v.deal_id, 'order_id', v.order_id,
      'redemption_code', v.redemption_code, 'qr_token', v.qr_token,
      'status', case when v.status = 'active' and d.expires_at is not null and d.expires_at <= now() then 'expired' else v.status::text end,
      'redeemed_at', v.redeemed_at, 'bill_rm', v.bill_rm, 'cashback_rm', v.cashback_rm, 'created_at', v.created_at,
      'title', d.title, 'description', d.description, 'terms', d.terms, 'expires_at', d.expires_at,
      'deal_price_rm', d.deal_price_rm, 'cashback_pct', d.cashback_pct, 'cashback_cap_rm', d.cashback_cap_rm,
      'merchant_id', m.id, 'merchant_name', m.name, 'place_id', m.place_id, 'zone', m.zone
    ) as x
    from public.user_vouchers v
    join public.deals d on d.id = v.deal_id
    join public.merchants m on m.id = d.merchant_id
    where v.user_id = auth.uid()
  ) t;
$$;

-- ===========================================================================
-- Merchant: voucher check-in and analytics
-- ===========================================================================
create or replace function private.merchant_voucher(p_code text, p_lock boolean)
returns public.user_vouchers language plpgsql security definer set search_path = '' as $$
declare
  mid uuid := public.my_approved_merchant_id();
  raw text := trim(coalesce(p_code, ''));
  code text;
  v public.user_vouchers;
begin
  if mid is null then raise exception 'Only approved merchants can check vouchers.' using errcode = '42501'; end if;
  if raw ilike 'EXPLORA-V:%' then
    code := substr(raw, 11);
    select uv.* into v from public.user_vouchers uv join public.deals d on d.id = uv.deal_id
     where uv.qr_token = code and d.merchant_id = mid;
  else
    code := upper(regexp_replace(raw, '[^A-Za-z0-9]', '', 'g'));
    select uv.* into v from public.user_vouchers uv join public.deals d on d.id = uv.deal_id
     where uv.redemption_code = code and d.merchant_id = mid;
  end if;
  if v.id is null then raise exception 'No voucher with that code for your store.'; end if;
  if p_lock then
    select * into v from public.user_vouchers where id = v.id for update;
  end if;
  return v;
end $$;

create or replace function public.merchant_lookup_voucher(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.user_vouchers; d public.deals; p public.profiles;
begin
  v := private.merchant_voucher(p_code, false);
  select * into d from public.deals where id = v.deal_id;
  select * into p from public.profiles where id = v.user_id;
  return jsonb_build_object(
    'id', v.id, 'code', v.redemption_code,
    'status', case when v.status = 'active' and d.expires_at is not null and d.expires_at <= now() then 'expired' else v.status::text end,
    'redeemed_at', v.redeemed_at, 'created_at', v.created_at,
    'deal_title', d.title, 'deal_price_rm', d.deal_price_rm, 'cashback_pct', d.cashback_pct, 'cashback_cap_rm', d.cashback_cap_rm,
    'expires_at', d.expires_at,
    'student_first_name', coalesce(nullif(split_part(trim(p.full_name), ' ', 1), ''), 'Student'),
    'student_verified', p.student_verified
  );
end $$;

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
  perform private.bump_quest(v.user_id, 'redeem');
  return jsonb_build_object('id', v.id, 'deal_title', d.title, 'cashback_rm', cash, 'redeemed_at', now());
end $$;

create or replace function public.merchant_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare mid uuid := public.my_merchant_id();
begin
  if mid is null then raise exception 'No merchant account.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'deals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'title', d.title, 'is_active', d.is_active, 'deal_price_rm', d.deal_price_rm,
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

-- ===========================================================================
-- Promotions on the public feed
-- ===========================================================================
create or replace function public.live_promotions()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'placement_type', p.placement_type, 'headline', p.headline, 'deal_id', p.deal_id,
    'merchant_id', m.id, 'merchant_name', m.name, 'place_id', m.place_id, 'category', m.category,
    'zone', m.zone, 'logo_url', m.logo_url
  ) order by p.start_date, p.created_at), '[]'::jsonb)
  from public.promotions p join public.merchants m on m.id = p.merchant_id
  where p.status = 'active' and m.status = 'approved'
    and current_date between p.start_date and p.end_date;
$$;

create or replace function public.track_promotion(p_id uuid, p_kind text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_kind = 'impression' then
    update public.promotions set impressions = impressions + 1
     where id = p_id and status = 'active' and current_date between start_date and end_date;
  elsif p_kind = 'click' then
    update public.promotions set clicks = clicks + 1
     where id = p_id and status = 'active' and current_date between start_date and end_date;
  end if;
end $$;

-- ===========================================================================
-- Companion & quests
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

create or replace function public.equip_companion_item(p_item text, p_equip boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s text;
begin
  select ci.slot into s from public.companion_items ci
    join public.user_inventory ui on ui.item_id = ci.id and ui.user_id = uid
   where ci.id = p_item;
  if s is null then raise exception 'You don''t own that item.'; end if;
  update public.user_inventory set equipped = false
   where user_id = uid and item_id in (select id from public.companion_items where slot = s);
  if p_equip then
    update public.user_inventory set equipped = true where user_id = uid and item_id = p_item;
  end if;
end $$;

create or replace function public.claim_quest_reward(p_quest text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  up public.user_quest_progress;
  q public.quests;
begin
  select * into up from public.user_quest_progress where user_id = uid and quest_id = p_quest for update;
  if not found or up.completed_at is null then raise exception 'Finish the quest first.'; end if;
  if up.claimed_at is not null then raise exception 'You already claimed this reward.'; end if;
  select * into q from public.quests where id = p_quest;
  update public.user_quest_progress set claimed_at = now() where user_id = uid and quest_id = p_quest;
  perform private.add_wallet(uid, 'quest_reward', q.reward_coins, 0, null, q.title);
  return jsonb_build_object('quest', q.id, 'coins', q.reward_coins);
end $$;

-- ===========================================================================
-- Merchant onboarding
-- ===========================================================================
create or replace function public.request_merchant(
  p_name text, p_category text, p_zone text, p_place_id integer, p_walk_time_mins integer,
  p_description text, p_address text, p_contact_name text, p_contact_phone text, p_business_reg_no text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  m public.merchants;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  if char_length(trim(coalesce(p_contact_name, ''))) < 2 or char_length(trim(coalesce(p_contact_phone, ''))) < 6 then
    raise exception 'Add a contact name and phone number so the team can verify your store.';
  end if;
  if p_place_id is not null and exists (
      select 1 from public.merchants where place_id = p_place_id and not is_demo
        and status in ('pending', 'approved') and owner_id is distinct from uid) then
    raise exception 'Another merchant account already manages this place. Contact the Explora team if this is your store.';
  end if;

  select * into m from public.merchants where owner_id = uid;
  if found and m.status <> 'rejected' then
    raise exception 'You already have a merchant account (status: %).', m.status;
  end if;

  if found then
    update public.merchants
       set name = trim(p_name), category = p_category, zone = p_zone, place_id = p_place_id,
           walk_time_mins = p_walk_time_mins, description = coalesce(trim(p_description), ''),
           address = coalesce(trim(p_address), ''), status = 'pending'
     where id = m.id returning * into m;
    update public.merchant_private
       set contact_name = trim(p_contact_name), contact_phone = trim(p_contact_phone),
           business_reg_no = coalesce(trim(p_business_reg_no), ''), review_note = null
     where merchant_id = m.id;
  else
    insert into public.merchants (owner_id, name, category, zone, place_id, walk_time_mins, description, address)
    values (uid, trim(p_name), p_category, p_zone, p_place_id, p_walk_time_mins,
            coalesce(trim(p_description), ''), coalesce(trim(p_address), ''))
    returning * into m;
    insert into public.merchant_private (merchant_id, contact_name, contact_phone, business_reg_no)
    values (m.id, trim(p_contact_name), trim(p_contact_phone), coalesce(trim(p_business_reg_no), ''));
  end if;
  return to_jsonb(m);
end $$;

create or replace function public.admin_review_merchant(p_merchant_id uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.merchants;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  select * into m from public.merchants where id = p_merchant_id for update;
  if not found then raise exception 'Merchant not found.'; end if;
  if not p_approve and char_length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'Give the applicant a short reason.';
  end if;

  update public.merchants set status = case when p_approve then 'approved'::public.merchant_status else 'rejected'::public.merchant_status end
   where id = m.id returning * into m;
  update public.merchant_private
     set review_note = case when p_approve then null else trim(p_note) end, reviewed_by = auth.uid(), reviewed_at = now()
   where merchant_id = m.id;

  if p_approve then
    update public.profiles set role = 'merchant' where id = m.owner_id and role = 'student';
    -- the real store replaces any seeded preview listing for the same place
    if m.place_id is not null then
      update public.deals set is_active = false
       where merchant_id in (select id from public.merchants where place_id = m.place_id and is_demo);
      update public.merchants set status = 'suspended' where place_id = m.place_id and is_demo;
    end if;
  end if;
  return to_jsonb(m);
end $$;

create or replace function public.admin_set_merchant_status(p_merchant_id uuid, p_status public.merchant_status)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  update public.merchants set status = p_status where id = p_merchant_id;
end $$;

create or replace function public.admin_set_role(p_user_id uuid, p_role public.app_role)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if p_user_id = auth.uid() then raise exception 'You can''t change your own role.'; end if;
  update public.profiles set role = p_role where id = p_user_id;
end $$;

create or replace function public.admin_update_settings(
  p_qr_url text, p_recipient text, p_instructions text, p_banner_rate numeric, p_card_rate numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.app_settings;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if p_qr_url is not null and p_qr_url !~ '^(https?://|assets/)' then raise exception 'The QR image must be an http(s) URL.'; end if;
  if char_length(coalesce(p_instructions, '')) > 600 or char_length(coalesce(p_recipient, '')) > 80 then
    raise exception 'Text is too long.';
  end if;
  update public.app_settings
     set payment_qr_url = nullif(trim(p_qr_url), ''),
         recipient_name = nullif(trim(p_recipient), ''),
         payment_instructions = coalesce(nullif(trim(p_instructions), ''), payment_instructions),
         featured_banner_rate_rm = coalesce(p_banner_rate, featured_banner_rate_rm),
         sponsored_card_rate_rm = coalesce(p_card_rate, sponsored_card_rate_rm),
         updated_by = auth.uid(), updated_at = now()
   where id = 1 returning * into s;
  return to_jsonb(s);
end $$;

create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'revenue_total', (select coalesce(sum(amount_rm), 0) from public.payment_orders where status = 'approved'),
    'revenue_deals', (select coalesce(sum(amount_rm), 0) from public.payment_orders where status = 'approved' and order_type = 'student_deal'),
    'revenue_promotions', (select coalesce(sum(amount_rm), 0) from public.payment_orders where status = 'approved' and order_type = 'merchant_promotion'),
    'revenue_this_month', (select coalesce(sum(amount_rm), 0) from public.payment_orders
                            where status = 'approved' and verified_at >= date_trunc('month', now())),
    'pending_count', (select count(*) from public.payment_orders where status = 'pending_verification'),
    'pending_amount', (select coalesce(sum(amount_rm), 0) from public.payment_orders where status = 'pending_verification'),
    'awaiting_count', (select count(*) from public.payment_orders where status = 'awaiting_payment'),
    'merchants_pending', (select count(*) from public.merchants where status = 'pending'),
    'cashback_liability', (select coalesce(sum(cashback_credit_rm), 0) from public.profiles),
    'users', (select jsonb_object_agg(role, n) from (select role, count(*) n from public.profiles group by role) r),
    'monthly', coalesce((select jsonb_agg(jsonb_build_object('month', mth, 'deals', dl, 'promotions', pr) order by mth) from (
        select to_char(date_trunc('month', verified_at), 'YYYY-MM') mth,
               sum(amount_rm) filter (where order_type = 'student_deal') dl,
               sum(amount_rm) filter (where order_type = 'merchant_promotion') pr
          from public.payment_orders
         where status = 'approved' and amount_rm > 0 and verified_at >= date_trunc('month', now()) - interval '5 months'
         group by 1) t), '[]'::jsonb)
  );
end $$;

-- ===========================================================================
-- Function privileges: nothing is callable unless granted here
-- ===========================================================================
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant execute on function
  public.is_admin(), public.my_merchant_id(), public.my_approved_merchant_id(),
  public.live_promotions(), public.track_promotion(uuid, text)
to anon, authenticated;

grant execute on function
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
  public.admin_overview()
to authenticated;

grant execute on function public.confirm_gateway_payment(text, numeric, text, text) to service_role;
