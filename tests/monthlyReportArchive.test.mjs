import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ARCHIVE_REPORT_RECIPIENT, archiveDocumentHeaderForCar, archiveMonthName, archiveFilePart, buildMonthlyReportJobs, selectMonthlyArchiveCars, readArchiveRows, loadMonthlyReportBundle, reportJobPayload, createMonthlyReportArchive } from '../lib/monthlyReportArchive.js'

test('archive matches Thai month-folder convention and rejects invalid months', () => {
  assert.equal(archiveMonthName('2026-07'), 'ก.ค. 69')
  assert.equal(archiveMonthName('2027-01'), 'ม.ค. 70')
  for (const month of ['2026-00', '2026-13', '../2026-07', 'no']) assert.throws(() => archiveMonthName(month))
  assert.equal(archiveFilePart('../a/b\\c:*?"<>|', 'car'), '_a_b_c_______')
  assert.equal(archiveFilePart('...', 'car'), 'car')
})

const cars = [{ id: 1, plate_number: 'กข 1234', fuel_type: 'ดีเซล', is_visible: true, departments: {name:'ผบส.'} }, { id: 2, plate_number: 'กข 5678', fuel_type: 'EV', departments: {name:'ผปบ.'} }]
test('jobs exclude hidden cars, preserve unsigned and both EV reports, and retain safe unique filenames', () => {
  const jobs = buildMonthlyReportJobs([...cars, { id: 3, is_visible: false }], '2026-07')
  assert.equal(jobs.length, 3)
  assert.deepEqual(jobs.filter(job => job.carId === 2).map(job => job.type), ['usage', 'charge'])
  assert.ok(jobs.some(job => job.filename === 'ก.ค. 69/กข 1234.pdf'))
  assert.throws(() => buildMonthlyReportJobs([...cars, cars[0]], '2026-07'))
  const duplicates = buildMonthlyReportJobs([{...cars[0]}, {...cars[0], id: 3}], '2026-07')
  assert.equal(new Set(duplicates.map(job => job.filename)).size, 2)
})

test('eligibility requires a visible car with a drive takeout in the Bangkok month, including open trips', () => {
  const vehicles = Array.from({ length: 11 }, (_, i) => ({ id: i + 1, is_visible: true, fuel_type: 'ดีเซล' }))
  vehicles[1].is_visible = false
  vehicles[4].fuel_type = 'EV'
  vehicles[5].fuel_type = 'EV'
  vehicles[6].is_visible = null
  const trips = [
    { car_id: 1, start_time: '2026-06-30T17:00:00Z', is_completed: false },
    { car_id: 2, start_time: '2026-07-15T00:00:00+07:00' },
    { car_id: 3, start_time: '2026-06-30T16:59:59Z', end_time: '2026-07-02T00:00:00+07:00' },
    { car_id: 4, start_time: '2026-07-31T17:00:00Z' },
    { car_id: 5, start_time: '2026-07-01T01:00:00+07:00', activity_type: null },
    { car_id: 6, start_time: '2026-07-01T01:00:00+07:00', activity_type: 'usage' },
    { car_id: 7, start_time: '2026-07-31T16:59:59Z', activity_type: null },
    { car_id: 8, start_time: '2026-07-15T00:00:00+07:00', station_type: 'OTHER' },
    { car_id: 9, start_time: 'invalid' },
    { car_id: 10, start_time: '2026-07-02T00:00:00+07:00', activity_type: 'charge' },
  ]
  assert.deepEqual(selectMonthlyArchiveCars(vehicles, trips, '2026-07').map(car => car.id), [1, 6, 7])
  assert.deepEqual(selectMonthlyArchiveCars(vehicles, [], '2026-07'), [])
  assert.throws(() => selectMonthlyArchiveCars([...vehicles, vehicles[0]], trips, '2026-07'), /รถซ้ำ/)
})

test('automatic headers use each vehicle department and the exact office recipient without guessing', () => {
  assert.equal(ARCHIVE_REPORT_RECIPIENT, 'ผจก.กฟส.ทมก.')
  assert.deepEqual(archiveDocumentHeaderForCar(cars[0]), {fromText:'ผบส.',toText:'ผจก.กฟส.ทมก.',dearText:'ผจก.กฟส.ทมก.'})
  assert.deepEqual(archiveDocumentHeaderForCar(cars[1]), {fromText:'ผปบ.',toText:'ผจก.กฟส.ทมก.',dearText:'ผจก.กฟส.ทมก.'})
  assert.equal(archiveDocumentHeaderForCar({departments:[{name:' ผกส. '}]}).fromText,'ผกส.')
  for (const car of [null,{}, {department_id:1}, {departments:null}, {departments:[]}, {departments:{name:'  '}}, {departments:{name:1}}]) {
    assert.deepEqual(archiveDocumentHeaderForCar(car), {fromText:'',toText:'ผจก.กฟส.ทมก.',dearText:'ผจก.กฟส.ทมก.'})
  }
})

