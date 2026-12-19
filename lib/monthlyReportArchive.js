import { ARCHIVE_MAX_BYTES, packArchiveFiles } from './archiveByteLimit.js'
import { isChargeTrip, isElectricCar, reportSignatureTable, reportTypeForCar } from './tripActivity.js'
import { isLedgerMonth } from './repairLedger.js'
import { attachLegacyRepairCosts, repairReportMonthBounds } from './repairLedgerReport.js'

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']

export const ARCHIVE_REPORT_RECIPIENT = 'ผจก.กฟส.ทมก.'

export function archiveDocumentHeaderForCar(car) {
  const department = Array.isArray(car?.departments) ? car.departments[0] : car?.departments
  return {
    fromText: typeof department?.name === 'string' ? department.name.trim() : '',
    toText: ARCHIVE_REPORT_RECIPIENT,
    dearText: ARCHIVE_REPORT_RECIPIENT,
  }
}

function validateArchiveCars(cars) {
  const ids = new Set()
  for (const car of cars) {
    const id = Number(car.id)
    if (!Number.isSafeInteger(id) || id <= 0 || ids.has(id)) throw new Error('รายการรถไม่ถูกต้องหรือมีรถซ้ำ กรุณาโหลดใหม่')
    ids.add(id)
  }
}

// Eligibility follows takeout time in Bangkok, not return time or signature state.
export function selectMonthlyArchiveCars(cars, trips, month) {
  validateArchiveCars(cars)
  const { start, end } = repairReportMonthBounds(month)
  const first = Date.parse(start)
  const last = Date.parse(end)
  const byId = new Map(cars.map(car => [Number(car.id), car]))
  const used = new Set()
  for (const trip of trips) {
    const car = byId.get(Number(trip.car_id))
    const timestamp = trip.start_time ? Date.parse(trip.start_time) : NaN
    if (car && car.is_visible !== false && timestamp >= first && timestamp < last && !isChargeTrip(trip, car)) used.add(Number(car.id))
  }
  return cars.filter(car => car.is_visible !== false && used.has(Number(car.id)))
}

export function archiveMonthName(month) {
  if (!isLedgerMonth(month)) throw new Error('กรุณาเลือกเดือนรายงานให้ถูกต้อง')
  const [year, number] = month.split('-').map(Number)
  return `${MONTHS[number - 1]} ${String(year + 543).slice(-2)}`
}

