'use client'

import { useCallback, useEffect, useState } from 'react'
import { Icon } from '@iconify/react'
import { supabase } from '@/lib/supabaseClient'
import { formatMachineHours, machineHoursUsed, parseMachineHours } from '@/lib/machineHours.mjs'

const columns = ['machine_hours_start', 'machine_hours_end']
const labels = { machine_hours_start: 'มิเตอร์ตอนออก', machine_hours_end: 'มิเตอร์ตอนคืน' }
const pageSize = 25
const dateFormat = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' })
const showDate = value => value ? dateFormat.format(new Date(value)) : '—'
const showHours = value => value == null ? '—' : `${formatMachineHours(value)} ชม.`
const inputStyle = 'w-full rounded-xl border border-[#dce1e2] bg-white px-3 py-2.5 text-sm text-[#1f2926]'
const neutralButton = 'rounded-xl border border-[#dce1e2] bg-white px-3 py-2.5 text-sm font-semibold disabled:opacity-40'

export default function MachineHoursCorrectionPanel() {
  const [cars, setCars] = useState([])
  const [carId, setCarId] = useState('')
  const [page, setPage] = useState(0)
  const [logs, setLogs] = useState([])
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(null)
  const [value, setValue] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async signal => {
    setLoading(true)
    setLoadError('')
    let query = supabase.from('trip_logs')
      .select('id,car_id,start_time,driver_name,machine_hours_start,machine_hours_end,is_completed,cars(plate_number)')
      .not('machine_hours_start', 'is', null)
    if (carId) query = query.eq('car_id', carId)
    const results = await Promise.all([
      query.order('start_time', { ascending: false }).order('id', { ascending: false })
        .range(page * pageSize, (page + 1) * pageSize).abortSignal(signal),
      supabase.from('cars').select('id,plate_number').order('plate_number').abortSignal(signal),
      supabase.from('machine_hours_corrections')
        .select('id,trip_log_id,field_name,old_value,new_value,reason,corrected_at,trip_logs(car_id,cars(plate_number))')
        .order('corrected_at', { ascending: false }).order('id', { ascending: false }).limit(12).abortSignal(signal),
    ])
    if (signal.aborted) return
    setLoading(false)
    const issue = results.find(item => item.error)?.error
    if (issue) {
      setLogs([])
      setLoadError(issue.message)
      return
    }
    setLogs(results[0].data ?? [])
    setCars(results[1].data ?? [])
    setHistory(results[2].data ?? [])
  }, [page, carId])

  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load, revision])

  function open(trip, field) {
    setNotice('')
    setError('')
    setEditing({ trip, field })
    setValue(String(trip[field]))
    setReason('')
    requestAnimationFrame(() => document.getElementById('machine-hours-correction-value')?.focus())
  }

  const next = parseMachineHours(value)
  const preview = editing && machineHoursUsed(
    editing.field === 'machine_hours_start' ? next : editing.trip.machine_hours_start,
    editing.field === 'machine_hours_end' ? next : editing.trip.machine_hours_end,
  )

  async function save(event) {
    event.preventDefault()
    if (!editing || saving) return
    if (next == null || reason.trim().length < 3) {
      setError('กรอกเลขมิเตอร์ทศนิยมไม่เกิน 2 ตำแหน่ง และระบุเหตุผลอย่างน้อย 3 ตัวอักษร')
      return
    }
    setSaving(true)
    setError('')
    try {
      const { data, error: saveError } = await supabase.rpc('admin_correct_trip_machine_hours', {
        p_trip_log_id: editing.trip.id,
        p_field_name: editing.field,
        p_expected_value: editing.trip[editing.field],
        p_new_value: next,
        p_reason: reason.trim(),
      })
      if (saveError) throw saveError
      setEditing(null)
      setNotice(data?.synced_trip_log_id
        ? 'บันทึกแล้ว ระบบปรับเลขของรอบที่ใช้มิเตอร์ร่วมกันด้วย'
        : 'บันทึกแล้ว ใบ ยพ.6 และเลขมิเตอร์ที่ใช้อ้างอิงจะใช้ข้อมูลล่าสุด')
      setRevision(x => x + 1)
    } catch (err) {
      setError(err.message || 'แก้ไขไม่สำเร็จ กรุณาลองอีกครั้ง')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-[#dce1e2] bg-white p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">แก้เลขชั่วโมงเครื่องจักร</h2>
          <p className="mt-1 text-sm text-[#58645f]">แก้เฉพาะเที่ยวที่มีมิเตอร์ ระบบคำนวณชั่วโมงในใบ ยพ.6 ใหม่และเก็บเหตุผลทุกครั้ง</p>
        </div>
        <div className="flex w-full items-end gap-2 sm:w-auto">
          <label className="grow text-sm font-semibold">เลือกรถ
            <select value={carId} onChange={event => { setCarId(event.target.value); setPage(0); setEditing(null) }} disabled={saving} className={`${inputStyle} mt-1`}>
              <option value="">ทุกทะเบียน</option>
              {cars.map(car => <option key={car.id} value={car.id}>{car.plate_number}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => { setEditing(null); setRevision(x => x + 1) }} disabled={saving || loading} className={neutralButton}>โหลดใหม่</button>
        </div>
      </header>
      {notice && <p role="status" className="rounded-xl bg-[#e8f7eb] p-3 text-sm text-[#245937]">{notice}</p>}
      {loadError && <p role="alert" className="rounded-xl bg-[#fff0ef] p-3 text-sm text-[#942a23]">โหลดรายการไม่สำเร็จ: {loadError}</p>}
      {editing && (
        <form onSubmit={save} className="space-y-3 rounded-xl border border-[#bac596] bg-[#f4f7e9] p-4">
          <h3 className="font-bold">แก้{labels[editing.field]} · {editing.trip.cars?.plate_number || editing.trip.car_id}</h3>
          <p className="text-sm text-[#58645f]">ค่าเดิม {showHours(editing.trip[editing.field])} · {showDate(editing.trip.start_time)}</p>
          <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
            <label className="text-sm font-semibold">เลขมิเตอร์ใหม่
              <input id="machine-hours-correction-value" type="text" inputMode="decimal" maxLength={11} required value={value} onChange={e => setValue(e.target.value)} disabled={saving} className={inputStyle} />
            </label>
            <label className="text-sm font-semibold">เหตุผลที่แก้
              <input required minLength={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} disabled={saving} className={inputStyle} placeholder="เช่น ตรวจแล้วพบว่ากรอกเกินหนึ่งหลัก" />
            </label>
          </div>
          <p className="text-sm text-[#58645f]">ถ้ารอบติดกันใช้เลขเดียวกัน ระบบจะแก้ให้ทั้งคู่เพื่อให้ต่อเนื่อง{preview == null ? '' : ` · รอบนี้ใช้ ${showHours(preview)}`}</p>
          {error && <p role="alert" className="text-sm font-semibold text-[#942a23]">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={saving || next == null || next === Number(editing.trip[editing.field])} className="rounded-xl bg-[#252921] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">{saving ? 'กำลังบันทึก…' : 'บันทึกการแก้ไข'}</button>
            <button type="button" disabled={saving} onClick={() => setEditing(null)} className={neutralButton}>ยกเลิก</button>
          </div>
        </form>
      )}
      {loading ? <p className="py-6 text-center text-sm" role="status">กำลังโหลดเที่ยวรถ…</p> : !loadError && (
        <>
          {!logs.length && <p className="rounded-xl bg-[#f6f7f4] p-5 text-center text-sm">ยังไม่พบเที่ยวรถที่บันทึกเลขชั่วโมง</p>}
          {logs.slice(0, pageSize).map(trip => (
            <article key={trip.id} className="rounded-xl border border-[#e1e5de] p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-bold">{trip.cars?.plate_number || trip.car_id} <span className="ml-1 text-xs font-normal text-[#58645f]">{showDate(trip.start_time)} · #{trip.id}</span></h3>
                <span className="text-sm font-semibold">{trip.is_completed ? `ใช้ ${showHours(machineHoursUsed(trip.machine_hours_start, trip.machine_hours_end))}` : 'ยังไม่คืนรถ'}</span>
              </div>
              {trip.driver_name && <p className="mt-1 text-xs text-[#58645f]">{trip.driver_name}</p>}
              <div className="mt-3 grid grid-cols-2 gap-2">
                {columns.map(field => <div key={field} className="flex items-center justify-between gap-1 rounded-lg bg-[#f4f6f2] p-2.5">
                  <div><p className="text-xs text-[#58645f]">{labels[field]}</p><p className="mt-0.5 text-sm font-bold">{showHours(trip[field])}</p></div>
                  {trip[field] != null && <button type="button" disabled={saving} className="rounded-lg bg-white p-2" onClick={() => open(trip, field)} aria-label={`แก้${labels[field]} เที่ยว ${trip.id}`}><Icon icon="ph:pencil-simple-bold" width="18" height="18" /></button>}
                </div>)}
              </div>
            </article>
          ))}
          {(page > 0 || logs.length > pageSize) && <div className="flex justify-between gap-2">
            <button type="button" disabled={!page || saving} className={neutralButton} onClick={() => { setEditing(null); setPage(x => x - 1) }}>ก่อนหน้า</button>
            <span className="self-center text-sm">หน้า {page + 1}</span>
            <button type="button" disabled={logs.length <= pageSize || saving} className={neutralButton} onClick={() => { setEditing(null); setPage(x => x + 1) }}>ถัดไป</button>
          </div>}
        </>
      )}
      {history.length > 0 && <details className="rounded-xl border border-[#e1e5de] p-3" open>
        <summary className="cursor-pointer text-sm font-bold">ประวัติการแก้เลขชั่วโมงล่าสุด</summary>
        <ul className="mt-2 divide-y divide-[#e1e5de] text-sm">
          {history.map(row => <li key={row.id} className="py-2">
            <p className="font-semibold">{row.trip_logs?.cars?.plate_number || `เที่ยว #${row.trip_log_id}`} · {labels[row.field_name]}: {showHours(row.old_value)} → {showHours(row.new_value)}</p>
            <p className="text-xs text-[#58645f]">{showDate(row.corrected_at)} · {row.reason}</p>
          </li>)}
        </ul>
      </details>}
    </section>
  )
}
