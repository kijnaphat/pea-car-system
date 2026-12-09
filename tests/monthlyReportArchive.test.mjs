import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { archiveMonthName, archiveFilePart, buildMonthlyReportJobs, readArchiveRows, loadMonthlyReportBundle, reportJobPayload } from '../lib/monthlyReportArchive.js'

test('archive matches Thai month-folder convention and rejects invalid months', () => {
  assert.equal(archiveMonthName('2026-07'), 'ก.ค. 69')
  assert.equal(archiveMonthName('2027-01'), 'ม.ค. 70')
  for (const month of ['2026-00', '2026-13', '../2026-07', 'no']) assert.throws(() => archiveMonthName(month))
  assert.equal(archiveFilePart('../a/b\\c:*?"<>|', 'car'), '_a_b_c_______')
  assert.equal(archiveFilePart('...', 'car'), 'car')
})

const cars = [{ id: 1, plate_number: 'กข 1234', fuel_type: 'ดีเซล', is_visible: false }, { id: 2, plate_number: 'กข 5678', fuel_type: 'EV' }]
test('all cars are included, even hidden and unsigned, with both EV reports and unique safe filenames', () => {
  const jobs = buildMonthlyReportJobs(cars, '2026-07')
  assert.equal(jobs.length, 3)
  assert.deepEqual(jobs.filter(job => job.carId === 2).map(job => job.type), ['usage', 'charge'])
  assert.ok(jobs.some(job => job.filename === 'ก.ค. 69/กข 1234.pdf'))
  assert.throws(() => buildMonthlyReportJobs([...cars, cars[0]], '2026-07'))
  const duplicates = buildMonthlyReportJobs([{...cars[0]}, {...cars[0], id: 3}], '2026-07')
  assert.equal(new Set(duplicates.map(job => job.filename)).size, 2)
})

function mockClient(tables, calls = []) {
  return { from(table) {
    let cursor = null
    const filters = []
    const builder = {
      select(columns) { calls.push({table,columns}); return this }, order() { return this }, limit() { return this }, abortSignal() { return this },
      gt(column, value) { cursor = value; return this },
      eq(column, value) { filters.push(row => row[column] === value); return this },
      gte(column, value) { filters.push(row => row[column] >= value); return this },
      lt(column, value) { filters.push(row => row[column] < value); return this },
      in(column, values) { filters.push(row => values.includes(row[column])); return this },
      then(resolve, reject) { return Promise.resolve({data:(tables[table] || []).filter(row => (cursor === null || row.id > cursor) && filters.every(fn => fn(row))).slice(0,200),error:null}).then(resolve,reject) },
    }
    return builder
  } }
}
test('keyset pagination fetches beyond the API row limit and honors cancellation', async () => {
  const rows = Array.from({length:405}, (_,index) => ({id:index+1}))
  assert.equal((await readArchiveRows(mockClient({cars:rows}), 'cars','id')).length,405)
  const controller = new AbortController(); controller.abort()
  await assert.rejects(readArchiveRows(mockClient({}), 'cars','id',undefined,controller.signal), {name:'AbortError'})
  await assert.rejects(readArchiveRows({from(){return {select(){return this},order(){return this},limit(){return Promise.resolve({error:{message:'denied'}})}}}},'cars','id'),/โหลดข้อมูล/)
})

test('bundle batches month-bounded reads and preserves unsigned and EV signature sources', async () => {
  const calls = []
  const bundle = await loadMonthlyReportBundle(mockClient({cars,
    trip_logs:[{id:1,car_id:1,is_completed:true,start_time:'2026-07-01T03:00:00Z'}, {id:2,car_id:1,is_completed:true,start_time:'2026-08-01T03:00:00Z'}],
    report_signatures:[{id:1,car_id:2,report_month:'2026-07',driver_sig:'charge-sig'}],
    ev_usage_report_signatures:[{id:1,car_id:2,report_month:'2026-07',controller_sig:'usage-sig'}],
  },calls), '2026-07', {loadLedger:async()=>({rows:[],linked_source_ids:[]})})
  assert.equal(bundle.payloads.get(1).trips.length,1)
  assert.deepEqual(reportJobPayload(bundle,{carId:1,month:'2026-07',type:'usage'}).signatures,{})
  assert.equal(reportJobPayload(bundle,{carId:2,month:'2026-07',type:'charge'}).signatures.driver_sig,'charge-sig')
  assert.equal(reportJobPayload(bundle,{carId:2,month:'2026-07',type:'usage'}).signatures.controller_sig,'usage-sig')
  assert.throws(()=>reportJobPayload(bundle,{carId:1,month:'2026-08',type:'usage'}),/เดือนไม่ตรง|เดื.*ไม่ตรง/)
  assert.equal(calls.filter(call=>call.table==='trip_logs').length,1)
})

test('export retains frame protections and renders in the existing React context instead of an iframe', () => {
  const source = readFileSync(new URL('../lib/monthlyReportArchive.js',import.meta.url),'utf8')
  const config = readFileSync(new URL('../next.config.ts',import.meta.url),'utf8')
  const modal = readFileSync(new URL('../app/components/MonthlyReportArchiveModal.js',import.meta.url),'utf8')
  assert.match(config,/frame-ancestors 'none'/)
  assert.doesNotMatch(source,/createElement\('iframe'\)|postMessage|window\.parent/)
  assert.match(modal,/createPortal\(<ExportReportPage/)
  assert.match(source,/node\.dataset\.exportMonth === job\.month/)
  assert.match(source,/node\.dataset\.exportType === job\.type/)
})

test('export reuses the report markup, skips iframe queries and never writes or uploads reports/signatures', () => {
  const source = readFileSync(new URL('../lib/monthlyReportArchive.js',import.meta.url),'utf8')
  const report = readFileSync(new URL('../app/report/components/ReportWorkspace.js',import.meta.url),'utf8')
  const modal = readFileSync(new URL('../app/components/MonthlyReportArchiveModal.js',import.meta.url),'utf8')
  assert.match(source,/querySelectorAll\('\.page-inner'\)/)
  assert.match(source,/mounted\.dispose\(\)/)
  assert.match(source,/await image\.decode\(\)/)
  assert.match(source,/fontEmbedCSS: ''/)
  assert.match(report,/if \(batchExport\) return/)
  assert.match(report,/if \(batchExport \|\| !car \|\| !carId\) return/)
  assert.doesNotMatch(source,/service_role|\.storage\.|\.insert\(|\.update\(|\.upload\(/)
  assert.match(modal,/รวมทั้งเซ็นแล้วและยังไม่เซ็น/)
  assert.match(modal,/URL\.revokeObjectURL/)
})
