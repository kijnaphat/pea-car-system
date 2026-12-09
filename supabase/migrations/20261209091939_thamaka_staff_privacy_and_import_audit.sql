-- Thamaka only. Never apply this office-specific setup to the KPN database.
do $$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations
                 where name = 'thamaka_structure_only_bootstrap') then
    raise exception 'Expected the existing Thamaka bootstrap; refusing another database';
  end if;
end;
$$;

-- The public QR workflow uses get_staff_by_code, not a directory SELECT.
-- Keep that narrow lookup, but never expose staff codes, emails or phones as a list.
alter table public.staff enable row level security;
alter policy public_read_staff on public.staff to authenticated
  using ((select auth.uid()) is not null
    and coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role', '') = 'admin');
alter policy admin_manage_staff on public.staff to authenticated
  using ((select auth.uid()) is not null
    and coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role', '') = 'admin')
  with check ((select auth.uid()) is not null
    and coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role', '') = 'admin');
revoke all on table public.staff from public, anon;

-- Tighten the existing owner-context phone RPC; do not introduce a new bypass.
create or replace function public.get_staff_phone_by_name(p_full_name text)
returns text language plpgsql security definer set search_path = 'pg_catalog'
as $$
declare v_phone text;
begin
  if (select auth.uid()) is null
     or coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role', '') <> 'admin' then
    raise exception using errcode = '42501', message = 'กรุณาเข้าสู่ระบบผู้ดูแลเพื่อดูเบอร์โทร';
  end if;
  if p_full_name is null or pg_catalog.btrim(p_full_name) = '' then return null; end if;
  select s.phone into v_phone from public.staff s
  where s.full_name = pg_catalog.btrim(p_full_name) limit 1;
  return v_phone;
end;
$$;
revoke all on function public.get_staff_phone_by_name(text) from public, anon, authenticated;
grant execute on function public.get_staff_phone_by_name(text) to authenticated;

-- Import provenance is private and never part of the public staff API or Git data.
create table private.thamaka_import_batches (
  batch_key text primary key,
  source_files jsonb not null,
  staff_count integer not null,
  car_count integer not null,
  department_count integer not null,
  imported_at timestamptz not null default clock_timestamp()
);
create table private.thamaka_import_sources (
  batch_key text not null references private.thamaka_import_batches(batch_key),
  entity text not null check (entity in ('staff', 'car')),
  source_sheet text not null,
  source_row integer not null check (source_row > 0),
  public_id bigint not null,
  source_record jsonb not null,
  primary key (batch_key, entity, source_row)
);
alter table private.thamaka_import_batches enable row level security;
alter table private.thamaka_import_sources enable row level security;
revoke all on table private.thamaka_import_batches, private.thamaka_import_sources
  from public, anon, authenticated, service_role;
comment on table private.thamaka_import_sources is
  'Office-owner-only import provenance, including unresolved source values. Never exposed by the Data API.';

notify pgrst, 'reload schema';
