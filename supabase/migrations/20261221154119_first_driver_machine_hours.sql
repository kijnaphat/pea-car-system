-- Enable tracking before the first meter reading exists.
alter table public.cars
  drop constraint cars_machine_hours_initial_valid,
  add constraint cars_machine_hours_initial_valid check (
    machine_hours_initial is null or
    (machine_hours_initial between 0 and 99999999.99 and machine_hours_initial=round(machine_hours_initial,2))
  );

create or replace function private.snapshot_trip_machine_hours() returns trigger
language plpgsql security invoker set search_path='pg_catalog' as $$
declare
  v_enabled boolean;
  v_legacy_initial numeric;
  v_latest numeric;
begin
  if new.activity_type is distinct from 'usage' or new.is_completed is not false or new.parent_trip_log_id is not null then
    return new;
  end if;

  -- Same car-row lock as the checkout/return RPCs. A stale client cannot
  -- override a completed meter reading even if it submits a first reading.
  select track_machine_hours,machine_hours_initial into v_enabled,v_legacy_initial
    from public.cars where id=new.car_id for update;
  new.machine_hours_end := null;
  if not coalesce(v_enabled,false) then
    new.machine_hours_start := null;
    return new;
  end if;

  select machine_hours_end into v_latest from public.trip_logs
    where car_id=new.car_id and is_completed=true and machine_hours_end is not null
    order by end_time desc nulls last,id desc limit 1;
  -- Keep old clients working for vehicles that already had an admin
  -- baseline. The new UI always asks the driver to read the physical meter
  -- when there is no completed reading.
  new.machine_hours_start := coalesce(v_latest,new.machine_hours_start,v_legacy_initial);
  if new.machine_hours_start is null then
    raise exception 'กรุณาสแกนใหม่และกรอกเลขมิเตอร์ชั่วโมงก่อนนำรถออกครั้งแรก' using errcode='22023';
  end if;
  if new.machine_hours_start not between 0 and 99999999.99
      or new.machine_hours_start <> round(new.machine_hours_start,2) then
    raise exception 'เลขมิเตอร์ชั่วโมงต้องไม่ติดลบและมีทศนิยมไม่เกิน 2 ตำแหน่ง' using errcode='22023';
  end if;
  return new;
end;
$$;

create function private.take_car_out_v4_impl(p_car_id bigint, p_staff_code text, p_start_mileage integer, p_location text, p_battery_before integer, p_station_type text, p_station_name text, p_task_id integer, p_operation_area_ids integer[], p_activity_type text, p_machine_hours_start numeric)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  v_activity text;
  v_status text;
  v_fuel_type text;
  v_active_count integer;
  v_driver_staff_id bigint;
  v_driver_name text;
  v_driver_position text;
  v_driver_department_id integer;
  v_trip_log_id bigint;
