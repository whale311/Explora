-- Explora's Mini Restaurant: a TEST store for trying the whole payment flow.
-- It is not a real restaurant. Remove it before real students use the site
-- (see the "Remove the test store" block at the bottom).
--
-- How to use:
--   1. Change the email on the line marked  <-- YOUR ADMIN EMAIL  to the account
--      that should own the store (your admin account is fine). That account can
--      then open "Merchant dashboard" to check in vouchers. Leave it as is to
--      create the store without an owner.
--   2. Paste this whole file into Supabase > SQL Editor and click Run.
--   Running it again changes nothing: it only creates what is missing.
--
-- Buy the deals from a DIFFERENT account than the owner: nobody can buy from
-- their own store.

do $$
declare
  owner_email text := 'you@example.com';   -- <-- YOUR ADMIN EMAIL
  owner uuid;
  store uuid;
begin
  select id into owner from public.profiles where lower(email) = lower(owner_email);
  if owner is null then
    raise notice 'No account with email % yet, so the test store has no owner. Sign up first and run this again to set one.', owner_email;
  elsif exists (select 1 from public.merchants where owner_id = owner and name <> 'Explora''s Mini Restaurant') then
    raise notice '% already owns another store, so the test store has no owner.', owner_email;
    owner := null;
  end if;

  select id into store from public.merchants where name = 'Explora''s Mini Restaurant' and not is_demo;

  if store is null then
    insert into public.merchants (owner_id, place_id, name, description, zone, category, price_tier,
                                  walk_time_mins, tags, address, status, is_demo)
    values (owner, null, 'Explora''s Mini Restaurant',
            'TEST STORE for trying Explora''s checkout. Not a real restaurant, so please don''t visit.',
            'Bandar Sunway', 'Food', 1, 5, array['halal', 'aircon', 'wifi']::text[],
            'Test listing - no address', 'approved', false)
    returning id into store;

    insert into public.merchant_private (merchant_id, contact_name, review_note, reviewed_at)
    values (store, 'Explora team', 'Test store created by supabase/test-store.sql', now());
  elsif owner is not null then
    update public.merchants set owner_id = owner where id = store and owner_id is null;
  end if;

  -- RM1 paid deal: cheapest way to test a real QR transfer end to end
  if not exists (select 1 from public.deals where merchant_id = store and title = 'RM1 test kopi') then
    insert into public.deals (merchant_id, title, description, terms, original_price_rm, deal_price_rm,
                              cashback_pct, cashback_cap_rm, coins_reward, expires_at, is_active)
    values (store, 'RM1 test kopi', 'A RM1 test purchase for checking the payment flow.',
            'Test deal. Pay RM1 by QR, upload the receipt, then approve it in Admin > Payment queue.',
            3.00, 1.00, 0, null, 20, now() + interval '90 days', true);
  end if;

  -- RM5 deal with cashback: tests coins, cashback and the cashback cap at redemption
  if not exists (select 1 from public.deals where merchant_id = store and title = 'RM5 test lunch set') then
    insert into public.deals (merchant_id, title, description, terms, original_price_rm, deal_price_rm,
                              cashback_pct, cashback_cap_rm, coins_reward, expires_at, is_active)
    values (store, 'RM5 test lunch set', 'Test deal with 10% cashback, capped at RM3.',
            'Test deal. Cashback is credited when the store checks in the voucher.',
            8.00, 5.00, 10, 3.00, 20, now() + interval '90 days', true);
  end if;

  -- Free claim: no payment step, goes straight to the wallet
  if not exists (select 1 from public.deals where merchant_id = store and title = 'Free test drink upgrade') then
    insert into public.deals (merchant_id, title, description, terms, original_price_rm, deal_price_rm,
                              cashback_pct, cashback_cap_rm, coins_reward, expires_at, is_active)
    values (store, 'Free test drink upgrade', 'Free voucher for testing claims and check-in.',
            'Test deal. One per account.', null, 0, 0, null, 5, now() + interval '90 days', true);
  end if;

  raise notice 'Test store ready: %', store;
end $$;

-- Check it worked: should list 3 deals
select m.name, m.status, p.email as owner, d.title, d.deal_price_rm
from public.merchants m
left join public.profiles p on p.id = m.owner_id
join public.deals d on d.merchant_id = m.id
where m.name = 'Explora''s Mini Restaurant'
order by d.deal_price_rm desc;

-- ---------------------------------------------------------------------------
-- Remove the test store (run these 2 lines on their own when you're done).
-- Its deals and vouchers are deleted with it. Test payment orders stay in
-- Admin > All orders as a record.
-- ---------------------------------------------------------------------------
-- update public.profiles set role = 'student' where role = 'merchant' and id in (select owner_id from public.merchants where name = 'Explora''s Mini Restaurant');
-- delete from public.merchants where name = 'Explora''s Mini Restaurant' and not is_demo;