export function archiveFilePart(value, fallback) {
  return String(value || '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/^\.+|[. ]+$/g, '').trim().slice(0, 100) || fallback
}

export function buildMonthlyReportJobs(cars, month) {
  const folder = archiveMonthName(month)
  validateArchiveCars(cars)
  const filenames = new Set()
  return cars.filter(car => car.is_visible !== false).sort((a, b) => String(a.plate_number).localeCompare(String(b.plate_number), 'th')).flatMap(car => {
    const id = Number(car.id)
    return (isElectricCar(car) ? ['usage', 'charge'] : ['usage']).map(type => {
      const suffix = isElectricCar(car) ? type === 'usage' ? '_ยพ6' : '_ชาร์จEV' : ''
      let filename = `${folder}/${archiveFilePart(car.plate_number, `รถ_${id}`)}${suffix}.pdf`
      if (filenames.has(filename)) filename = filename.replace(/\.pdf$/, `_${id}.pdf`)
      filenames.add(filename)
      return { carId: id, plate: car.plate_number || `รถ ${id}`, month, type, filename }
    })
  })
}

// Keyset pages avoid Data API row limits and repeatedly scanning earlier pages.
export async function readArchiveRows(client, table, columns, configure = query => query, signal) {
  const rows = []
  let cursor = null
  while (true) {
    signal?.throwIfAborted()
    let query = configure(client.from(table).select(columns)).order('id', { ascending: true }).limit(200)
    if (cursor !== null) query = query.gt('id', cursor)
    if (signal) query = query.abortSignal(signal)
    const { data, error } = await query
    if (error) throw new Error(`โหลดข้อมูล ${table} ไม่สำเร็จ กรุณาลองใหม่`)
    if (!Array.isArray(data)) throw new Error(`ข้อมูล ${table} ไม่ครบ`)
    rows.push(...data)
    if (data.length < 200) return rows
    const next = data.at(-1)?.id
    if (next === undefined || next === cursor) throw new Error(`แบ่งหน้าข้อมูล ${table} ไม่สำเร็จ`)
    cursor = next
  }
}

export async function loadMonthlyReportBundle(client, month, { loadLedger, signal, onProgress = () => {} }) {
  archiveMonthName(month)
  const { start, end } = repairReportMonthBounds(month)
  const [allCars, monthTrips] = await Promise.all([
    readArchiveRows(client, 'cars', '*, departments(name)', undefined, signal),
    readArchiveRows(client, 'trip_logs', '*', query => query.gte('start_time', start).lt('start_time', end), signal),
  ])
  const cars = selectMonthlyArchiveCars(allCars, monthTrips, month)
  if (!cars.length) throw new Error('ไม่มีรถที่เปิดแสดงและมีการนำออกในเดือนที่เลือก จึงยังสร้าง ZIP ไม่ได้')
  const carIds = cars.map(car => Number(car.id))
  const eligibleIds = new Set(carIds)
  // Open trips qualify a vehicle, but report contents still use completed records.
  const trips = monthTrips.filter(trip => trip.is_completed === true && eligibleIds.has(Number(trip.car_id)))
  const signatures = []
  const evUsageSignatures = []
  for (let index = 0; index < carIds.length; index += 150) {
    const selectedIds = carIds.slice(index, index + 150)
    const [standard, evUsage] = await Promise.all([
      readArchiveRows(client, 'report_signatures', '*', query => query.eq('report_month', month).in('car_id', selectedIds), signal),
      readArchiveRows(client, 'ev_usage_report_signatures', '*', query => query.eq('report_month', month).in('car_id', selectedIds), signal),
    ])
    signatures.push(...standard)
    evUsageSignatures.push(...evUsage)
  }
  const repairs = []
  const tripIds = trips.map(trip => trip.id)
  for (let index = 0; index < tripIds.length; index += 150) {
    repairs.push(...await readArchiveRows(client, 'car_maintenance_records',
      'id, car_id, y6_trip_log_id, repair_amount, car_maintenance_repair_items(repair_item_code, custom_text, maintenance_repair_items(name))',
      query => query.eq('status', 'completed').eq('billing_status', 'billed').in('y6_trip_log_id', tripIds.slice(index, index + 150)), signal))
  }
  const payloads = new Map()
  let nextCar = 0
  let completed = 0
  // The ledger's existing read RPC is per vehicle. Bound its concurrency; no new grants or RPCs.
  await Promise.all(Array.from({ length: Math.min(3, cars.length) }, async () => {
    while (nextCar < cars.length) {
      signal?.throwIfAborted()
      const car = cars[nextCar++]
      const ledger = await loadLedger({ carId: car.id, month })
      signal?.throwIfAborted()
      if (!ledger || !Array.isArray(ledger.rows)) throw new Error(`โหลดสมุดซ่อมของ ${car.plate_number} ไม่ครบ`)
      const carTrips = trips.filter(trip => Number(trip.car_id) === Number(car.id))
        .sort((a, b) => new Date(a.start_time) - new Date(b.start_time) || Number(a.id) - Number(b.id))
      payloads.set(Number(car.id), { car, ledger, trips: attachLegacyRepairCosts(carTrips,
        repairs.filter(repair => Number(repair.car_id) === Number(car.id)), ledger.linked_source_ids || []) })
      onProgress({ phase: 'loading', completed: ++completed, total: cars.length, plate: car.plate_number })
    }
  }))
  return { month, cars, payloads, signatures, evUsageSignatures }
}

export function reportJobPayload(bundle, job) {
  if (bundle.month !== job.month) throw new Error('เดือนของข้อมูลไม่ตรงกับรายงาน')
  const payload = bundle.payloads.get(job.carId)
  if (!payload) throw new Error(`ไม่พบข้อมูลรถ ${job.plate}`)
  if (Number(payload.car.id) !== job.carId || reportTypeForCar(payload.car, job.type) !== job.type) throw new Error('ประเภทรายงานไม่ตรงกับรถ')
  const table = reportSignatureTable(payload.car, job.type)
  const signatures = (table === 'ev_usage_report_signatures' ? bundle.evUsageSignatures : bundle.signatures)
    .find(row => Number(row.car_id) === job.carId) || {}
  // Always supply all fields, including blank From, so saved per-car text cannot leak into a ZIP.
  return { ...payload, signatures, documentHeader: archiveDocumentHeaderForCar(payload.car) }
}

function waitForExportRoot(host, predicate, signal, timeout = 60000) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeout
    let timer
    const finish = (error, value) => { clearTimeout(timer); signal?.removeEventListener('abort', abort); if (error) reject(error); else resolve(value) }
    const abort = () => finish(new DOMException('ยกเลิกการสร้าง ZIP', 'AbortError'))
    const check = () => {
      if (signal?.aborted) return abort()
      try {
        const root = host.querySelector('[data-export-state]')
        if (root?.dataset.exportState === 'error') return finish(new Error(root.dataset.exportError || 'โหลดรายงานไม่ครบ'))
        if (root && predicate(root)) return finish(null, root)
      } catch (error) { return finish(error) }
      if (Date.now() >= deadline) return finish(new Error('โหลดหน้ารายงานนานเกินไป กรุณาลองใหม่'))
      timer = setTimeout(check, 100)
    }
    signal?.addEventListener('abort', abort, { once: true })
    check()
  })
}

const REPORT_QUALITY = {
  standard: { pixelRatio: 1.6, jpegQuality: .82 },
  compact: { pixelRatio: 1.4, jpegQuality: .7 },
}

