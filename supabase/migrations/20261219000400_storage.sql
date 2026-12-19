-- Explora: file storage.
--  receipts       private. Path: <user id>/<order id>/<file>. Max 5 MB, PNG/JPG/WEBP/PDF.
--                 The uploader and admins can read; nobody can overwrite or delete.
--  public-assets  public. settings/... (admins: payment QR) and merchants/<merchant id>/... (store logos).
-- The bucket limits are enforced by Supabase Storage itself, not just by the browser.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('receipts', 'receipts', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
  ('public-assets', 'public-assets', true, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "receipts: upload to own open order" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and exists (
      select 1 from public.payment_orders o
       where o.id::text = (storage.foldername(name))[2]
         and o.user_id = (select auth.uid())
         and o.status in ('awaiting_payment', 'rejected'))
    and lower(storage.extension(name)) in ('png', 'jpg', 'jpeg', 'webp', 'pdf')
  );

create policy "receipts: read own or admin" on storage.objects for select to authenticated
  using (
    bucket_id = 'receipts'
    and ((storage.foldername(name))[1] = (select auth.uid()::text) or (select public.is_admin()))
  );

create policy "public-assets: admins upload settings" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'public-assets'
    and (storage.foldername(name))[1] = 'settings'
    and (select public.is_admin())
  );

create policy "public-assets: merchants upload own logo" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'public-assets'
    and (storage.foldername(name))[1] = 'merchants'
    and (storage.foldername(name))[2] = (select public.my_merchant_id()::text)
  );