begin
  if p_car_id is null or p_staff_code is null or pg_catalog.btrim(p_staff_code) = '' then
    return pg_catalog.json_build_object('error', 'ข้อมูลรถหรือรหัสพนักงานไม่ครบถ้วน');
  end if;

  if p_start_mileage is not null and p_start_mileage < 0 then
    return pg_catalog.json_build_object('error', 'เลขไมล์เริ่มต้นไม่ถูกต้อง');
  end if;

  select s.id, s.full_name, s.position, s.department_id
  into v_driver_staff_id, v_driver_name, v_driver_position, v_driver_department_id
  from public.staff s
  where s.staff_code = pg_catalog.btrim(p_staff_code)
  limit 1
  for update;

  if v_driver_staff_id is null then
    return pg_catalog.json_build_object('error', 'ไม่พบข้อมูลพนักงานในระบบ');
  end if;

  if p_task_id is not null and not exists (
    select 1
    from public.tasks t
    where t.id = p_task_id
      and t.department_id = v_driver_department_id
  ) then
    return pg_catalog.json_build_object('error', 'ประเภทงานไม่ตรงกับแผนกพนักงาน');
  end if;

  if exists (
    select 1
    from pg_catalog.unnest(coalesce(p_operation_area_ids, array[]::integer[])) area_id
    where area_id is not null
      and not exists (
        select 1 from public.operation_areas oa where oa.id = area_id
      )
  ) then
    return pg_catalog.json_build_object('error', 'ไม่พบพื้นที่ปฏิบัติงานในระบบ');
  end if;

  select c.status, c.fuel_type
  into v_status, v_fuel_type
  from public.cars c
  where c.id = p_car_id
  for update;

  if not found then
    return pg_catalog.json_build_object('error', 'ไม่พบรถในระบบ');
  end if;

  if v_status = 'busy' then
    return pg_catalog.json_build_object('error', 'รถกำลังถูกใช้งานอยู่');
  end if;

  if v_status = 'maintenance' then
    return pg_catalog.json_build_object('error', 'รถกำลังซ่อมและยังไม่พร้อมใช้งาน');
  end if;

  if v_status <> 'available' then
    return pg_catalog.json_build_object('error', 'สถานะรถไม่พร้อมใช้งาน');
  end if;

  v_activity := public.effective_trip_activity(p_activity_type, v_fuel_type);
  if v_activity not in ('usage','charge') then
    return pg_catalog.json_build_object('error','ประเภทกิจกรรมไม่ถูกต้อง');
  end if;
  if p_start_mileage is null or p_start_mileage < 0 or nullif(pg_catalog.btrim(p_location),'') is null then
    return pg_catalog.json_build_object('error','กรุณากรอกเลขไมล์และสถานที่ให้ครบถ้วน');
  end if;
  if v_activity = 'charge' then
    if upper(btrim(coalesce(v_fuel_type,''))) <> 'EV' then
      return pg_catalog.json_build_object('error','บันทึกชาร์จได้เฉพาะรถ EV');
    end if;
    if p_battery_before is null or p_battery_before < 0 or p_battery_before > 100
       or p_station_type not in ('PEA','OTHER') or p_station_type is null
       or nullif(pg_catalog.btrim(p_station_name),'') is null then
      return pg_catalog.json_build_object('error','กรุณากรอกแบตเตอรี่ 0–100% และสถานีชาร์จให้ครบถ้วน');
    end if;
  elsif p_battery_before is not null or nullif(p_station_type,'') is not null or nullif(p_station_name,'') is not null then
    return pg_catalog.json_build_object('error','รายการใช้งานรถต้องไม่ปนข้อมูลการชาร์จ');
  end if;
  if exists (select 1 from public.trip_logs where car_id = p_car_id and is_completed = false) then
    return pg_catalog.json_build_object('error','รถยังมีรายการที่ไม่ได้ปิด');
  end if;

  select pg_catalog.count(*)
  into v_active_count
  from public.trip_logs
  where driver_staff_id = v_driver_staff_id
    and is_completed = false;

  if v_active_count > 0 then
    return pg_catalog.json_build_object('error', 'พนักงานยังไม่คืนรถคันเดิม');
  end if;

  insert into public.trip_logs (
    activity_type,
    car_id,
    driver_staff_id,
    task_id,
    driver_name,
    driver_position,
    start_mileage,
    start_time,
    location,
    battery_before,
    station_type,
    station_name,
    is_completed,
    machine_hours_start
  ) values (
    v_activity,
    p_car_id,
    v_driver_staff_id,
    p_task_id,
    v_driver_name,
    v_driver_position,
    p_start_mileage,
    pg_catalog.now(),
    p_location,
    p_battery_before,
    p_station_type,
    p_station_name,
    false,
    case when v_activity='usage' then p_machine_hours_start end
  )
  returning id into v_trip_log_id;

  insert into public.trip_log_operation_areas (trip_log_id, operation_area_id)
  select v_trip_log_id, area_id
  from (
    select distinct area_id
    from pg_catalog.unnest(
      coalesce(p_operation_area_ids, array[]::integer[])
    ) area_id
    where area_id is not null
  ) normalized_areas;

  update public.cars
  set status = 'busy'
  where id = p_car_id;

  return pg_catalog.json_build_object(
    'success', true,
    'trip_log_id', v_trip_log_id
  );
end;
$function$
;

