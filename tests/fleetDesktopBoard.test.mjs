import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FLEET_BOARD_LANES, groupFleetBoardCars } from '../lib/fleetBoard.js'
import { CAR_IMAGE_SNAPSHOT, CAR_IMAGE_SNAPSHOT_PROJECT } from '../lib/carImageSnapshot.js'
import { nextVehiclePhoto, recordPhotoFailure, vehiclePhotoKey, vehiclePhotoSources } from '../lib/fleetVehiclePhoto.js'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

function withProject(project, callback) {
  const previous = process.env.NEXT_PUBLIC_SUPABASE_URL
  process.env.NEXT_PUBLIC_SUPABASE_URL = project
  try { return callback() } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previous
  }
}

test('desktop board derives three status lanes without mutating or sorting the filtered snapshot', () => {
  const cars = Object.freeze([
    Object.freeze({ id: 9, status: 'busy', activeLog: { activity_type: 'charge' } }),
    Object.freeze({ id: 7, status: 'available' }),
    Object.freeze({ id: 5, status: 'maintenance' }),
    Object.freeze({ id: 2, status: 'busy', activeLog: { activity_type: 'usage' } }),
    Object.freeze({ id: 3, status: 'available' }),
  ])
  const lanes = groupFleetBoardCars(cars)
  assert.deepEqual(FLEET_BOARD_LANES.map(lane => lane.id), ['available', 'busy', 'maintenance'])
  assert.deepEqual(lanes.map(lane => lane.id), ['available', 'busy', 'maintenance'])
  assert.deepEqual(lanes.map(lane => lane.cars.map(car => car.id)), [[7, 3], [9, 2], [5]])
  assert.equal(lanes.flatMap(lane => lane.cars).length, cars.length)
  assert.strictEqual(lanes[1].cars[0], cars[0], 'charging is still a busy car, not a duplicate or rewritten record')
  assert.deepEqual(cars.map(car => car.id), [9, 7, 5, 2, 3])
  assert.ok(lanes.every(lane => !FLEET_BOARD_LANES.includes(lane)), 'derived lane state does not alter shared descriptors')
  assert.ok(groupFleetBoardCars(cars).every((lane, index) => lane.cars !== lanes[index].cars))
})

test('empty and filtered boards retain all three headers while unknown statuses are never called available', () => {
  assert.deepEqual(groupFleetBoardCars().map(lane => lane.cars.length), [0, 0, 0])
  const oneStatus = groupFleetBoardCars([{ id: 1, status: 'maintenance' }])
  assert.deepEqual(oneStatus.map(lane => lane.cars.length), [0, 0, 1])
  const unknown = { id: 3, status: 'retired' }
  const unspecified = { id: 4 }
  const lanes = groupFleetBoardCars([unknown, { id: 5, status: 'available' }, unspecified])
  assert.deepEqual(lanes.map(lane => lane.id), ['available', 'busy', 'maintenance', 'other'])
  assert.deepEqual(lanes[0].cars.map(car => car.id), [5])
  assert.deepEqual(lanes.at(-1).cars, [unknown, unspecified])
  assert.match(lanes.at(-1).label, /ตรวจสอบ/)
  assert.equal(groupFleetBoardCars([]).length, 3, 'an earlier unknown vehicle does not leak into another board')
})

test('desktop photos keep Thamaka uploads separate from source-office photo paths', () => {
  withProject(CAR_IMAGE_SNAPSHOT_PROJECT, () => {
    assert.deepEqual(CAR_IMAGE_SNAPSHOT, {})
    const imagePath = 'cars/11/main-1789094742831.webp'
    const car = { id: 11, status: 'available', image_path: imagePath, car_type: 'รถ EV' }
    const sources = vehiclePhotoSources(car)
    assert.deepEqual(sources[0], { src: '/mg.png', actual: false })
    assert.equal(nextVehiclePhoto(sources).src, '/mg.png')
    const failures = recordPhotoFailure([], sources[0].src)
    assert.equal(nextVehiclePhoto(sources, failures), null)
    assert.equal(nextVehiclePhoto(sources, recordPhotoFailure(failures, '/mg.png')), null)
    assert.notEqual(vehiclePhotoKey(car, sources), vehiclePhotoKey({ ...car, id: 12 }, sources))
    const replacement = { ...car, image_path: 'cars/11/main-9999999999999.webp' }
    const replacementSources = vehiclePhotoSources(replacement)
    assert.deepEqual(replacementSources, [{ src: '/mg.png', actual: false }])
    assert.equal(vehiclePhotoKey(car, sources), vehiclePhotoKey(replacement, replacementSources), 'a paused source path never introduces another office photo')
    for (const source of [...sources, ...replacementSources]) {
      assert.match(source.src, /^\/(?!\/)/)
      assert.doesNotMatch(source.src, /api\/car-image|storage\/v1|[?&](?:t|v|bust)=/)
    }
  })
})

