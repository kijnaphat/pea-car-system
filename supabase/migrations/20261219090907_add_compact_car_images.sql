-- Only compact images referenced by a visible vehicle may be read by the website.
-- Leave the original bucket and its policies exactly as they are.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('car-images-compact', 'car-images-compact', false, 80000, array['image/webp','image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 80000, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "fleet_read_referenced_compact_car_photo" on storage.objects;
create policy "fleet_read_referenced_compact_car_photo" on storage.objects
for select to anon, authenticated
using (
  bucket_id = 'car-images-compact'
  and exists (select 1 from public.cars c where c.image_path = storage.objects.name and c.is_visible is distinct from false)
);

drop policy if exists "fleet_admin_read_compact_car_photo" on storage.objects;
create policy "fleet_admin_read_compact_car_photo" on storage.objects
for select to authenticated
using (bucket_id = 'car-images-compact' and coalesce((select auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');

drop policy if exists "fleet_admin_insert_compact_car_photo" on storage.objects;
create policy "fleet_admin_insert_compact_car_photo" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'car-images-compact'
  and coalesce((select auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin'
  and name ~ '^cars/[1-9][0-9]*/compact-v1-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(webp|jpg)$'
);

drop policy if exists "fleet_admin_remove_compact_car_photo" on storage.objects;
create policy "fleet_admin_remove_compact_car_photo" on storage.objects
for delete to authenticated
using (bucket_id = 'car-images-compact' and coalesce((select auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin');
