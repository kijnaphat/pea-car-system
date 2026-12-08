'use client'

import { useEffect, useId, useRef } from 'react'
import { Icon } from '@iconify/react'
import { getCarImage } from '@/lib/carImages'
import { isChargeTrip } from '@/lib/tripActivity'
import './fleet-vehicle-detail.css'

function DetailField({ label, children, wide = false, timer = false }) {
  return (
    <div className={`fd-field${wide ? ' fd-field-wide' : ''}${timer ? ' fd-field-timer' : ''}`}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function mileageValue(...values) {
  for (const value of values) {
    if (value === null || value === undefined || value === '') continue
    const number = Number(value)
    if (Number.isFinite(number) && number >= 0) return number
  }
  return null
}

/** Presentation only. Existing page callbacks retain all workflow and permission checks. */
export default function FleetVehicleDetail({
  car,
  logData,
  isHomeAdmin = false,
  maintenanceChecking = false,
  onClose,
  onPrint,
  onCall,
  onMaintenance,
  formatTripDateTime,
  formatTripDuration,
  getTripDistance,
  LiveTripDuration,
}) {
  const titleId = useId()
  const panelRef = useRef(null)
  const closeRef = useRef(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => { onCloseRef.current = onClose }, [onClose])

  useEffect(() => {
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const handleKeyDown = event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current?.()
      }
      if (event.key !== 'Tab') return
      const buttons = panelRef.current?.querySelectorAll('button:not([disabled]), a[href], [tabindex="0"]')
      if (!buttons?.length) return
      const first = buttons[0]
      const last = buttons[buttons.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
    }
  }, [])

  const image = getCarImage(car, 'hero')
  const isBusy = car.status === 'busy'
  const isMaintenance = car.status === 'maintenance'
  const charging = isChargeTrip(logData, car)
  const inactive = !car.isActivated && !isMaintenance
  const available = car.status === 'available'
  const isEV = car.fuel_type?.toUpperCase() === 'EV' || car.car_type?.toUpperCase().includes('EV')
  const maintenance = car.maintenanceRecord
  const driverName = isMaintenance ? maintenance?.reported_by?.full_name : logData?.driver_name
  const canCall = Boolean(driverName && car.driverPosition !== 'ผจก.' && onCall)
  const lastActivity = isMaintenance
    ? formatTripDateTime(maintenance?.reported_at, 'แจ้งซ่อม')
    : isBusy
      ? formatTripDateTime(logData?.start_time, charging ? 'เริ่มชาร์จ' : 'ออก')
      : formatTripDateTime(logData?.end_time, charging ? 'ชาร์จเสร็จล่าสุด' : 'คืนล่าสุด')
  const duration = !isBusy && !isMaintenance ? formatTripDuration(logData?.start_time, logData?.end_time) : null
  const hasDuration = !isMaintenance && Boolean(logData?.start_time && (isBusy || logData?.end_time))
  const distance = isMaintenance ? null : getTripDistance(logData)
  const mileage = mileageValue(car.current_mileage, isBusy ? logData?.start_mileage : logData?.end_mileage, logData?.start_mileage)
  const statusTone = isMaintenance ? 'repair' : inactive ? 'inactive' : isBusy ? charging ? 'charging' : 'busy' : available ? 'available' : 'inactive'
  const statusText = isMaintenance ? 'กำลังซ่อม' : inactive ? 'ยังไม่มีประวัติ' : isBusy ? charging ? 'กำลังชาร์จ' : 'กำลังใช้งาน' : available ? 'พร้อมใช้งาน' : 'ยังไม่พร้อมใช้งาน'
  const durationLabel = isBusy
    ? charging ? 'ระยะเวลาชาร์จปัจจุบัน' : 'ระยะเวลาที่ใช้งานมา'
    : charging ? 'ระยะเวลาชาร์จครั้งล่าสุด' : 'ระยะเวลาใช้งานครั้งล่าสุด'
  const steps = isMaintenance
    ? [
        { label: 'แจ้งซ่อม', completed: Boolean(maintenance?.reported_at), icon: 'ph:wrench-bold' },
        { label: 'กำลังซ่อม', current: true, icon: 'ph:wrench-bold' },
        { label: 'พร้อมใช้', icon: 'ph:car-profile-bold' },
      ]
    : [
        { label: charging ? 'เริ่มชาร์จ' : 'นำรถออก', completed: Boolean(logData?.start_time), current: isBusy, icon: charging ? 'ph:lightning-bold' : 'ph:arrow-up-right-bold' },
        { label: charging ? 'ชาร์จเสร็จ' : 'คืนรถ', completed: !isBusy && Boolean(logData?.end_time), icon: 'ph:arrow-down-left-bold' },
        { label: 'พร้อมใช้', current: !isBusy && available, icon: 'ph:car-profile-bold' },
      ]

  return (
    <div className="car-detail-modal fd-vehicle-detail">
      <article ref={panelRef} className="fd-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="fd-topbar">
          <button ref={closeRef} type="button" className="fd-icon-button" onClick={onClose} aria-label="กลับไปหน้ารายการรถ">
            <Icon icon="ph:arrow-left" width="24" height="24" aria-hidden="true" />
          </button>
          <h2 id={titleId}>รายละเอียดรถ</h2>
          <button type="button" className="fd-icon-button" onClick={onPrint} aria-label="พิมพ์รายงานรถ">
            <Icon icon="ph:printer" width="23" height="23" aria-hidden="true" />
          </button>
        </header>

        <div className="fd-scroll">
          <figure className={`fd-photo${inactive ? ' fd-photo-inactive' : ''}`}>
            {image ? (
              <img src={image} alt={`${car.plate_number || ''} ${car.model || car.car_type || 'รถยนต์'}`} decoding="async" />
            ) : (
              <div className="fd-photo-placeholder"><Icon icon="ph:car-profile" width="132" height="132" aria-hidden="true" /><span>ยังไม่มีภาพรถ</span></div>
            )}
            {(car.model || car.car_type) && <figcaption>{car.model || car.car_type}</figcaption>}
          </figure>

          <section className={`fd-sheet fd-tone-${statusTone}`} aria-label="ข้อมูลรถและการใช้งานล่าสุด">
            <div className="fd-grip" aria-hidden="true" />
            <p className="fd-eyebrow">ทะเบียนรถ</p>
            <div className="fd-heading">
              <h1>{car.plate_number}</h1>
              <span className="fd-status"><span aria-hidden="true" />{statusText}</span>
            </div>
            <p className="fd-type">{car.car_type || 'ไม่ระบุประเภทรถ'}</p>

            {inactive ? (
              <p className="fd-no-history"><Icon icon="ph:clock-counter-clockwise" width="21" height="21" aria-hidden="true" />ยังไม่มีประวัติการใช้งานรถ</p>
            ) : (
              <ol className="fd-progress" aria-label={isMaintenance ? 'สถานะการซ่อมปัจจุบัน' : charging ? 'สถานะการชาร์จล่าสุด' : 'สถานะการใช้งานล่าสุด'}>
                {steps.map(step => (
                  <li key={step.label} className={`${step.completed ? 'fd-step-done' : ''}${step.current ? ' fd-step-current' : ''}`} aria-current={step.current ? 'step' : undefined}>
                    <span className="fd-step-icon"><Icon icon={step.completed && !step.current ? 'ph:check-bold' : step.icon} width="18" height="18" aria-hidden="true" /></span>
                    <span>{step.label}</span>
                  </li>
                ))}
              </ol>
            )}

            <dl className="fd-facts">
              <DetailField label="หน่วยงาน">{car.departments?.name || 'ไม่ระบุแผนก'}</DetailField>
              <DetailField label="เชื้อเพลิง">{car.fuel_type || (isEV ? 'ไฟฟ้า (EV)' : 'ไม่ระบุ')}</DetailField>
              <DetailField label="เลขไมล์ล่าสุด">{mileage === null ? 'ยังไม่มีข้อมูล' : <>{mileage.toLocaleString('th-TH')} <span className="fd-unit">กม.</span></>}</DetailField>
              <DetailField label={isMaintenance ? 'แจ้งซ่อมล่าสุด' : isBusy ? charging ? 'เริ่มชาร์จ' : 'นำรถออก' : charging ? 'ชาร์จเสร็จล่าสุด' : 'คืนรถล่าสุด'}>{lastActivity || 'ยังไม่มีข้อมูลเวลา'}</DetailField>
            </dl>

            <section className="fd-activity" aria-label={isMaintenance ? 'รายละเอียดการแจ้งซ่อม' : 'รายละเอียดการใช้งาน'}>
              <h3><Icon icon={isMaintenance ? 'ph:wrench' : 'ph:clock-counter-clockwise'} width="21" height="21" aria-hidden="true" />{isMaintenance ? 'รายละเอียดการแจ้งซ่อม' : 'รายละเอียดการใช้งาน'}</h3>
              <dl>
                {isMaintenance ? <>
                  <DetailField label="ประเภทปัญหา" wide>{maintenance?.maintenance_issue_categories?.name || 'อยู่ระหว่างตรวจซ่อม'}</DetailField>
                  <DetailField label="อาการที่แจ้ง" wide>{maintenance?.description || 'ไม่มีรายละเอียดเพิ่มเติม'}</DetailField>
                  <DetailField label="ผู้แจ้งซ่อม" wide>{driverName || 'ไม่พบข้อมูลผู้แจ้ง'}</DetailField>
                </> : <>
                  <DetailField label="ผู้ขับขี่" wide>{driverName || 'ไม่มีข้อมูลผู้ขับ'}</DetailField>
                  <DetailField label="ประเภทงาน / สถานที่" wide>{logData?.location || 'ไม่ระบุงาน'}</DetailField>
                  {!isBusy && distance !== null && <DetailField label="ระยะทางครั้งล่าสุด">{distance.toLocaleString('th-TH')} <span className="fd-unit">กม.</span></DetailField>}
                  {hasDuration && <DetailField label={durationLabel} timer>{isBusy ? <LiveTripDuration startValue={logData.start_time} /> : duration}</DetailField>}
                </>}
              </dl>
            </section>

            <div className="fd-actions">
              <button type="button" className="fd-report-button" onClick={onPrint}><Icon icon="ph:printer" width="23" height="23" aria-hidden="true" /><span>พิมพ์รายงาน</span><Icon icon="ph:arrow-up-right" width="20" height="20" aria-hidden="true" /></button>
              {canCall && <button type="button" className="fd-secondary-button" onClick={event => onCall(event, driverName)}><Icon icon="ph:phone" width="21" height="21" aria-hidden="true" />โทรหาผู้ขับ</button>}
              {isHomeAdmin && <button type="button" className="fd-secondary-button fd-admin-button" disabled={maintenanceChecking} onClick={onMaintenance}>
                <Icon icon={maintenanceChecking ? 'ph:spinner-gap' : isMaintenance ? 'ph:check-circle' : isBusy ? 'ph:arrow-bend-down-left' : 'ph:wrench'} width="21" height="21" className={maintenanceChecking ? 'fd-spinner' : undefined} aria-hidden="true" />
                {maintenanceChecking ? 'กำลังตรวจสิทธิ์...' : isMaintenance ? 'ซ่อมเสร็จ / เปิดใช้งาน' : isBusy ? 'คืนรถ / ส่งซ่อม' : 'แจ้งชำรุด / ส่งซ่อม'}
              </button>}
            </div>
          </section>
        </div>
      </article>
    </div>
  )
}
