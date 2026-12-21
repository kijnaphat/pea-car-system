-- Machine hours are opt-in per vehicle. Leave historic and already-open trips unchanged.
alter table public.cars
  add column track_machine_hours boolean not null default false,
  add column machine_hours_initial numeric,
  add constraint cars_machine_hours_initial_valid check (
    (not track_machine_hours or machine_hours_initial is not null)
    and (machine_hours_initial is null or
      (machine_hours_initial between 0 and 99999999.99
       and machine_hours_initial = round(machine_hours_initial, 2)))
  );

alter table public.trip_logs
  add column machine_hours_start numeric,
  add column machine_hours_end numeric,
  add constraint trip_logs_machine_hours_valid check (
    (machine_hours_start is null and machine_hours_end is null)
    or (machine_hours_start is not null and machine_hours_start between 0 and 99999999.99
      and machine_hours_start = round(machine_hours_start, 2)
      and activity_type is not distinct from 'usage' and parent_trip_log_id is null
      and ((is_completed is false and machine_hours_end is null)
        or (is_completed is true and machine_hours_end is not null
          and machine_hours_end between machine_hours_start and 99999999.99
          and machine_hours_end = round(machine_hours_end, 2))))
  );

create index trip_logs_latest_machine_hours_idx
  on public.trip_logs (car_id, end_time desc nulls last, id desc)
  where is_completed = true and machine_hours_end is not null;

-- The existing takeout RPC locks the car row before it inserts the usage trip.
-- Use the same lock and snapshot the server's meter, never a client-provided value.
create function private.snapshot_trip_machine_hours() returns trigger
language plpgsql security invoker set search_path = 'pg_catalog' as $$
declare
  v_enabled boolean;
  v_initial numeric;
begin
  if new.activity_type = 'usage' and new.is_completed is false and new.parent_trip_log_id is null then
    select track_machine_hours, machine_hours_initial into v_enabled, v_initial
    from public.cars where id = new.car_id for update;
    if v_enabled then
      select machine_hours_end into new.machine_hours_start
      from public.trip_logs
      where car_id = new.car_id and is_completed = true and machine_hours_end is not null
      order by end_time desc nulls last, id desc limit 1;
      new.machine_hours_start := coalesce(new.machine_hours_start, v_initial);
    else
      new.machine_hours_start := null;
    end if;
    new.machine_hours_end := null;
  end if;
  return new;
end;
$$;
revoke all on function private.snapshot_trip_machine_hours() from public, anon, authenticated, service_role;
create trigger snapshot_trip_machine_hours
  before insert on public.trip_logs for each row execute function private.snapshot_trip_machine_hours();

create function private.trip_machine_hours_error(p_start numeric, p_end numeric) returns text
language sql immutable security invoker set search_path = 'pg_catalog' as $$
  select case
    when p_start is null and p_end is not null then 'รอบนี้ไม่ได้เปิดบันทึกชั่วโมงเครื่องจักร'
    when p_start is not null and p_end is null then 'กรุณากรอกเลขมิเตอร์ชั่วโมงเครื่องจักรตอนคืนรถ'
    when p_end is not null and (p_end not between 0 and 99999999.99 or p_end <> round(p_end, 2))
      then 'เลขมิเตอร์ชั่วโมงเครื่องจักรต้องเป็นเลขไม่ติดลบและมีทศนิยมไม่เกิน 2 ตำแหน่ง'
    when p_end < p_start then 'เลขมิเตอร์ชั่วโมงตอนคืนต้องไม่น้อยกว่าตอนนำรถออก'
  end;
$$;
revoke all on function private.trip_machine_hours_error(numeric,numeric) from public, anon, authenticated, service_role;

-- Keep the existing validation and behavior on both return paths. Write the
-- meter on the same row update that completes the trip (and fires its audit).
create function private.return_car_activity_impl(p_car_id bigint,p_end_mileage integer,p_fuel_liters numeric,p_fuel_cost numeric,p_battery_after integer,p_trip_log_id bigint,p_machine_hours_end numeric)
returns json language plpgsql security definer set search_path = 'pg_catalog' as $$
declare
  v_car public.cars%rowtype;
  v_log public.trip_logs%rowtype;
  v_activity text;
  v_hours_error text;
