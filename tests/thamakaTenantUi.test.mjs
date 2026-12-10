import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { getLegacyCarImage, isCarImageStoragePaused } from '../lib/carImages.js'
import { CAR_IMAGE_SNAPSHOT } from '../lib/carImageSnapshot.js'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('official Thamaka register labels resolve only to local type examples', () => {
  for (const [car_type, expected] of [
    ['จักรยานยนต์', '/scooter.png'],
    ['กระบะบรรทุก 1 ตัน 4 ประตู มีหลังคาครอบ', '/truck.png'],
    ['บรรทุกเฉพาะกิจ (แก้ไฟ) 1 ตัน', '/1ton.png'],
    ['บรรทุกเฉพาะกิจ กระเช้าแก้ไฟ', '/aerial_lift.png'],
    ['บรรทุกเครนพับ', '/crane.png'],
    ['ขุดเจาะ', '/3ton.png'],
    ['เก๋งสองตอน', '/car-placeholder.svg'],
  ]) assert.equal(getLegacyCarImage({ car_type, fuel_type: null }), expected)
  assert.equal(getLegacyCarImage({ car_type: 'เก๋งสองตอน', fuel_type: 'EV' }), '/mg.png')
})

test('Thamaka branding is complete without publishing another office photo snapshot', () => {
  for (const path of ['app/page.js', 'app/layout.tsx', 'app/manifest.ts', 'app/dashboard/page.js',
    'app/components/FleetFeatureCarousel.js', 'app/report/components/ReportWorkspace.js', 'lib/monthlyReportArchive.js', 'app/dashboard/components/FleetDigitalTwin.js']) {
    const source = read(path)
    assert.doesNotMatch(source, /KPN SMART CAR|KPN Smart Car|กำแพงแสน|KAMPHAENG SAEN/, path)
    if (path === 'app/layout.tsx' || path === 'app/manifest.ts') {
      assert.match(source, /(?:title|name): "FIZZ"/, path)
    } else {
      assert.match(source, /THAMAKA SMART CAR|ท่ามะกา/, path)
    }
  }
  assert.deepEqual(CAR_IMAGE_SNAPSHOT, {})
  assert.equal(isCarImageStoragePaused('https://dqwemzjmzowyxyhbljoe.supabase.co'), false)
  const directory = new URL('../public/fleet-images', import.meta.url)
  assert.ok(!existsSync(directory) || readdirSync(directory).length === 0)
})

test('Thamaka private roster access is fenced without removing QR lookup or public vehicle snapshots', () => {
  const migration = read('supabase/migrations/20261209091939_thamaka_staff_privacy_and_import_audit.sql')
  assert.match(migration, /thamaka_structure_only_bootstrap/)
  assert.match(migration, /revoke all on table public\.staff from public, anon/)
  assert.match(migration, /alter policy public_read_staff on public\.staff to authenticated/)
  assert.match(migration, /app_metadata' ->> 'role', ''\) = 'admin'/)
  assert.match(migration, /revoke all on function public\.get_staff_phone_by_name\(text\) from public, anon, authenticated/)
  assert.match(migration, /grant execute on function public\.get_staff_phone_by_name\(text\) to authenticated/)
  assert.match(migration, /alter table private\.thamaka_import_sources enable row level security/)
  assert.doesNotMatch(migration, /drop function|revoke.*get_staff_by_code|grant.*to anon|user_metadata/)
  const discord = read('supabase/migrations/20261022040850_repair_ledger_discord_notifications.sql')
  assert.match(discord, /https:\/\/pea-thamaka-car\.vercel\.app\/report\/repairs/)
  assert.doesNotMatch(discord, /https:\/\/pea-car-system\.vercel\.app/)
})

test('empty reference areas permit explicit custom locations and private phone lookup gives an honest explanation', () => {
  const home = read('app/page.js')
  assert.match(home, /\[areasList, setAreasList\] = useState\(\['อื่นๆ'\]\)/)
  assert.match(home, /กรุณาเข้าสู่ระบบผู้ดูแลเพื่อดูเบอร์โทร/)
  assert.match(home, /error\.code === '42501'/)
  assert.doesNotMatch(home, /https:\/\/lin\.ee\/7xXA4J2/)
  assert.match(home, /ติดต่อผู้ดูแลระบบท่ามะกา/)
  assert.match(home, /isDesktopLayout\s*\? <FleetDesktopBoard/)
})

test('Thamaka custom map retains the latest vehicle model and independent traffic/layout factories', () => {
  const scene = read('app/dashboard/components/FleetScene.js')
  const thamaka = read('app/dashboard/components/ThamakaScene.js')
  assert.match(scene, /MiniCar = FleetVehicleModel/)
  assert.match(scene, /controllerFactory = createFleetTraffic/)
  assert.match(scene, /visitorFactory = createCampusVisitors/)
  assert.match(thamaka, /controllerFactory=\{createThamakaTraffic\}/)
  assert.match(thamaka, /initialOrbit=\{THAMAKA_ORBIT\}/)
})

test('administrator vehicle edits preserve unknown fuel without silently choosing diesel', () => {
  const admin = read('app/admin/page.js')
  assert.match(admin, /const initialCarData = \{[^\n]*fuel_type: ''/)
  assert.match(admin, /fuel_type: cleanData\.fuel_type \|\| ''/)
  assert.match(admin, /value=\{carData\.fuel_type \|\| ''\}/)
  assert.match(admin, /<option value="">-- ยังไม่ระบุพลังงาน --<\/option>/)
  assert.match(admin, /if \(table === 'cars'\) payload\.fuel_type = payload\.fuel_type \|\| null/)
  assert.match(admin, /item\.fuel_type \|\| 'ยังไม่ระบุพลังงาน'/)
  assert.doesNotMatch(admin, /fuel_type === 'EV' \? 'EV Mode' : 'Gasoline'/)
})