export async function renderReportJob(job, payload, { toCanvas, jsPDF, mountReport, profile = REPORT_QUALITY.standard, signal, onPage = () => {} }) {
  signal?.throwIfAborted()
  const mounted = mountReport(job, payload)
  if (!mounted?.host) throw new Error('พื้นที่จัดเอกสารยังไม่พร้อม กรุณาลองใหม่')
  try {
    const root = await waitForExportRoot(mounted.host, node => node.dataset.exportState === 'ready'
      && node.dataset.exportCar === String(job.carId) && node.dataset.exportMonth === job.month && node.dataset.exportType === job.type, signal)
    if (root.dataset.exportCar !== String(job.carId) || root.dataset.exportMonth !== job.month || root.dataset.exportType !== job.type) throw new Error('ข้อมูลรายงานไม่ตรงกับรถหรือเดือนที่เลือก')
    await root.ownerDocument.fonts.ready
    const pages = [...root.querySelectorAll('.page-inner')]
    if (!pages.length) throw new Error('ไม่พบหน้ารายงานสำหรับสร้าง PDF')
    const makePdf = () => {
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
      pdf.setProperties({ title: `${job.plate} · ${archiveMonthName(job.month)}`, creator: 'THAMAKA SMART CAR' })
      return pdf
    }
    // Reserve ample room for PDF/ZIP structures and start another PDF only on a page boundary.
    const parts = []
    let pdf = makePdf(), estimate = 0
    for (let index = 0; index < pages.length; index++) {
      signal?.throwIfAborted()
      for (const image of pages[index].querySelectorAll('img')) {
        if (!image.src.startsWith('data:image/')) throw new Error('รูปในเอกสารต้องเป็นลายเซ็นที่ฝังอยู่ในรายงาน')
        await image.decode()
      }
      onPage(index + 1, pages.length)
      const canvas = await toCanvas(pages[index], { width: 1123, height: 794,
        pixelRatio: profile.pixelRatio, backgroundColor: '#ffffff', fontEmbedCSS: '', cacheBust: false })
      try {
        signal?.throwIfAborted()
        const jpeg = canvas.toDataURL('image/jpeg', profile.jpegQuality)
        const size = Math.ceil(jpeg.length * .75) + 2048
        if (estimate && estimate + size > 4_400_000) {
          parts.push(pdf.output('arraybuffer'))
          pdf = makePdf()
          estimate = 0
        }
        if (estimate) pdf.addPage('a4', 'landscape')
        pdf.addImage(jpeg, 'JPEG', 0, 0, 297, 210, `page-${index + 1}`)
        estimate += size
      } finally {
        canvas.width = 0
        canvas.height = 0
      }
    }
    parts.push(pdf.output('arraybuffer'))
    return parts.map((bytes, index) => ({
      filename: parts.length === 1 ? job.filename : job.filename.replace(/\.pdf$/, `_p${index + 1}-of-${parts.length}.pdf`), bytes,
    }))
  } finally { mounted.dispose() }
}

export async function createMonthlyReportArchive(bundle, month, { signal, mountReport, onProgress = () => {} } = {}) {
  const jobs = buildMonthlyReportJobs(bundle.cars, month)
  if (!jobs.length) throw new Error('ไม่มีรถที่เข้าเงื่อนไขสำหรับสร้าง ZIP')
  const [{ toCanvas }, { jsPDF }, { default: JSZip }] = await Promise.all([import('html-to-image'), import('jspdf'), import('jszip')])
  async function render(profileName) {
    const files = []
    for (let index = 0; index < jobs.length; index++) {
      signal?.throwIfAborted()
      const job = jobs[index]
      try {
        files.push(...await renderReportJob(job, reportJobPayload(bundle, job), { toCanvas, jsPDF, mountReport,
          profile: REPORT_QUALITY[profileName], signal, onPage: (page, pages) => onProgress({
            phase: 'rendering', profile: profileName, completed: index, total: jobs.length, plate: job.plate, page, pages,
          }) }))
      } catch (error) {
        if (error.name === 'AbortError') throw error
        throw new Error(`${job.plate}: ${error.message} — ยังไม่สร้าง ZIP เพื่อไม่ให้เอกสารตกหล่น`)
      }
    }
    return files
  }
  const zip = files => {
    signal?.throwIfAborted()
    onProgress({ phase: 'zipping', completed: jobs.length, total: jobs.length })
    return packArchiveFiles(files, { JSZip, basename: archiveMonthName(month), signal })
  }
  let files = await render('standard')
  let parts = files.reduce((sum, file) => sum + file.bytes.byteLength, 0) <= ARCHIVE_MAX_BYTES ? await zip(files) : null
  if (parts?.length !== 1) {
    files = await render('compact')
    parts = await zip(files)
  }
  return { parts, reports: jobs.length, cars: new Set(jobs.map(job => job.carId)).size }
}