begin
  if p_machine_hours_end is not null and p_trip_log_id is null then
    return json_build_object('error','ไม่พบรหัสรายการ กรุณาสแกนใหม่');
  end if;
  select * into v_car from public.cars where id=p_car_id for update;
  if not found or v_car.status <> 'busy' then
    return json_build_object('error','รถไม่ได้อยู่ในสถานะกำลังใช้งาน');
  end if;
  select * into v_log from public.trip_logs where car_id=p_car_id and is_completed=false order by start_time desc,id desc limit 1 for update;
  if not found then return json_build_object('error','ไม่พบรายการที่ค้างอยู่'); end if;
  if p_trip_log_id is not null and v_log.id <> p_trip_log_id then
    return json_build_object('error','รายการรถเปลี่ยนแล้ว กรุณาสแกน QR ใหม่');
  end if;
  if (select count(*) from public.trip_logs where car_id=p_car_id and is_completed=false) <> 1 then
    return json_build_object('error','พบรายการค้างซ้ำ กรุณาให้ผู้ดูแลตรวจสอบ');
  end if;
  v_activity := public.effective_trip_activity(v_log.activity_type,v_car.fuel_type);
  if coalesce(p_fuel_liters,0)<0 or coalesce(p_fuel_cost,0)<0 then
    return json_build_object('error','ข้อมูลน้ำมันไม่ถูกต้อง');
  end if;
  if upper(btrim(coalesce(v_car.fuel_type,'')))='EV' and (coalesce(p_fuel_liters,0)<>0 or coalesce(p_fuel_cost,0)<>0) then
    return json_build_object('error','รถ EV ไม่บันทึกการเติมน้ำมัน');
  end if;
  if v_activity='charge' then
    if p_battery_after is null or p_battery_after<0 or p_battery_after>100 or p_battery_after<=v_log.battery_before then
      return json_build_object('error','แบตหลังชาร์จต้องเพิ่มขึ้นและอยู่ในช่วง 0–100%');
    end if;
    if p_end_mileage is not null and p_end_mileage<>v_log.start_mileage then
      return json_build_object('error','เลขไมล์ระหว่างชาร์จต้องเท่าเดิม');
    end if;
  else
    if p_end_mileage is null or p_end_mileage<0 or p_end_mileage<v_log.start_mileage then
      return json_build_object('error','เลขไมล์คืนต้องไม่น้อยกว่าเลขไมล์ออก');
    end if;
    if p_battery_after is not null then
      return json_build_object('error','รายการใช้งานรถต้องไม่ปนข้อมูลการชาร์จ');
    end if;
  end if;
  v_hours_error := private.trip_machine_hours_error(v_log.machine_hours_start, p_machine_hours_end);
  if v_hours_error is not null then return json_build_object('error', v_hours_error); end if;
  update public.trip_logs set machine_hours_end=p_machine_hours_end, end_time=now(),end_mileage=case when v_activity='charge' then v_log.start_mileage else p_end_mileage end,
    fuel_liters=coalesce(p_fuel_liters,0),fuel_cost=coalesce(p_fuel_cost,0),battery_after=p_battery_after,is_completed=true where id=v_log.id;
  update public.cars set status='available' where id=p_car_id;
  return json_build_object('success',true,'trip_log_id',v_log.id,'activity_type',v_activity);
end;
$$;