test('desktop board remains read-only with native keyboard buttons and the existing detail callback', () => {
  const source = read('app/components/FleetDesktopBoard.js')
  assert.match(source, /groupFleetBoardCars\(cars\)/)
  assert.match(source, /<button type="button" className=\{`fleet-board-card/)
  assert.match(source, /aria-label=\{`ดูรายละเอียดรถ \$\{car\.plate_number\}`\} onClick=\{\(\) => onOpen\(car\)\}/)
  assert.match(source, /isChargeTrip\(log, car\)/)
  assert.match(source, /LiveTripDuration startValue=\{log\.start_time\}/)
  assert.match(source, /lane\.cars\.length/)
  assert.match(source, /ไม่มีรถในสถานะนี้/)
  assert.match(source, /vehiclePhotoSources\(car\)/)
  assert.match(source, /key=\{vehiclePhotoKey\(car, choices\)\}/)
  assert.match(source, /nextVehiclePhoto\(choices, failed\)/)
  assert.match(source, /recordPhotoFailure\(previous, source\.src\)/)
  assert.match(source, /width="640" height="360" loading="lazy" decoding="async"/)
  assert.match(source, /ภาพตัวอย่างตามประเภทรถ/)
  assert.doesNotMatch(source, /supabase|fetch\(|\.rpc\(|setInterval|setTimeout|router\.|window\.location|window\.open|href=|\/storage\/v1\//)
  assert.doesNotMatch(source, /take_car_out|return_car|battery_pct|speed_kmh/)
  assert.doesNotMatch(read('lib/fleetBoard.js'), /supabase|fetch\(|\.rpc\(|\.sort\(/)
})

test('viewport changes exclusively select one presentation and unsubscribe without fetching data', () => {
  const source = read('app/page.js')
  const start = source.indexOf("const DESKTOP_FLEET_QUERY = '(min-width: 768px)'")
  const end = source.indexOf('const normalizeCarSearch =', start)
  assert.ok(start >= 0 && end > start, 'the exact desktop media query is shared by the subscription and snapshot')
  const calls = []
  let matches = false
  const viewport = {
    get matches() { return matches },
    addEventListener: (...args) => calls.push(['add', ...args]),
    removeEventListener: (...args) => calls.push(['remove', ...args]),
  }
  const browser = { matchMedia: query => {
    assert.equal(query, '(min-width: 768px)')
    return viewport
  } }
  const helpers = new Function('window', `${source.slice(start, end)}\nreturn {subscribeFleetViewport, getFleetViewport, getServerFleetViewport};`)(browser)
  assert.equal(helpers.getServerFleetViewport(), false, 'SSR renders the existing safe mobile layout')
  assert.equal(helpers.getFleetViewport(), false)
  matches = true
  assert.equal(helpers.getFleetViewport(), true)
  const onChange = () => {}
  const unsubscribe = helpers.subscribeFleetViewport(onChange)
  unsubscribe()
  assert.deepEqual(calls, [['add', 'change', onChange], ['remove', 'change', onChange]])
  assert.doesNotMatch(source.slice(start, end), /supabase|fetch\(|\.rpc\(|setInterval|setTimeout/)
  assert.match(source, /useSyncExternalStore\(subscribeFleetViewport, getFleetViewport, getServerFleetViewport\)/)
  assert.match(source, /isDesktopLayout\s*\? <FleetDesktopBoard cars=\{displayedCars\}/)
  assert.match(source, /getTripDistance=\{getTripDistance\} LiveTripDuration=\{LiveTripDuration\} \/>\s*: <div className="kpn-car-grid">\{displayedCars\.map\(renderCarRow\)\}<\/div>/)
  assert.match(source, /onOpen=\{car => setCarDetailModal\(\{ car, logData: car\.status === 'busy' \? car\.activeLog : car\.lastLog \}\)\}/)
  assert.match(source, /carsDataRaw\.filter\(car => car\.is_visible !== false\)/)
  assert.match(source, /startVisiblePolling\(fetchCars, 30000\)/)
  assert.match(source, /supabase\.rpc\('get_public_fleet_snapshot'\)/)
})

test('desktop status board styles are screen-scoped, responsive, full-photo and keyboard accessible', () => {
  const css = read('app/components/fleet-desktop-board.css')
  assert.match(css, /\.fleet-desktop-board\s*\{\s*display:\s*none;\s*\}/)
  assert.match(css, /@media screen and \(min-width: 768px\)/)
  assert.match(css, /grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/)
  assert.match(css, /\.fleet-board-photo img\s*\{[^}]*width:\s*100%;[^}]*height:\s*100%;[^}]*object-fit:\s*cover/)
  assert.match(css, /\.fleet-board-card:focus-visible\s*\{[^}]*outline:/)
  assert.match(css, /prefers-reduced-motion:\s*reduce/)
  assert.doesNotMatch(css, /@font-face|@import|https?:|@media print|\.kpn-car-grid\b|\.kpn-car-row\b/)
  const workspace = read('app/home-desktop.css')
  assert.match(workspace, /@media screen and \(min-width: 768px\)/)
  assert.doesNotMatch(workspace, /@font-face|@import|https?:|@media print/)
})
