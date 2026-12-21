// Run with a pinned PGLite installation (PGLITE_MODULE can point to dist/index.js).
// Never connects to either live fleet or dispatches notifications.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { reportMachineHours } from '../lib/machineHours.mjs'

const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite')
const db = new PGlite()
await db.waitReady
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private;
    create schema auth;
    grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
    $$;
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb);
    $$;
    grant usage on schema private to anon,authenticated,service_role;
    create table public.cars(id bigint primary key,status text,fuel_type text);
    create table public.trip_logs(
      id bigint generated always as identity primary key, car_id bigint references public.cars(id),
      activity_type text, parent_trip_log_id bigint, start_time timestamptz default now(),
      end_time timestamptz, is_completed boolean default false, start_mileage integer,
      end_mileage integer,battery_before integer,battery_after integer,fuel_liters numeric,fuel_cost numeric
    );
    create table public.staff(id bigint primary key,staff_code text);
    create table public.maintenance_issue_categories(code text primary key,is_active boolean);
    create table public.car_maintenance_records(id uuid default gen_random_uuid(),car_id bigint,
      issue_category_code text,description text,reported_by_staff_id bigint,reported_at timestamptz default now());
    insert into public.cars values(1,'available','ดีเซล'),(2,'busy','ดีเซล'),(3,'busy','EV');
    insert into public.trip_logs(car_id,activity_type,start_mileage,battery_before)
      values(2,'usage',40,null),(3,'charge',50,25);
    insert into public.staff values(1,'123456');
    insert into public.maintenance_issue_categories values('other',true);
    alter table public.cars enable row level security;
    alter table public.trip_logs enable row level security;
    grant select on public.cars,public.trip_logs to anon;
    grant select on public.cars,public.trip_logs to authenticated;
    create policy test_car_read on public.cars for select to anon,authenticated using(true);
    create policy test_trip_read on public.trip_logs for select to anon,authenticated using(true);
  `)
  const prior = await readFile(new URL('../supabase/migrations/20261006171909_ev_usage_and_charge_activities.sql', import.meta.url), 'utf8')
  await db.exec(prior.slice(prior.indexOf('create or replace function public.effective_trip_activity'), prior.indexOf('create or replace function public.effective_trip_activity') + prior.slice(prior.indexOf('create or replace function public.effective_trip_activity')).indexOf('$$;') + 3))
  await db.exec(prior.slice(prior.indexOf('create or replace function private.return_car_activity_impl'), prior.indexOf('CREATE OR REPLACE FUNCTION public.get_public_fleet_snapshot')))
  await db.exec(await readFile(new URL('../supabase/migrations/20261221145455_trip_machine_hours.sql', import.meta.url), 'utf8'))
  await assert.rejects(db.exec('update public.cars set track_machine_hours=true where id=1'), /cars_machine_hours_initial_valid/)
  await db.exec('update public.cars set track_machine_hours=true,machine_hours_initial=0 where id in (1,2,3)')
  const read = async (sql) => (await db.query(sql)).rows[0]
  const legacy = await read('select public.return_car_v2(2,45,0,0,null,1) as result')
  assert.equal(legacy.result.success, true, 'open before migration can still return')
  const ev = await read('select public.return_car_v2(3,null,0,0,80,2) as result')
  assert.equal(ev.result.success, true, 'charge return on enabled vehicle remains unchanged')

  const open = async () => (await read(`
    with busy as (update public.cars set status='busy' where id=1)
    insert into public.trip_logs(car_id,activity_type,start_mileage,machine_hours_start)
    values(1,'usage',100,999) returning id,machine_hours_start`))
  const first = await open()
  assert.equal(Number(first.machine_hours_start), 0, 'snapshot overrides client value')
  await db.exec('update public.cars set track_machine_hours=false where id=1')
  assert.ok((await read(`select public.return_car_v2(1,130,0,0,null,${first.id}) as result`)).result.error)
  await db.exec('set role anon')
  await assert.rejects(db.exec('update public.cars set track_machine_hours=false where id=1'), /permission denied/)
  for (const wrong of ['-1', '2.111', 'null', "'NaN'::numeric", '100000000']) {
    assert.ok((await read(`select public.return_car_v2(1,130,0,0,null,${first.id},${wrong}) as result`)).result.error)
  }
  assert.ok((await read(`select public.return_car_v2(1,130,0,0,null,${first.id}+100,2.75) as result`)).result.error)
  assert.equal((await read(`select public.return_car_v2(1,130,0,0,null,${first.id},2.75) as result`)).result.success,true)
  assert.equal(reportMachineHours(await read(`select * from public.trip_logs where id=${first.id}`)), '2.75')
  await db.exec('reset role; update public.cars set track_machine_hours=true,machine_hours_initial=99 where id=1')

  const next = await open()
  assert.equal(Number(next.machine_hours_start), 2.75)
  assert.ok((await read(`select public.return_car_v2(1,150,0,0,null,${next.id},2.74) as result`)).result.error)
  await db.exec('set role anon')
  const repair = (code,meter) => read(`select public.return_car_and_report_maintenance_v2(1,'${code}',150,0,0,null,'other','Test repair',${next.id},${meter}) as result`)
  assert.ok((await repair('000000',4)).result.error)
  assert.ok((await repair('123456','null')).result.error)
  assert.equal((await repair('123456','2.75')).result.success,true)
  assert.equal(reportMachineHours(await read(`select * from public.trip_logs where id=${next.id}`)), '0')
  assert.equal((await read('select status from public.cars where id=1')).status,'maintenance')
  await db.exec('reset role; update public.cars set track_machine_hours=false where id=1')
  const disabled = await open()
  assert.equal(disabled.machine_hours_start,null)
  assert.equal((await read(`select public.return_car_v2(1,150,0,0,null,${disabled.id}) as result`)).result.success,true)
  await db.exec(await readFile(new URL('../supabase/migrations/20261221151732_admin_machine_hours_corrections.sql', import.meta.url), 'utf8'))
  const correct = (id, field, current, value) => read(`select public.admin_correct_trip_machine_hours(${id},'${field}',${current},${value},'correct against meter photo') as result`)
  await db.exec('set role anon')
  await assert.rejects(correct(first.id,'machine_hours_end',2.75,2), /permission denied/)
  await db.exec(`reset role; set role authenticated;
    set "request.jwt.claim.sub"='10000000-0000-4000-8000-000000000001';
    set "request.jwt.claims"='{"user_metadata":{"role":"admin"}}';`)
  await assert.rejects(correct(first.id,'machine_hours_end',2.75,2), /เฉพาะผู้ดูแล/)
  assert.equal((await read('select count(*) as n from public.machine_hours_corrections')).n,0)
  await db.exec(`set "request.jwt.claims"='{"app_metadata":{"role":"admin"}}';`)
  await assert.rejects(correct(first.id,'machine_hours_end',2.75,3), /สูงกว่าเลขคืนของรอบถัดไป/)
  await assert.rejects(correct(first.id,'machine_hours_end',2,1), /โหลดข้อมูลใหม่/)
  const correctedFirst = await correct(first.id,'machine_hours_end',2.75,2.25)
  assert.equal(correctedFirst.result.synced_trip_log_id,next.id)
  assert.equal(reportMachineHours(await read(`select * from public.trip_logs where id=${first.id}`)), '2.25')
  assert.equal(reportMachineHours(await read(`select * from public.trip_logs where id=${next.id}`)), '0.5')
  await correct(next.id,'machine_hours_end',2.75,3.5)
  assert.equal(reportMachineHours(await read(`select * from public.trip_logs where id=${next.id}`)), '1.25')
  assert.equal((await read('select count(*) as n from public.machine_hours_corrections')).n,3)
  await db.exec('reset role; update public.cars set track_machine_hours=true where id=1')
  const laterTrip = await open()
  assert.equal(Number(laterTrip.machine_hours_start),3.5)
  await db.exec('set role authenticated')
  const correctedStart = await correct(laterTrip.id,'machine_hours_start',3.5,3.25)
  assert.equal(correctedStart.result.synced_trip_log_id,next.id)
  assert.equal(reportMachineHours(await read(`select * from public.trip_logs where id=${next.id}`)), '1')
  assert.equal((await read('select count(*) as n from public.machine_hours_corrections')).n,5)
  await db.exec(`set "request.jwt.claims"='{}';`)
  assert.equal((await read('select count(*) as n from public.machine_hours_corrections')).n,0)
  console.log('Machine-hours SQL + report: passed (isolated PostgreSQL)')
} finally {
  await db.close()
}