function mockClient(tables, calls = []) {
  return { from(table) {
    let cursor = null
    const filters = []
    const builder = {
      select(columns) { calls.push({table,columns}); return this }, order() { return this }, limit() { return this }, abortSignal() { return this },
      gt(column, value) { cursor = value; return this },
      eq(column, value) { filters.push(row => row[column] === value); return this },
      gte(column, value) { filters.push(row => column.endsWith('_time') ? Date.parse(row[column]) >= Date.parse(value) : row[column] >= value); return this },
      lt(column, value) { filters.push(row => column.endsWith('_time') ? Date.parse(row[column]) < Date.parse(value) : row[column] < value); return this },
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
  const ledgerCalls = []
  const bundle = await loadMonthlyReportBundle(mockClient({cars:[...cars,{id:3,is_visible:false},{id:4},{id:5}],
    trip_logs:[{id:1,car_id:1,is_completed:true,start_time:'2026-06-30T17:00:00Z'},
      {id:2,car_id:1,is_completed:true,start_time:'2026-07-31T17:00:00Z'},
      {id:3,car_id:2,is_completed:true,activity_type:'usage',start_time:'2026-07-15T03:00:00Z'},
      {id:4,car_id:2,is_completed:true,activity_type:'charge',start_time:'2026-07-16T03:00:00Z'},
      {id:5,car_id:3,is_completed:true,start_time:'2026-07-01T03:00:00Z'},
      {id:6,car_id:5,is_completed:false,start_time:'2026-07-01T03:00:00Z'}],
    report_signatures:[{id:1,car_id:2,report_month:'2026-07',driver_sig:'charge-sig'}],
    ev_usage_report_signatures:[{id:1,car_id:2,report_month:'2026-07',controller_sig:'usage-sig'}],
  },calls), '2026-07', {loadLedger:async({carId})=>{ledgerCalls.push(carId);return {rows:[],linked_source_ids:[]}}})
  assert.deepEqual(bundle.cars.map(car=>car.id),[1,2,5])
  assert.deepEqual(ledgerCalls.sort(),[1,2,5])
  assert.equal(bundle.payloads.get(1).trips.length,1)
  assert.equal(bundle.payloads.get(5).trips.length,0)
  assert.deepEqual(reportJobPayload(bundle,{carId:1,month:'2026-07',type:'usage'}).signatures,{})
  assert.equal(reportJobPayload(bundle,{carId:2,month:'2026-07',type:'charge'}).signatures.driver_sig,'charge-sig')
  assert.equal(reportJobPayload(bundle,{carId:2,month:'2026-07',type:'usage'}).signatures.controller_sig,'usage-sig')
  const staleManualHeader = {fromText:'ข้อความเดิม',toText:'ผู้รับเดิม',dearText:'ผู้รับเดิม'}
  for (const job of buildMonthlyReportJobs(bundle.cars,'2026-07')) {
    const expected = archiveDocumentHeaderForCar(bundle.payloads.get(job.carId).car)
    assert.deepEqual(reportJobPayload(bundle,job).documentHeader,expected)
    assert.deepEqual(reportJobPayload(bundle,job,staleManualHeader).documentHeader,expected)
  }
  assert.equal(reportJobPayload(bundle,{carId:5,month:'2026-07',type:'usage'}).documentHeader.fromText,'')
  assert.equal(bundle.payloads.get(1).documentHeader,undefined)
  assert.throws(()=>reportJobPayload(bundle,{carId:1,month:'2026-08',type:'usage'}),/เดือนไม่ตรง|เดื.*ไม่ตรง/)
  assert.equal(calls.filter(call=>call.table==='trip_logs').length,1)
})

test('an empty month or charge-only month refuses ZIP before ledger/signature work', async () => {
  const calls = []
  let ledgerCalls = 0
  await assert.rejects(loadMonthlyReportBundle(mockClient({cars,trip_logs:[{id:1,car_id:2,activity_type:'charge',start_time:'2026-07-01T01:00:00+07:00'}]},calls),'2026-07',
    {loadLedger:async()=>{ledgerCalls++;return {rows:[]}}}),/ไม่มีรถที่เปิดแสดงและมีการนำออก/)
  assert.equal(ledgerCalls,0)
  assert.equal(calls.some(call=>call.table==='report_signatures'),false)
  await assert.rejects(createMonthlyReportArchive({cars:[]},'2026-07'),/ไม่มีรถที่เข้าเงื่อนไข/)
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
  assert.match(modal,/หัวเอกสารอัตโนมัติ/)
  assert.match(modal,/ARCHIVE_REPORT_RECIPIENT/)
  assert.doesNotMatch(modal,/localStorage|<input|changeHeader|headerSnapshot/)
  assert.match(source,/documentHeader: archiveDocumentHeaderForCar\(payload\.car\)/)
  assert.match(report,/if \(hasArchiveDocumentHeader\) return/)
  assert.match(report,/if \(batchExport\) return\s+setDocSaving/)
  assert.match(report,/data-archive-document-header="true"/)
  assert.match(report,/maxLastPageRows = isEVCar \? 12 : hasArchiveDocumentHeader \? 3 : 5/)
  assert.match(report,/maxRegularRows = isEVCar \? 12 : hasArchiveDocumentHeader \? 7 : 8/)
  assert.match(report,/targetRows = isLastPage \? maxLastPageRows : maxRegularRows/)
})
