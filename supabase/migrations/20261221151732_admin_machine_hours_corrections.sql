create table public.machine_hours_corrections (
  id bigint generated always as identity primary key,
  batch_id uuid not null,
  trip_log_id bigint not null references public.trip_logs(id) on delete restrict,
  field_name text not null check (field_name in ('machine_hours_start','machine_hours_end')),
  old_value numeric not null,
  new_value numeric not null,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  corrected_by uuid not null,
  corrected_at timestamptz not null default now(),
  check (old_value <> new_value)
);
create index machine_hours_corrections_recent_idx on public.machine_hours_corrections (corrected_at desc, id desc);
create index machine_hours_corrections_trip_idx on public.machine_hours_corrections (trip_log_id);
create index trip_logs_machine_hours_chronology_idx on public.trip_logs (car_id, start_time desc, id desc)
  where machine_hours_start is not null;
alter table public.machine_hours_corrections enable row level security;
revoke all on public.machine_hours_corrections from public, anon, authenticated;
grant select on public.machine_hours_corrections to authenticated;
create policy admin_read_machine_hours_corrections on public.machine_hours_corrections for select to authenticated
  using ((select auth.uid()) is not null and (select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

-- Keep column writes and the append-only correction log together. Serialize
-- against takeout and return using the same car-first lock order.
create function private.admin_correct_trip_machine_hours_impl(
  p_trip_log_id bigint, p_field_name text, p_expected_value numeric, p_new_value numeric, p_reason text
) returns jsonb language plpgsql security definer set search_path='pg_catalog' as $$
declare
  v_admin uuid := (select auth.uid());
  v_trip public.trip_logs%rowtype;
  v_adjacent public.trip_logs%rowtype;
  v_car_id bigint;
  v_old numeric;
  v_other_field text;
  v_adjacent_value numeric;
  v_synced bigint;
  v_batch uuid := gen_random_uuid();
  v_reason text := btrim(p_reason);
begin
  if v_admin is null or coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role', '') <> 'admin' then
    raise exception 'อนุญาตเฉพาะผู้ดูแลระบบเท่านั้น' using errcode='42501';
  end if;
  if p_field_name is null or p_field_name not in ('machine_hours_start','machine_hours_end') then
    raise exception 'ช่องเลขมิเตอร์ชั่วโมงไม่ถูกต้อง' using errcode='22023';
  end if;
  if p_new_value is null or p_new_value not between 0 and 99999999.99 or p_new_value <> round(p_new_value, 2) then
    raise exception 'กรุณากรอกเลขมิเตอร์ที่ไม่ติดลบและมีทศนิยมไม่เกิน 2 ตำแหน่ง' using errcode='22023';
  end if;
  if v_reason is null or char_length(v_reason) not between 3 and 500 then
    raise exception 'กรุณาระบุเหตุผล 3–500 ตัวอักษร' using errcode='22023';
  end if;

  select car_id into v_car_id from public.trip_logs where id=p_trip_log_id;
  perform 1 from public.cars where id=v_car_id for update;
  select * into v_trip from public.trip_logs where id=p_trip_log_id and car_id=v_car_id for update;
  if not found or v_trip.machine_hours_start is null or v_trip.activity_type is distinct from 'usage' then
    raise exception 'ไม่พบเที่ยวรถที่บันทึกมิเตอร์ชั่วโมง' using errcode='P0002';
  end if;

  if p_field_name='machine_hours_end' then
    v_old := v_trip.machine_hours_end;
    v_other_field := 'machine_hours_start';
    if p_new_value < v_trip.machine_hours_start then
      raise exception 'เลขตอนคืนต้องไม่น้อยกว่าเลขตอนนำรถออก' using errcode='22023';
    end if;
    select * into v_adjacent from public.trip_logs
      where car_id=v_car_id and machine_hours_start is not null
        and (start_time,id) > (v_trip.start_time,v_trip.id)
      order by start_time,id limit 1 for update;
    v_adjacent_value := v_adjacent.machine_hours_start;
    if v_adjacent.id is not null and v_adjacent_value=v_old and p_new_value>v_adjacent.machine_hours_end then
      raise exception 'เลขใหม่สูงกว่าเลขคืนของรอบถัดไป กรุณาตรวจแก้รอบถัดไปก่อน' using errcode='22023';
    end if;
  else
    v_old := v_trip.machine_hours_start;
    v_other_field := 'machine_hours_end';
    if p_new_value > v_trip.machine_hours_end then
      raise exception 'เลขตอนนำรถออกต้องไม่มากกว่าเลขตอนคืน' using errcode='22023';
    end if;
    select * into v_adjacent from public.trip_logs
      where car_id=v_car_id and machine_hours_start is not null
        and (start_time,id) < (v_trip.start_time,v_trip.id)
      order by start_time desc,id desc limit 1 for update;
    v_adjacent_value := v_adjacent.machine_hours_end;
    if v_adjacent.id is not null and v_adjacent_value=v_old and p_new_value<v_adjacent.machine_hours_start then
      raise exception 'เลขใหม่ต่ำกว่าเลขออกของรอบก่อนหน้า กรุณาตรวจแก้รอบก่อนหน้าก่อน' using errcode='22023';
    end if;
  end if;

  if v_old is null then
    raise exception 'เที่ยวนี้ยังไม่มีเลขมิเตอร์ตอนคืนให้แก้ไข' using errcode='22023';
  end if;
  if v_old is distinct from p_expected_value then
    raise exception 'เลขมิเตอร์ถูกแก้ไขแล้ว กรุณาโหลดข้อมูลใหม่' using errcode='40001';
  end if;
  if v_old=p_new_value then
    raise exception 'เลขมิเตอร์ใหม่ยังเท่ากับค่าเดิม' using errcode='22023';
  end if;

  if p_field_name='machine_hours_end' then
    update public.trip_logs set machine_hours_end=p_new_value where id=v_trip.id;
    if v_adjacent_value=v_old then
      update public.trip_logs set machine_hours_start=p_new_value where id=v_adjacent.id;
      v_synced := v_adjacent.id;
    end if;
  else
    update public.trip_logs set machine_hours_start=p_new_value where id=v_trip.id;
    if v_adjacent_value=v_old then
      update public.trip_logs set machine_hours_end=p_new_value where id=v_adjacent.id;
      v_synced := v_adjacent.id;
    end if;
  end if;

  insert into public.machine_hours_corrections(batch_id,trip_log_id,field_name,old_value,new_value,reason,corrected_by)
    values(v_batch,v_trip.id,p_field_name,v_old,p_new_value,v_reason,v_admin);
  if v_synced is not null then
    insert into public.machine_hours_corrections(batch_id,trip_log_id,field_name,old_value,new_value,reason,corrected_by)
      values(v_batch,v_synced,v_other_field,v_adjacent_value,p_new_value,v_reason,v_admin);
  end if;
  return jsonb_build_object('trip_log_id',v_trip.id,'synced_trip_log_id',v_synced);
end;
$$;

create function public.admin_correct_trip_machine_hours(
  p_trip_log_id bigint, p_field_name text, p_expected_value numeric, p_new_value numeric, p_reason text
) returns jsonb language sql security invoker set search_path='pg_catalog' as $$
  select private.admin_correct_trip_machine_hours_impl(p_trip_log_id,p_field_name,p_expected_value,p_new_value,p_reason);
$$;

revoke all on function private.admin_correct_trip_machine_hours_impl(bigint,text,numeric,numeric,text) from public, anon, authenticated, service_role;
revoke all on function public.admin_correct_trip_machine_hours(bigint,text,numeric,numeric,text) from public, anon, authenticated, service_role;
grant execute on function private.admin_correct_trip_machine_hours_impl(bigint,text,numeric,numeric,text) to authenticated;
grant execute on function public.admin_correct_trip_machine_hours(bigint,text,numeric,numeric,text) to authenticated;
notify pgrst, 'reload schema';