CREATE FUNCTION private.return_car_and_report_maintenance_impl(p_car_id bigint, p_staff_code text, p_end_mileage integer, p_fuel_liters numeric, p_fuel_cost numeric, p_battery_after integer, p_issue_category_code text, p_description text, p_machine_hours_end numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  v_car_status text;
  v_fuel_type text;
  v_activity text;
  v_battery_before integer;
  v_staff_id bigint;
  v_log_id bigint;
  v_start_mileage integer;
  v_hours_start numeric;
  v_hours_error text;
  v_record_id uuid;
  v_reported_at timestamptz;
begin
  if p_car_id is null then
    return pg_catalog.jsonb_build_object('error', 'ไม่พบรถในระบบ');
  end if;

  if p_staff_code is null or pg_catalog.btrim(p_staff_code) = '' then
    return pg_catalog.jsonb_build_object('error', 'กรุณาระบุรหัสพนักงาน');
  end if;

  if p_description is null or pg_catalog.char_length(pg_catalog.btrim(p_description)) < 3 then
    return pg_catalog.jsonb_build_object('error', 'กรุณาระบุรายละเอียดอาการอย่างน้อย 3 ตัวอักษร');
  end if;

  if pg_catalog.char_length(pg_catalog.btrim(p_description)) > 1000 then
    return pg_catalog.jsonb_build_object('error', 'รายละเอียดอาการยาวเกิน 1,000 ตัวอักษร');
  end if;

  if coalesce(p_fuel_liters, 0) < 0 or coalesce(p_fuel_cost, 0) < 0 then
    return pg_catalog.jsonb_build_object('error', 'ข้อมูลน้ำมันไม่ถูกต้อง');
  end if;

  if p_battery_after is not null and (p_battery_after < 0 or p_battery_after > 100) then
    return pg_catalog.jsonb_build_object('error', 'เปอร์เซ็นต์แบตเตอรี่ต้องอยู่ระหว่าง 0 ถึง 100');
  end if;

  select s.id
  into v_staff_id
  from public.staff s
  where s.staff_code = pg_catalog.btrim(p_staff_code)
  limit 1;

  if v_staff_id is null then
    return pg_catalog.jsonb_build_object('error', 'ไม่พบรหัสพนักงานนี้');
  end if;

  if not exists (
    select 1
    from public.maintenance_issue_categories mic
    where mic.code = p_issue_category_code
      and mic.is_active = true
  ) then
    return pg_catalog.jsonb_build_object('error', 'กรุณาเลือกประเภทปัญหา');
  end if;

  select c.status, c.fuel_type
  into v_car_status, v_fuel_type
  from public.cars c
  where c.id = p_car_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('error', 'ไม่พบรถในระบบ');
  end if;

  if v_car_status <> 'busy' then
    return pg_catalog.jsonb_build_object('error', 'รถคันนี้ไม่ได้อยู่ในสถานะกำลังใช้งาน');
  end if;

  select tl.id, tl.start_mileage, public.effective_trip_activity(tl.activity_type,v_fuel_type), tl.battery_before, tl.machine_hours_start
  into v_log_id, v_start_mileage, v_activity, v_battery_before, v_hours_start
  from public.trip_logs tl
  where tl.car_id = p_car_id
    and tl.is_completed = false
  order by tl.start_time desc
  limit 1
  for update;

  if v_log_id is null then
    return pg_catalog.jsonb_build_object('error', 'ไม่พบรายการที่ค้างอยู่');
  end if;

  if pg_catalog.upper(btrim(coalesce(v_fuel_type,''))) = 'EV' and (coalesce(p_fuel_liters,0)<>0 or coalesce(p_fuel_cost,0)<>0) then
    return jsonb_build_object('error','รถ EV ไม่บันทึกการเติมน้ำมัน');
  end if;
  if (select count(*) from public.trip_logs where car_id=p_car_id and is_completed=false) <> 1 then return jsonb_build_object('error','พบรายการค้างซ้ำ กรุณาให้ผู้ดูแลตรวจสอบ'); end if;
  if v_activity = 'charge' then
    if p_end_mileage is not null and p_end_mileage <> v_start_mileage then return jsonb_build_object('error','เลขไมล์ระหว่างชาร์จต้องเท่าเดิม'); end if;
    if p_battery_after is null or p_battery_after <= v_battery_before then
      return pg_catalog.jsonb_build_object('error', 'กรุณากรอกเปอร์เซ็นต์แบตเตอรี่หลังชาร์จ');
    end if;
  else
    if p_battery_after is not null then return jsonb_build_object('error','รายการใช้งานรถต้องไม่ปนข้อมูลการชาร์จ'); end if;
    if p_end_mileage is null or p_end_mileage < 0 then
      return pg_catalog.jsonb_build_object('error', 'กรุณากรอกเลขไมล์ล่าสุด');
    end if;
    if p_end_mileage < v_start_mileage then
      return pg_catalog.jsonb_build_object('error', 'เลขไมล์จบต้องมากกว่าหรือเท่ากับเลขไมล์เริ่ม');
    end if;
  end if;

  v_hours_error := private.trip_machine_hours_error(v_hours_start, p_machine_hours_end);
  if v_hours_error is not null then return jsonb_build_object('error', v_hours_error); end if;

  update public.trip_logs
  set machine_hours_end = p_machine_hours_end,
      end_time = pg_catalog.now(),
      end_mileage = case when v_activity = 'charge' then v_start_mileage else p_end_mileage end,
      fuel_liters = coalesce(p_fuel_liters, 0),
      fuel_cost = coalesce(p_fuel_cost, 0),
      battery_after = p_battery_after,
      is_completed = true
  where id = v_log_id;

  insert into public.car_maintenance_records (
    car_id,
    issue_category_code,
    description,
    reported_by_staff_id
  ) values (
    p_car_id,
    p_issue_category_code,
    pg_catalog.btrim(p_description),
    v_staff_id
  )
  returning id, reported_at into v_record_id, v_reported_at;

  update public.cars
  set status = 'maintenance'
  where id = p_car_id;

  return pg_catalog.jsonb_build_object(
    'success', true,
    'maintenance_id', v_record_id,
    'trip_log_id', v_log_id,
    'reported_at', v_reported_at
  );
exception
  when unique_violation then
    return pg_catalog.jsonb_build_object('error', 'รถคันนี้มีรายการซ่อมที่ยังไม่ปิดอยู่แล้ว');
end;
$function$
;

-- Original API signatures remain usable for untracked and pre-migration trips.
create or replace function private.return_car_activity_impl(p_car_id bigint,p_end_mileage integer,p_fuel_liters numeric,p_fuel_cost numeric,p_battery_after integer,p_trip_log_id bigint)
returns json language sql security definer set search_path='pg_catalog'
as $$ select private.return_car_activity_impl(p_car_id,p_end_mileage,p_fuel_liters,p_fuel_cost,p_battery_after,p_trip_log_id,null::numeric); $$;

create or replace function private.return_car_and_report_maintenance_impl(p_car_id bigint,p_staff_code text,p_end_mileage integer,p_fuel_liters numeric,p_fuel_cost numeric,p_battery_after integer,p_issue_category_code text,p_description text)
returns jsonb language sql security definer set search_path='pg_catalog'
as $$ select private.return_car_and_report_maintenance_impl(p_car_id,p_staff_code,p_end_mileage,p_fuel_liters,p_fuel_cost,p_battery_after,p_issue_category_code,p_description,null::numeric); $$;

create function public.return_car_v2(p_car_id bigint,p_end_mileage integer,p_fuel_liters numeric,p_fuel_cost numeric,p_battery_after integer,p_trip_log_id bigint,p_machine_hours_end numeric)
returns json language sql security invoker set search_path='pg_catalog'
as $$
  select case when p_trip_log_id is null then json_build_object('error','ไม่พบรหัสรายการ กรุณาสแกนใหม่')
    else private.return_car_activity_impl(p_car_id,p_end_mileage,p_fuel_liters,p_fuel_cost,p_battery_after,p_trip_log_id,p_machine_hours_end) end;
$$;

create function private.return_car_and_report_maintenance_v2_impl(p_car_id bigint,p_staff_code text,p_end_mileage integer,p_fuel_liters numeric,p_fuel_cost numeric,p_battery_after integer,p_issue_category_code text,p_description text,p_trip_log_id bigint,p_machine_hours_end numeric)
returns jsonb language plpgsql security definer set search_path='pg_catalog' as $$
begin
  perform 1 from public.cars where id=p_car_id for update;
  if p_trip_log_id is null or not exists(select 1 from public.trip_logs where id=p_trip_log_id and car_id=p_car_id and is_completed=false) then
    return jsonb_build_object('error','รายการรถเปลี่ยนแล้ว กรุณาสแกน QR ใหม่');
  end if;
  return private.return_car_and_report_maintenance_impl(p_car_id,p_staff_code,p_end_mileage,p_fuel_liters,p_fuel_cost,p_battery_after,p_issue_category_code,p_description,p_machine_hours_end);
end;
$$;

create function public.return_car_and_report_maintenance_v2(p_car_id bigint,p_staff_code text,p_end_mileage integer,p_fuel_liters numeric,p_fuel_cost numeric,p_battery_after integer,p_issue_category_code text,p_description text,p_trip_log_id bigint,p_machine_hours_end numeric)
returns jsonb language sql security invoker set search_path='pg_catalog'
as $$ select private.return_car_and_report_maintenance_v2_impl(p_car_id,p_staff_code,p_end_mileage,p_fuel_liters,p_fuel_cost,p_battery_after,p_issue_category_code,p_description,p_trip_log_id,p_machine_hours_end); $$;

revoke all on function private.return_car_and_report_maintenance_impl(bigint,text,integer,numeric,numeric,integer,text,text,numeric) from public, anon, authenticated, service_role;
revoke all on function private.return_car_activity_impl(bigint,integer,numeric,numeric,integer,bigint,numeric) from public, anon, authenticated, service_role;
grant execute on function private.return_car_activity_impl(bigint,integer,numeric,numeric,integer,bigint,numeric) to anon, authenticated, service_role;
revoke all on function public.return_car_v2(bigint,integer,numeric,numeric,integer,bigint,numeric) from public, anon, authenticated, service_role;
grant execute on function public.return_car_v2(bigint,integer,numeric,numeric,integer,bigint,numeric) to anon, authenticated, service_role;
revoke all on function private.return_car_and_report_maintenance_v2_impl(bigint,text,integer,numeric,numeric,integer,text,text,bigint,numeric) from public, anon, authenticated, service_role;
grant execute on function private.return_car_and_report_maintenance_v2_impl(bigint,text,integer,numeric,numeric,integer,text,text,bigint,numeric) to anon, authenticated, service_role;
revoke all on function public.return_car_and_report_maintenance_v2(bigint,text,integer,numeric,numeric,integer,text,text,bigint,numeric) from public, anon, authenticated, service_role;
grant execute on function public.return_car_and_report_maintenance_v2(bigint,text,integer,numeric,numeric,integer,text,text,bigint,numeric) to anon, authenticated, service_role;
notify pgrst, 'reload schema';
