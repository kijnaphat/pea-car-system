-- Empty vehicle-photo bucket for this office, never a copy of KPN Storage.
do $$ begin
  if not exists(select 1 from supabase_migrations.schema_migrations
                where name='thamaka_structure_only_bootstrap') then
    raise exception 'Expected Thamaka database';
  end if;
end; $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('car-images','car-images',true,5242880,
       array['image/jpeg','image/png','image/webp','image/avif'])
on conflict(id) do nothing;
