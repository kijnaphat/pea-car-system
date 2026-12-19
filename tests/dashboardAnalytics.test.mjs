import test from 'node:test'
import assert from 'node:assert/strict'
import { bangkokDay, bangkokHour, dashboardDateRange, dashboardDistance, fetchDashboardRows, isDashboardCompleted, isDashboardDrive } from '../lib/dashboardAnalytics.js'

test('Bangkok ranges include the selected last day and use an exclusive midnight', () => {
  assert.deepEqual(dashboardDateRange('month', { now: '2026-11-30T18:00:00Z' }), {
    firstDay:'2026-12-01', lastDay:'2026-12-31', isAllTime:false,
    start:'2026-11-30T17:00:00.000Z', endExclusive:'2026-12-31T17:00:00.000Z'
  })
  assert.equal(dashboardDateRange('week', { now:'2026-12-06T18:00:00Z' }).firstDay, '2026-12-07')
  assert.equal(dashboardDateRange('select_month', { month:'2024-02' }).lastDay, '2024-02-29')
  assert.equal(dashboardDateRange('custom', { from:'2026-02-30', to:'2026-03-05' }), null)
  assert.equal(dashboardDateRange('custom', { from:'2026-03-06', to:'2026-03-05' }), null)
  assert.equal(bangkokDay('2026-11-30T17:00:00Z'), '2026-12-01')
  assert.equal(bangkokHour('2026-11-30T17:00:00Z'), 0)
  assert.equal(bangkokHour(null), null)
})
test('statistics separate completed driving, EV charging and outstanding trips', () => {
  const ev = { fuel_type:'EV' }
  const end_time = '2026-12-08T01:00:00Z'
  const usage = { activity_type:'usage', start_mileage:200, end_mileage:240, is_completed:true, end_time }
  assert.ok(isDashboardDrive(usage, ev) && isDashboardCompleted(usage))
  assert.ok(!isDashboardDrive({ activity_type:'charge' }, ev))
  assert.ok(!isDashboardDrive({ activity_type:'charge', parent_trip_log_id:22 }, ev))
  assert.ok(!isDashboardDrive({ end_time }, ev))
  assert.ok(!isDashboardCompleted({ ...usage, is_completed:false }))
  assert.ok(!isDashboardCompleted({ ...usage, end_time:null }))
  assert.equal(dashboardDistance(usage), 40)
  assert.equal(dashboardDistance({ ...usage, start_mileage:null }), 0)
  assert.equal(dashboardDistance({ ...usage, end_mileage:199 }), 0)
  assert.equal(dashboardDistance({ ...usage, start_mileage:0 }), 240)
  assert.equal(dashboardDistance({ start_mileage:'1,000', end_mileage:'1,020' }), 20)
})
test('pagination still loads every row below the requested page limit and rejects partial results', async () => {
  const rows = Array.from({ length:5001 }, (_, i) => ({ id:i+1 }))
  let calls = 0
  const query = () => {
    let after = 0
    return {
      order(field, options) { assert.equal(field, 'id'); assert.ok(options.ascending); return this },
      limit() { return this },
      gt(field, cursor) { assert.equal(field, 'id'); after = cursor; return this },
      then(resolve) { calls++; resolve({ data:rows.slice(after, after + 333), error:null }) }
    }
  }
  assert.deepEqual(await fetchDashboardRows(query), rows)
  assert.ok(calls > 10)
  let i = 0
  await assert.rejects(fetchDashboardRows(() => ({
    order() { return this }, limit() { return this }, gt() { return this },
    then(resolve) { resolve(++i === 1 ? {data:[{id:1}]} : { error:new Error('timeout') }) }
  })), /timeout/)
})
