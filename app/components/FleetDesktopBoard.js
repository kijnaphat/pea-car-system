'use client'

import { useId, useState } from 'react'
import { Icon } from '@iconify/react'
import { groupFleetBoardCars } from '@/lib/fleetBoard'
import { nextVehiclePhoto, recordPhotoFailure, vehiclePhotoKey, vehiclePhotoSources } from '@/lib/fleetVehiclePhoto'
import { isChargeTrip } from '@/lib/tripActivity'
import './fleet-desktop-board.css'

function VehiclePhoto({ car, choices }) {
  const [failed, setFailed] = useState([])
  const source = nextVehiclePhoto(choices, failed)
  const isPlaceholder = !source || source.src === '/car-placeholder.svg'
  return (
    <div className="fleet-board-photo">
      {source ? <img src={source.src} alt={source.actual ? `รถ ${car.plate_number || ''}` : isPlaceholder ? 'ยังไม่มีภาพรถ' : `ภาพตัวอย่าง ${car.car_type || 'ตามประเภทรถ'}`} width="640" height="360" loading="lazy" decoding="async"
        onError={() => setFailed(previous => recordPhotoFailure(previous, source.src))} />
        : <Icon icon="ph:car-profile" width="64" height="64" aria-hidden="true" />}
      {!source?.actual && <span className="fleet-board-photo-caption">{isPlaceholder ? 'ยังไม่มีภาพรถที่แสดงได้' : 'ภาพตัวอย่างตามประเภทรถ'}</span>}
    </div>
  )
}

function VehicleCard({ car, onOpen, formatTripDateTime, formatTripDuration, getTripDistance, LiveTripDuration }) {
  const choices = vehiclePhotoSources(car)
  const busy = car.status === 'busy'
  const repairing = car.status === 'maintenance'
  const log = busy ? car.activeLog : car.lastLog
  const charging = busy && isChargeTrip(log, car)
  const maintenance = car.maintenanceRecord
  const driver = repairing ? maintenance?.reported_by?.full_name : log?.driver_name
  const status = repairing ? 'กำลังซ่อม' : busy ? charging ? 'กำลังชาร์จ' : 'กำลังใช้งาน' : car.status === 'available' ? 'พร้อมใช้งาน' : 'รอตรวจสอบ'
  const timestamp = repairing
    ? formatTripDateTime(maintenance?.reported_at, 'แจ้งซ่อม')
    : busy
      ? formatTripDateTime(log?.start_time, charging ? 'เริ่มชาร์จ' : 'นำรถออก')
      : formatTripDateTime(log?.end_time, 'คืนล่าสุด')
  const distance = !busy && !repairing ? getTripDistance(log) : null
  const duration = !busy && !repairing ? formatTripDuration(log?.start_time, log?.end_time) : null

  return (
    <button type="button" className={`fleet-board-card fleet-board-card-${car.status}`} aria-label={`ดูรายละเอียดรถ ${car.plate_number}`} onClick={() => onOpen(car)}>
      <VehiclePhoto key={vehiclePhotoKey(car, choices)} car={car} choices={choices} />
      <div className="fleet-board-card-content">
        <div className="fleet-board-card-heading">
          <h4>{car.plate_number || 'ไม่ระบุทะเบียน'}</h4>
          <span className={`fleet-board-badge${charging ? ' is-charging' : ''}`}><span aria-hidden="true" />{status}</span>
        </div>
        <p className="fleet-board-type">{car.car_type || 'ไม่ระบุประเภทรถ'}</p>
        <dl className="fleet-board-facts">
          <div><dt>หน่วยงาน</dt><dd>{car.departments?.name || 'ไม่ระบุแผนก'}</dd></div>
          <div><dt>{repairing ? 'ผู้แจ้งซ่อม' : busy ? 'ผู้ใช้งาน' : 'ผู้ใช้งานล่าสุด'}</dt><dd>{driver || 'ยังไม่มีข้อมูล'}</dd></div>
        </dl>
        {repairing && <p className="fleet-board-repair-note"><Icon icon="ph:wrench" width="16" height="16" aria-hidden="true" /><span>{maintenance?.description || 'อยู่ระหว่างตรวจซ่อม'}</span></p>}
        <div className="fleet-board-card-footer">
          <span className="fleet-board-time"><Icon icon="ph:clock" width="16" height="16" aria-hidden="true" />{timestamp || 'ยังไม่มีประวัติการใช้งาน'}</span>
          {busy && log?.start_time && <span className={`fleet-board-duration${charging ? ' is-charging' : ''}`}>{charging ? 'ชาร์จมา' : 'ใช้งานมา'} <LiveTripDuration startValue={log.start_time} /></span>}
          {!busy && !repairing && (distance !== null || duration) && <span className="fleet-board-completed">{distance !== null ? `${distance.toLocaleString('th-TH')} กม.` : ''}{distance !== null && duration ? ' · ' : ''}{duration || ''}</span>}
        </div>
      </div>
    </button>
  )
}

/** Read-only presentation: every action goes through the original detail callback. */
export default function FleetDesktopBoard({ cars, onOpen, formatTripDateTime, formatTripDuration, getTripDistance, LiveTripDuration }) {
  const boardId = useId()
  const lanes = groupFleetBoardCars(cars)
  return (
    <div className="fleet-desktop-board" aria-label="บอร์ดสถานะรถส่วนกลาง">
      {lanes.map(lane => (
        <section key={lane.id} className={`fleet-board-lane fleet-board-lane-${lane.id}`} aria-labelledby={`${boardId}-${lane.id}`}>
          <header className="fleet-board-lane-header">
            <div className="fleet-board-lane-title"><span className="fleet-board-lane-dot" aria-hidden="true" /><h3 id={`${boardId}-${lane.id}`}>{lane.label}</h3><span className="fleet-board-count" aria-label={`${lane.cars.length} คัน`}>{lane.cars.length}</span></div>
            <p>{lane.description}</p>
          </header>
          <div className="fleet-board-card-list">
            {lane.cars.length ? lane.cars.map(car => <VehicleCard key={car.id} car={car} onOpen={onOpen} formatTripDateTime={formatTripDateTime} formatTripDuration={formatTripDuration} getTripDistance={getTripDistance} LiveTripDuration={LiveTripDuration} />)
              : <div className="fleet-board-empty"><Icon icon={lane.icon} width="32" height="32" aria-hidden="true" /><p>ไม่มีรถในสถานะนี้</p><span>ตามการค้นหาและตัวกรองปัจจุบัน</span></div>}
          </div>
        </section>
      ))}
    </div>
  )
}
