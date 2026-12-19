'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import dynamic from 'next/dynamic'
import { Icon } from '@iconify/react'
import { supabase } from '@/lib/supabaseClient'
import { ledgerToday, isLedgerMonth } from '@/lib/repairLedger'
import { loadRepairLedgerYp6 } from '@/lib/repairLedgerData'
import { ARCHIVE_REPORT_RECIPIENT, archiveMonthName, loadMonthlyReportBundle, createMonthlyReportArchive } from '@/lib/monthlyReportArchive'
import './monthly-report-archive.css'

const ExportReportPage = dynamic(() => import('@/app/report/components/ReportWorkspace').then(module => module.ReportPage), { ssr: false })

function previousMonth() {
  const [year, month] = ledgerToday().slice(0, 7).split('-').map(Number)
  return `${month === 1 ? year - 1 : year}-${String(month === 1 ? 12 : month - 1).padStart(2, '0')}`
}

export default function MonthlyReportArchiveModal({ onClose }) {
  const [month, setMonth] = useState(previousMonth)
  const [progress, setProgress] = useState({ phase: 'idle' })
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [renderJob, setRenderJob] = useState(null)
  const [renderHost, setRenderHost] = useState(null)
  const renderHostRef = useRef(null)
  const controllerRef = useRef(null)
  const blobUrlRef = useRef([])
  const revokeDownloadUrls = () => { for (const url of blobUrlRef.current) URL.revokeObjectURL(url); blobUrlRef.current = [] }
  const mountedRef = useRef(true)
  const closeRef = useRef(null)
  const dialogRef = useRef(null)
  const busy = ['loading', 'rendering', 'zipping'].includes(progress.phase)
  const currentYear = Number(ledgerToday().slice(0, 4))
  const clearResult = () => {
    revokeDownloadUrls()
    setResult(null)
    setError('')
  }
  const changeMonth = value => { setMonth(value); clearResult() }

  useEffect(() => {
    mountedRef.current = true
    const previousFocus = document.activeElement
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    return () => {
      mountedRef.current = false
      controllerRef.current?.abort()
      revokeDownloadUrls()
      document.body.style.overflow = overflow
      renderHostRef.current?.remove()
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
    }
  }, [])

  const close = () => { controllerRef.current?.abort(); onClose() }
  const createArchive = async event => {
    event.preventDefault()
    if (busy) return
    if (!isLedgerMonth(month) || month > ledgerToday().slice(0, 7)) { setError('กรุณาเลือกเดือนปัจจุบันหรือย้อนหลัง'); return }
    let host = renderHostRef.current
    if (!host) {
      host = document.createElement('div')
      host.className = 'fleet-report-render-host'
      host.setAttribute('aria-hidden', 'true')
      document.body.appendChild(host)
      renderHostRef.current = host
      setRenderHost(host)
    }
    revokeDownloadUrls()
    setResult(null)
    setError('')
    const controller = new AbortController()
    controllerRef.current = controller
    const onProgress = update => { if (mountedRef.current && !controller.signal.aborted) setProgress(update) }
    onProgress({ phase: 'loading', completed: 0, total: 0 })
    try {
      const bundle = await loadMonthlyReportBundle(supabase, month, { loadLedger: loadRepairLedgerYp6, signal: controller.signal, onProgress })
      const archive = await createMonthlyReportArchive(bundle, month, { signal: controller.signal, onProgress,
        mountReport: (job, payload) => {
          setRenderJob({ job, payload })
          return { host, dispose: () => { if (mountedRef.current) setRenderJob(null) } }
        },
      })
      controller.signal.throwIfAborted()
      if (!mountedRef.current) return
      const parts = archive.parts.map(({ blob, filename }) => {
        const url = URL.createObjectURL(blob)
        blobUrlRef.current.push(url)
        return { filename, bytes: blob.size, url }
      })
      setResult({ cars: archive.cars, reports: archive.reports, parts })
      setProgress({ phase: 'ready' })
    } catch (failure) {
      controller.abort()
      if (!mountedRef.current) return
      setProgress({ phase: 'idle' })
      setError(failure.name === 'AbortError' ? 'ยกเลิกแล้ว ยังไม่ได้ดาวน์โหลดไฟล์' : failure.message || 'สร้าง ZIP ไม่สำเร็จ กรุณาลองใหม่')
    }
  }

  return (
    <div className="kpn-detail-overlay fleet-export-overlay">
      <section className="fleet-export-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="fleet-export-title"
        onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); close() }
          if (event.key !== 'Tab') return
          const controls = [...dialogRef.current.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href]')]
          const first = controls[0]
          const last = controls.at(-1)
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
          if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
        }}>
        <header className="fleet-export-heading"><span className="fleet-export-heading-icon"><Icon icon="ph:files" width="27" /></span><button type="button" ref={closeRef} onClick={close} aria-label="ปิดหน้าดาวน์โหลดรายงาน"><Icon icon="ph:x" width="22" /></button></header>
        <h2 id="fleet-export-title">รวมรายงานประจำเดือน</h2>
        <p className="fleet-export-intro">เลือกเดือนแล้วสร้าง ZIP ขนาดไม่เกิน 5 MB ต่อไฟล์ ถ้าเอกสารเยอะ ระบบจะแบ่งชุดให้โดยไม่ตัดหน้า</p>
        <form onSubmit={createArchive}>
          <div className="fleet-export-month-fields">
            <label className="fleet-export-month">เดือนรายงาน<select value={month.slice(5)} required disabled={busy} onChange={event => changeMonth(`${month.slice(0, 4)}-${event.target.value}`)}>
              {Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0')).map(value => <option key={value} value={value}>{archiveMonthName(`${month.slice(0, 4)}-${value}`).split(' ')[0]}</option>)}
            </select></label>
            <label className="fleet-export-month">ปีรายงาน<select value={month.slice(0, 4)} required disabled={busy} onChange={event => changeMonth(`${event.target.value}-${month.slice(5)}`)}>
              {Array.from({ length: currentYear - 1899 }, (_, index) => currentYear - index).map(year => <option key={year} value={year}>พ.ศ. {year + 543}</option>)}
            </select></label>
          </div>
          <fieldset className="fleet-export-document-header">
            <legend>หัวเอกสารอัตโนมัติ · ไม่ต้องพิมพ์เอง</legend>
            <dl aria-label="หัวเอกสารอัตโนมัติ">
              <div><dt>จาก</dt><dd>แผนกประจำรถแต่ละคัน เช่น ผบส.</dd></div>
              <div><dt>ถึง</dt><dd>{ARCHIVE_REPORT_RECIPIENT}</dd></div>
              <div><dt>เรียน</dt><dd>{ARCHIVE_REPORT_RECIPIENT}</dd></div>
            </dl>
            <p>ใส่ให้ทุกคันและทุกหน้า รวมรายงาน EV โดยใช้แผนกที่ผูกกับรถ หากรถยังไม่ระบุแผนกจะเว้นช่อง “จาก” ไว้ ไม่ใช้ข้อความที่เคยพิมพ์เอง</p>
          </fieldset>
          <div className="fleet-export-includes"><p><Icon icon="ph:check-circle" width="19" />เฉพาะรถที่เปิดแสดงและมีการนำออกในเดือนที่เลือก</p><p><Icon icon="ph:check-circle" width="19" />รวมทั้งเซ็นแล้วและยังไม่เซ็น — ไม่เพิ่มลายเซ็นแทน</p><p><Icon icon="ph:lightning" width="19" />รถ EV ที่เข้าเงื่อนไข รวมรายงานใช้งานและรายงานชาร์จ</p></div>
          <p className="fleet-export-note">นับวันนำรถออกตามเวลาไทย รวมคันที่ยังไม่คืน ไม่รวมรถที่มีเฉพาะการชาร์จหรือการซ่อม แยก PDF ตามทะเบียนในโฟลเดอร์ {isLedgerMonth(month) ? archiveMonthName(month) : 'เดือนที่เลือก'} เนื้อหารายงานใช้รายการที่บันทึกครบแล้วตามเดิม</p>
          {busy && <div className="fleet-export-progress" role="status" aria-live="polite"><Icon icon="ph:spinner-gap" width="25" className="fleet-export-spinner" /><div><strong>{progress.phase === 'loading' ? 'กำลังรวบรวมข้อมูล' : progress.phase === 'zipping' ? 'กำลังรวมไฟล์ ZIP' : `${progress.profile === 'compact' ? 'กำลังบีบเอกสาร' : 'จัดรายงาน'} ${progress.completed + 1} / ${progress.total}`}</strong><p>{progress.phase === 'rendering' ? `${progress.plate} · หน้า ${progress.page} / ${progress.pages}` : progress.total ? `${progress.completed} / ${progress.total} คัน` : 'โปรดเปิดหน้านี้ค้างไว้จนไฟล์พร้อม'}</p></div></div>}
          {error && <p className="fleet-export-error" role="alert">{error}</p>}
          {result && <div className="fleet-export-ready" role="status"><Icon icon="ph:check-circle" width="25" /><div><strong>ไฟล์พร้อมดาวน์โหลด</strong><p>{result.cars} คัน · {result.reports} รายงาน · {result.parts.length} ZIP</p>{result.parts.length > 1 && <p>โปรดดาวน์โหลดให้ครบทุกชุด</p>}</div></div>}
          {result ? <div className="space-y-2">{result.parts.map(part => <a key={part.filename} className="fleet-export-primary" href={part.url} download={part.filename}><Icon icon="ph:download-simple" width="21" />{part.filename} · {(part.bytes / 1000000).toFixed(2)} MB</a>)}</div>
            : <button className="fleet-export-primary" type="submit" disabled={busy}><Icon icon="ph:file-zip" width="21" />{busy ? 'กำลังเตรียมเอกสาร…' : 'สร้าง ZIP รายงาน'}</button>}
          {busy && <button type="button" className="fleet-export-cancel" onClick={() => controllerRef.current?.abort()}>ยกเลิกการสร้างไฟล์</button>}
        </form>
        <p className="fleet-export-footer">สร้างไฟล์ในเครื่องนี้ ไม่อัปโหลด PDF หรือ ZIP กลับไปที่ฐานข้อมูล</p>
      </section>
      {renderHost && renderJob && createPortal(<ExportReportPage key={`${renderJob.job.carId}:${renderJob.job.month}:${renderJob.job.type}`} archiveJob={renderJob.job} archivePayload={renderJob.payload} />, renderHost)}
    </div>
  )
}