create function private.take_car_out_after_maintenance_v2_impl(p_token uuid, p_car_id bigint, p_start_mileage integer, p_location text, p_battery_before integer, p_station_type text, p_station_name text, p_task_id integer, p_operation_area_ids integer[], p_activity_type text, p_machine_hours_start numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  v_handoff record;
  v_staff_code text;
  v_result jsonb;
  v_trip_log_id bigint;
begin
  if p_token is null or p_car_id is null then
    return pg_catalog.jsonb_build_object('error', 'ไม่พบสิทธิ์ดำเนินการต่อจากงานซ่อม');
  end if;

  select h.token, h.maintenance_record_id, h.staff_id
  into v_handoff
  from private.maintenance_takeout_handoffs h
  join public.car_maintenance_records cmr on cmr.id = h.maintenance_record_id
  where h.token = p_token
    and h.car_id = p_car_id
    and h.used_at is null
    and h.expires_at > pg_catalog.now()
    and cmr.status = 'completed'
  for update of h;

  if not found then
    return pg_catalog.jsonb_build_object('error', 'สิทธิ์ดำเนินการต่อหมดอายุหรือถูกใช้งานแล้ว กรุณากรอกรหัสพนักงานตามปกติ');
  end if;

  select s.staff_code
  into v_staff_code
  from public.staff s
  where s.id = v_handoff.staff_id;

  if v_staff_code is null then
    return pg_catalog.jsonb_build_object('error', 'ไม่พบข้อมูลพนักงานผู้เปิดใช้งานรถ');
  end if;

  v_result := private.take_car_out_v4_impl(
    p_car_id,
    v_staff_code,
    p_start_mileage,
    p_location,
    p_battery_before,
    p_station_type,
    p_station_name,
    p_task_id,
    p_operation_area_ids,
    p_activity_type,
    p_machine_hours_start
  )::jsonb;

  if v_result ? 'error' then
    return v_result;
  end if;

  v_trip_log_id := (v_result ->> 'trip_log_id')::bigint;

  update public.car_maintenance_records
  set y6_trip_log_id = v_trip_log_id
  where id = v_handoff.maintenance_record_id;

  update private.maintenance_takeout_handoffs
  set used_at = pg_catalog.now()
  where token = p_token;

  return v_result || pg_catalog.jsonb_build_object(
    'maintenance_id', v_handoff.maintenance_record_id,
    'y6_trip_log_id', v_trip_log_id,
    'maintenance_handoff_used', true
  );
end;
$function$
;

-- Preserve the original public signatures so ordinary checkouts can continue
-- throughout deployment, and route both clients through the same validation.
create or replace function private.take_car_out_v4_impl(p_car_id bigint, p_staff_code text, p_start_mileage integer, p_location text, p_battery_before integer, p_station_type text, p_station_name text, p_task_id integer, p_operation_area_ids integer[], p_activity_type text)
returns json language sql security definer set search_path='pg_catalog'
as $$ select private.take_car_out_v4_impl(p_car_id,p_staff_code,p_start_mileage,p_location,p_battery_before,p_station_type,p_station_name,p_task_id,p_operation_area_ids,p_activity_type,null::numeric); $$;

create function public.take_car_out_v4(p_car_id bigint, p_staff_code text, p_start_mileage integer, p_location text, p_battery_before integer, p_station_type text, p_station_name text, p_task_id integer, p_operation_area_ids integer[], p_activity_type text, p_machine_hours_start numeric)
returns json language sql security invoker set search_path='pg_catalog'
as $$ select private.take_car_out_v4_impl(p_car_id,p_staff_code,p_start_mileage,p_location,p_battery_before,p_station_type,p_station_name,p_task_id,p_operation_area_ids,p_activity_type,p_machine_hours_start); $$;

revoke all on function private.take_car_out_v4_impl(bigint,text,integer,text,integer,text,text,integer,integer[],text,numeric) from public,anon,authenticated,service_role;
grant execute on function private.take_car_out_v4_impl(bigint,text,integer,text,integer,text,text,integer,integer[],text,numeric) to anon,authenticated,service_role;
revoke all on function public.take_car_out_v4(bigint,text,integer,text,integer,text,text,integer,integer[],text,numeric) from public,anon,authenticated,service_role;
grant execute on function public.take_car_out_v4(bigint,text,integer,text,integer,text,text,integer,integer[],text,numeric) to anon,authenticated,service_role;

-- Preserve the original public signatures so ordinary checkouts can continue
-- throughout deployment, and route both clients through the same validation.
create or replace function private.take_car_out_after_maintenance_v2_impl(p_token uuid, p_car_id bigint, p_start_mileage integer, p_location text, p_battery_before integer, p_station_type text, p_station_name text, p_task_id integer, p_operation_area_ids integer[], p_activity_type text)
returns jsonb language sql security definer set search_path='pg_catalog'
as $$ select private.take_car_out_after_maintenance_v2_impl(p_token,p_car_id,p_start_mileage,p_location,p_battery_before,p_station_type,p_station_name,p_task_id,p_operation_area_ids,p_activity_type,null::numeric); $$;

create function public.take_car_out_after_maintenance_v2(p_token uuid, p_car_id bigint, p_start_mileage integer, p_location text, p_battery_before integer, p_station_type text, p_station_name text, p_task_id integer, p_operation_area_ids integer[], p_activity_type text, p_machine_hours_start numeric)
returns jsonb language sql security invoker set search_path='pg_catalog'
as $$ select private.take_car_out_after_maintenance_v2_impl(p_token,p_car_id,p_start_mileage,p_location,p_battery_before,p_station_type,p_station_name,p_task_id,p_operation_area_ids,p_activity_type,p_machine_hours_start); $$;

revoke all on function private.take_car_out_after_maintenance_v2_impl(uuid,bigint,integer,text,integer,text,text,integer,integer[],text,numeric) from public,anon,authenticated,service_role;
grant execute on function private.take_car_out_after_maintenance_v2_impl(uuid,bigint,integer,text,integer,text,text,integer,integer[],text,numeric) to anon,authenticated,service_role;
revoke all on function public.take_car_out_after_maintenance_v2(uuid,bigint,integer,text,integer,text,text,integer,integer[],text,numeric) from public,anon,authenticated,service_role;
grant execute on function public.take_car_out_after_maintenance_v2(uuid,bigint,integer,text,integer,text,text,integer,integer[],text,numeric) to anon,authenticated,service_role;

notify pgrst, 'reload schema';
