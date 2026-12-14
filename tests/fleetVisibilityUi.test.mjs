import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('3D slot meshes and projected labels share the displayed-only slot selector',()=>{
  const scene=read('app/dashboard/components/FleetScene.js'),dashboard=read('app/dashboard/components/FleetDigitalTwin.js')
  assert.ok(scene.includes('displayedParkingSlots(vehicles)'))
  assert.ok(dashboard.includes('labels && displayedParkingSlots(vehicles).map'))
  assert.doesNotMatch(scene,/siteParkingSlots\(vehicles\)/)
  assert.doesNotMatch(dashboard,/siteParkingSlots\(vehicles\)/)
  const admin=read('app/admin/page.js')
  const toggle=admin.slice(admin.indexOf('const toggleCarVisibility'),admin.indexOf('const handlePreSubmit'))
  assert.ok(toggle.indexOf('markFleetChanged()')>toggle.indexOf('if (error) throw error'))
  assert.ok(admin.includes("if (table === 'cars') markFleetChanged()"))
})

test('glass bottom navigation retains four labelled destinations, QR hiding and modal hiding',()=>{
  const css=read('app/components/fleet-bottom-nav.css'),globals=read('app/globals.css')
  assert.match(css,/background: rgba\(255, 255, 255, \.64\)/)
  assert.match(css,/-webkit-backdrop-filter: blur\(28px\) saturate\(160%\)/)
  assert.ok(css.indexOf('-webkit-backdrop-filter:')<css.indexOf('\n    backdrop-filter:'),'standard property follows the Safari prefix')
  assert.match(css,/prefers-reduced-transparency: reduce/)
  assert.match(css,/\.global-nav-spacer\.fleet-nav-spacer\s*\{[^}]*env\(safe-area-inset-bottom\)/)
  assert.doesNotMatch(css,/@font-face|@import|https?:|@media print/)
  const nav=read('app/components/GlobalBottomNav.js')
  assert.ok(nav.includes('if (isVehicleWorkflow) return null'))
  assert.ok(nav.includes("aria-current={item.active ? 'page' : undefined}"))
  assert.ok(nav.includes('<span className="leading-none">{item.label}</span>'))
  assert.deepEqual([...nav.matchAll(/path:'([^']+)'/g)].map(match=>match[1]),['/','/dashboard','/admin','/ask'])
  assert.deepEqual([...nav.matchAll(/label:'([^']+)'/g)].map(match=>match[1]),['หน้าหลัก','Dashboard','Admin','ถาม AI'])
  assert.match(nav,/onClick=\{\(\) => router\.push\(item\.path\)\}/)
  assert.match(globals,/body:has\(\.car-detail-modal\) nav\[aria-label="เมนูหลัก"\]/)
  assert.match(globals,/body:has\(\.kpn-detail-overlay\) \.global-nav-spacer/)
  const layout=read('app/layout.tsx')
  assert.ok(layout.indexOf('import "./components/fleet-bottom-nav.css"')>layout.indexOf('import "./interface-theme.css"'))
})

test('rounded automotive surface theme stays screen-only and adds no font requests',()=>{
  const theme=read('app/interface-theme.css')
  assert.match(theme,/@media screen\s*\{/)
  assert.match(theme,/--kpn-primary: #242424/)
  assert.match(theme,/--kpn-primary-strong: #141414/)
  assert.match(theme,/--kpn-canvas: #f6f6f6/)
  assert.match(theme,/--kpn-ink: #242424/)
  assert.match(theme,/--kpn-line: #e7e7e7/)
  assert.match(theme,/prefers-reduced-transparency: reduce/)
  assert.match(theme,/-apple-system, BlinkMacSystemFont/)
  assert.doesNotMatch(theme,/@font-face|@import|https?:|@media print/)
  assert.ok(read('app/layout.tsx').includes('import "./interface-theme.css"'))
  const firstScreen=theme.indexOf('@media screen {'),listRule=theme.indexOf('.kpn-car-grid {'),nextScreen=theme.indexOf('\n@media screen and ')
  assert.ok(firstScreen<listRule && listRule<nextScreen,'vehicle list presentation belongs to the screen theme, not formal report paper')
})

test('compact vehicle rows reuse bounded thumbnails and open only the existing information modal',()=>{
  const source=read('app/page.js')
  const start=source.indexOf('  const renderCarRow = (car) => {')
  assert.notEqual(start,-1)
  const end=source.indexOf('\n  return (',start)
  assert.ok(end>start)
  const row=source.slice(start,end)
  assert.match(row,/getCarImage\(car, 'thumb'\)/)
  assert.match(row,/onClick=\{\(\) => setCarDetailModal\(\{ car, logData \}\)\}/)
  assert.match(row,/role="button" tabIndex=\{0\}/)
  assert.match(row,/event\.key === 'Enter' \|\| event\.key === ' '/)
  assert.match(row,/width="72" height="72" loading="lazy" decoding="async"/)
  assert.doesNotMatch(row,/router\.(?:push|replace)|href=|supabase\.|\/storage\/v1\/|car\.model/)
  assert.match(source,/className="kpn-car-grid">\{displayedCars\.map\(renderCarRow\)\}/)
})

test('fleet list stays one column at every width with compact left thumbnails and right-aligned activity',()=>{
  const theme=read('app/interface-theme.css')+'\n'+read('app/home-reference.css')
  const listRules=[...theme.matchAll(/\.kpn-car-grid\s*\{([^}]*)\}/g)].map(match=>match[1])
  assert.ok(listRules.length>0)
  for(const rule of listRules) {
    assert.match(rule,/grid-template-columns:\s*minmax\(0,\s*1fr\)/)
    assert.doesNotMatch(rule,/repeat\(/,'do not restore a multi-column vehicle gallery at larger breakpoints')
  }
  const rowRules=[...theme.matchAll(/\.kpn-car-row\s*\{([^}]*)\}/g)].map(match=>match[1])
  assert.ok(rowRules.length>0)
  assert.match(rowRules[0],/grid-template-columns:\s*56px\s+minmax\(0,\s*1fr\)\s+118px/)
  assert.match(rowRules[0],/border-bottom:\s*1px solid/)
  for(const rule of rowRules) {
    if(rule.includes('grid-template-columns:')) assert.match(rule,/grid-template-columns:\s*\d+px\s+minmax\(0,\s*1fr\)\s+\d+px/)
  }
  const photoRules=[...theme.matchAll(/\.kpn-car-row-photo\s*\{([^}]*)\}/g)].map(match=>match[1])
  assert.ok(photoRules.length>0)
  for(const rule of photoRules) {
    assert.doesNotMatch(rule,/width:\s*100%/,'a thumbnail must not become a full-width gallery image')
    for(const dimension of rule.matchAll(/(?:^|;)\s*(?:width|height):\s*([\d.]+)px/g)) {
      assert.ok(Number(dimension[1])>0 && Number(dimension[1])<=80,'all thumbnail dimensions stay bounded at every breakpoint')
    }
  }
  assert.match(theme,/\.kpn-car-row-photo img\s*\{[^}]*padding:\s*0;[^}]*object-fit:\s*cover/)
  assert.match(theme,/\.kpn-car-row h3\s*\{[^}]*font-size:\s*16px/)
  assert.match(theme,/\.kpn-car-description > p\s*\{[^}]*font-size:\s*12px/)
  assert.match(theme,/\.kpn-car-activity\s*\{[^}]*text-align:\s*right/)
})

test('compact reference home uses real fleet counts, reversible status filters and existing guide actions',()=>{
  const source=read('app/page.js'),css=read('app/home-reference.css')
  assert.match(source,/kpn-home kpn-home-reference/)
  assert.match(source,/<h1 id="fleet-home-title">รถส่วนกลาง<\/h1>/)
  assert.match(source,/value=\{carSearch\}/)
  assert.match(source,/\[fleetStatusFilter, setFleetStatusFilter\] = useState\('all'\)/)
  assert.match(source,/value: 'all', label: 'ทั้งหมด', count: cars\.length/)
  assert.match(source,/value: 'available', label: 'พร้อมใช้', count: availableCars\.length/)
  assert.match(source,/value: 'busy', label: 'ใช้งาน', count: busyCars\.length/)
  assert.match(source,/value: 'maintenance', label: 'ซ่อม', count: maintenanceCars\.length/)
  assert.match(source,/aria-pressed=\{fleetStatusFilter === filter\.value\}/)
  assert.match(source,/searchMatchedCars\.filter\(car => car\.status === fleetStatusFilter\)/)
  assert.match(source,/<FleetFeatureCarousel slides=\{featureSlides\}\s*\/>/)
  assert.doesNotMatch(source,/className="kpn-reference-quick-links"/)
  assert.match(source,/getSignatureSchedule\(\)/)
  assert.match(source,/className="kpn-reference-signature-notice" onClick=\{\(\) => setSelectedNews\(\{ \.\.\.newsItems\[0\], index: 0 \}\)\}/)
  assert.match(source,/newsItems\.map\(\(news, index\) =>/)
  assert.doesNotMatch(css,/@font-face|@import|https?:|@media print/)
  assert.match(css,/@media screen\s*\{/)
  const calls=[]
  const extract=name=>{
    const start=source.indexOf(`  const ${name} = () => {`),end=source.indexOf('\n  }\n',start)
    assert.ok(start>=0 && end>start,`${name}: existing UI function is present`)
    return source.slice(start,end+5)
  }
  const clearFilters=new Function('setCarSearch','setFleetStatusFilter',`${extract('clearFleetFilters')}\nreturn clearFleetFilters;`)(
    value=>calls.push(['search',value]),value=>calls.push(['status',value]),
  )
  clearFilters()
  assert.deepEqual(calls,[['search',''],['status','all']])
})

test('home carousel contains exactly four informational cards that open existing guides only',()=>{
  const source=read('app/page.js'),start=source.indexOf('  const featureSlides = ['),end=source.indexOf('\n  ]',start)
  assert.ok(start>=0 && end>start)
  const slidesSource=source.slice(start,end+4)
  assert.doesNotMatch(slidesSource,/supabase|fetch\(|\.rpc\(|window\.location|window\.open|router\./)
  const guideStart=source.indexOf('  const systemOverviewGuide = {')
  assert.ok(guideStart>=0 && guideStart<start)
  const guides=new Function('signatureMonth','signaturePeriod',`${source.slice(guideStart,start)}\nreturn {systemOverviewGuide,evActivityGuide,reportOverviewGuide};`)('ธันวาคม','1–5 ธันวาคม')
  for(const [name,guide] of Object.entries(guides)) {
    assert.equal(typeof guide.kicker,'string',`${name}: custom guides need an explicit header, not an undefined news index`)
    assert.ok(guide.kicker.trim().length>0)
    assert.doesNotMatch(guide.kicker,/NaN/)
  }
  const opened=[],overview=guides.systemOverviewGuide,news=[{}, {title:'QR ประจำรถ'}],ev=guides.evActivityGuide,reports=guides.reportOverviewGuide
  const slides=new Function('setSelectedNews','systemOverviewGuide','newsItems','evActivityGuide','reportOverviewGuide',`${slidesSource}\nreturn featureSlides;`)(value=>opened.push(value),overview,news,ev,reports)
  assert.deepEqual(slides.map(slide=>slide.id),['overview','vehicle-use','ev','reports'])
  for(const slide of slides) {
    assert.ok(slide.label && slide.title.length && slide.description && slide.actionLabel)
    assert.equal(typeof slide.onOpen,'function')
    slide.onOpen()
  }
  assert.deepEqual(opened,[overview,{...news[1],index:1},ev,reports])
})

test('informational carousel is manually swipeable with accessible controls and no polling or Storage requests',()=>{
  const source=read('app/components/FleetFeatureCarousel.js'),css=read('app/components/fleet-feature-carousel.css')
  assert.match(source,/aria-roledescription="carousel"/)
  assert.match(source,/className="fleet-feature-track" tabIndex=\{0\}/)
  assert.match(source,/aria-roledescription="slide"/)
  assert.match(source,/aria-pressed=\{activeIndex === index\} aria-controls=\{viewportId\}/)
  assert.match(source,/aria-label="การ์ดก่อนหน้า"[^\n]*disabled=\{activeIndex === 0\}/)
  assert.match(source,/aria-label="การ์ดถัดไป"[^\n]*disabled=\{activeIndex === slides\.length - 1\}/)
  assert.match(source,/event\.target !== event\.currentTarget/)
  assert.match(source,/event\.key !== 'ArrowLeft' && event\.key !== 'ArrowRight'/)
  assert.match(source,/onClick=\{slide\.onOpen\}/)
  assert.doesNotMatch(source,/supabase|fetch\(|\.rpc\(|setInterval|setTimeout|\/storage\/v1\//)
  assert.match(css,/\.fleet-feature-track\s*\{[^}]*overflow-x:\s*auto;[^}]*scroll-snap-type:\s*x mandatory;/)
  assert.match(css,/\.fleet-feature-slide\s*\{[^}]*scroll-snap-align:\s*start;/)
  assert.doesNotMatch(css,/@font-face|@import|https?:|@media print/)
  const extract=name=>{
    const start=source.indexOf(`  const ${name} = `),end=source.indexOf('\n  }\n',start)
    assert.ok(start>=0 && end>start,`${name}: actual carousel controller is present`)
    return source.slice(start,end+5)
  }
  let reducedMotion=false,positions=[80,280,480,680]
  const scrolled=[],active=[]
  const viewport={
    children:[20,220,420,620].map((offsetLeft,index)=>({offsetLeft,getBoundingClientRect:()=>({left:positions[index]})})),
    getBoundingClientRect:()=>({left:80}),scrollTo:options=>scrolled.push(options),
  }
  const ref={current:viewport}
  const browser={matchMedia:query=>{assert.equal(query,'(prefers-reduced-motion: reduce)');return {matches:reducedMotion}}}
  const controller=new Function('viewportRef','window','setActiveIndex',`${extract('goToSlide')}\n${extract('trackVisibleSlide')}\nreturn {goToSlide,trackVisibleSlide};`)(ref,browser,value=>active.push(value))
  controller.goToSlide(2)
  reducedMotion=true
  controller.goToSlide(3)
  controller.goToSlide(-1)
  controller.goToSlide(4)
  assert.deepEqual(scrolled,[{left:400,behavior:'smooth'},{left:600,behavior:'auto'}])
  controller.trackVisibleSlide()
  positions=[-322,-122,78,278]
  controller.trackVisibleSlide()
  ref.current=null
  controller.goToSlide(1)
  controller.trackVisibleSlide()
  assert.deepEqual(active,[0,2])
  assert.equal(scrolled.length,2)
})

test('extracted dark vehicle detail preserves permission gates and delegates original actions without new data requests',()=>{
  const detail=read('app/components/FleetVehicleDetail.js'),css=read('app/components/fleet-vehicle-detail.css'),source=read('app/page.js')
  assert.match(detail,/className="car-detail-modal fd-vehicle-detail"/)
  assert.match(detail,/role="dialog" aria-modal="true" aria-labelledby=\{titleId\}/)
  assert.match(detail,/getCarImage\(car, 'hero'\)/)
  assert.doesNotMatch(detail,/<figcaption|car\.model/,'the full-bleed vehicle photo does not add a model/brand caption')
  assert.match(detail,/const canCall = Boolean\(driverName && car\.driverPosition !== 'ผจก\.' && onCall\)/)
  assert.match(detail,/\{canCall && <button[^>]*onClick=\{event => onCall\(event, driverName\)\}/)
  assert.match(detail,/\{isHomeAdmin && <button[^>]*disabled=\{maintenanceChecking\} onClick=\{onMaintenance\}/)
  assert.match(detail,/onClick=\{onPrint\}/)
  for(const field of ['maintenance_issue_categories','maintenance?.description','reported_by','reported_at','driver_name','logData?.location','getTripDistance(logData)','LiveTripDuration startValue={logData.start_time}']) assert.ok(detail.includes(field),`retain ${field}`)
  assert.match(detail,/const onCloseRef = useRef\(onClose\)/)
  assert.match(detail,/event\.key === 'Escape'/)
  assert.match(detail,/document\.removeEventListener\('keydown', handleKeyDown\)/)
  assert.match(detail,/document\.body\.style\.overflow = previousOverflow/)
  assert.doesNotMatch(detail,/supabase|fetch\(|\.rpc\(|window\.location|window\.open/)
  assert.match(css,/@media screen\s*\{/)
  assert.match(css,/\.fd-sheet\s*\{[^}]*background: linear-gradient\(125deg, #292929/)
  assert.match(css,/\.fd-photo\s*\{[^}]*padding:\s*0;/)
  assert.match(css,/\.fd-photo img\s*\{[^}]*width:\s*100%;[^}]*height:\s*100%;[^}]*object-fit:\s*cover;[^}]*border-radius:\s*0;/)
  for(const match of css.matchAll(/\.fd-photo\s*\{([^}]*)\}/g)) {
    if(match[1].includes('padding:')) assert.match(match[1],/padding:\s*0;/,'responsive photo rules must not reintroduce a frame')
  }
  assert.doesNotMatch(css,/@font-face|@import|https?:|@media print/)
  const start=source.indexOf('carDetailModal && <FleetVehicleDetail')
  assert.notEqual(start,-1,'home renders the extracted detail only for the selected vehicle')
  const wiring=source.slice(start,source.indexOf('\n      <MaintenanceActionModal',start))
  assert.match(wiring,/car=\{carDetailModal\.car\}/)
  assert.match(wiring,/logData=\{carDetailModal\.logData\}/)
  assert.match(wiring,/isHomeAdmin=\{isHomeAdmin\}/)
  assert.match(wiring,/maintenanceChecking=\{maintenanceAuthCheckingCarId === carDetailModal\.car\.id\}/)
  assert.ok(wiring.includes("onPrint={() => window.open(`/report?car_id=${carDetailModal.car.id}`, '_blank')}"))
  assert.match(wiring,/setCarDetailModal\(null\)\s+handleCallClick\(event, driverName\)/)
  assert.match(wiring,/if \(car\.status === 'busy'\)\s*\{\s*window\.location\.href = `\/\?car_id=\$\{car\.id\}`/)
  assert.match(wiring,/openHomeMaintenanceForAdmin\(car\)/)
  assert.match(wiring,/mode: 'complete',[\s\S]*maintenanceRecord: car\.maintenanceRecord/)
})

test('visual refresh retains QR workflow routing and the established fleet polling cadence',()=>{
  const source=read('app/page.js')
  const routing=source.slice(source.indexOf('function MainApp()'),source.indexOf('function CarSelector('))
  assert.match(routing,/if \(carId\)\s*\{\s*return <CarActionForm carId=\{carId\}/)
  assert.match(source,/startVisiblePolling\(fetchCars, 30000\)/)
  assert.match(source,/loadFleetSnapshot\(\{/)
  assert.match(source,/supabase\.rpc\('get_public_fleet_snapshot'\)/)
  assert.match(source,/'take_car_out_v4'/)
  assert.match(source,/supabase\.rpc\('return_car_v2'/)
})
