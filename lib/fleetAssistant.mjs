import guide from './ask-guide.json' with { type: 'json' }
import { isChargeTrip } from './tripActivity.js'

const clean = s => String(s ?? '').normalize('NFC').toLowerCase().replace(/[๐-๙]/g,c=>String(c.charCodeAt(0)-0x0e50)).replaceAll('เเ', 'แ').replace(/\s+/g, ' ').trim()
const compact = s => clean(s).replace(/[^\p{L}\p{M}\p{N}]/gu, '')
const segment = new Intl.Segmenter('th', { granularity: 'word' })
const stop = new Set('ที่ ได้ ก็ และ จะ การ ให้ มี ของ ไหม ครับ ค่ะ ยังไง อย่างไร ต้อง รถ ทำ แล้ว หรือ ใน แบบ ยัง ไป ให้ หน่อย รายการ ระบบ ดู เว็บ เข้า ไม่ ไม่ได้ เปิด ไป อะไร กับ ก่อน ช่วย ถาม อย่าง จาก'.split(' '))
const tokens = s => new Set(Array.from(segment.segment(clean(s))).filter(t => t.isWordLike && !stop.has(t.segment)).map(t => t.segment))
const aliases = [
  'ค้นหารถ พร้อมใช้งาน หน้าหลัก ทะเบียน', 'เบิกรถ เอารถออก QR คิวอาร์ รหัสพนักงาน', 'นำรถออก จองรถ ออกงาน เลขไมล์ต้น สถานที่',
  'คืนรถ เติมน้ำมัน ลิตร ไมล์กลับ', 'รถไฟฟ้า EV ชาร์จ แบต สถานี', 'ระหว่างภารกิจ ยังไม่คืน แวะชาร์จ ชาร์จระหว่างทาง',
  'แจ้งซ่อม ส่งซ่อม รถเสีย', 'ซ่อมเสร็จ รับรถจากซ่อม', 'รายงานรายเดือน รายงานรถไฟฟ้า เอกสาร',
  'เซ็น ลายเซ็น พิมพ์ ลงนาม ยพ6', 'สมุดซ่อม ซ่อมซ้ำ', 'dashboard แดชบอร์ด ดิจิทัลทวิน แผนที่',
  'แอดมิน ล็อกอิน login เข้าสู่ระบบ', 'บุคลากร เพิ่มคน พนักงาน แผนก', 'ประเภทงาน พื้นที่งาน',
  'เพิ่มรถ ซ่อนรถ เปิดแสดงรถ', 'พิมพ์ป้าย คิวอาร์ QR code', 'ผิดปกติ เลขไมล์ผิด', 'แก้ไขไมล์ เลขไมค์ น้ำมันผิด',
  'วางบิล บิลค้าง', 'สมุดคุมงานซ่อม ค่าซ่อม ย้อนหลัง', 'สถานะเอกสารซ่อม รับเงินแล้ว บัญชี',
  'zip ซิป ดาวน์โหลดทุกคัน รวมรายงาน', 'discord ดิสคอร์ด webhook เว็บฮุก แจ้งเตือน ห้อง'
]
const docs = guide.map((d, i) => ({ ...d, titleWords: tokens(d.title + ' ' + aliases[i]), words: tokens([d.route, ...d.steps, d.note].join(' ')) }))
export function searchGuide(question) {
  const query = tokens(question)
  return docs.map(d => ({ d, score: [...query].reduce((n, w) => n + (d.titleWords.has(w) ? 5 : d.words.has(w) ? 1 : 0), 0) }))
    .sort((a,b) => b.score - a.score).filter(x => x.score >= 4).slice(0, 4).map(x => x.d)
}
export const guideText = d => d.route + '\n' + d.steps.map((s,i) => (i+1) + '. ' + s).join('\n') + '\n' + d.note
export const guideIndex = () => guide.map(d => d.title).join(' · ')
const states = { available:'พร้อมใช้', busy:'กำลังใช้งาน', charging:'กำลังชาร์จ', maintenance:'กำลังซ่อม', unknown:'รอตรวจสอบ' }
export function publicFleet(raw) {
  if (!Array.isArray(raw?.carsDataRaw) || !Array.isArray(raw?.activeLogs)) throw Error('snapshot')
  const active = new Map(raw.activeLogs.map(t => [String(t.car_id), t]))
  return raw.carsDataRaw.filter(c => c.is_visible !== false).map(c => {
    const t = active.get(String(c.id))
    const state = c.status === 'busy' ? (!t ? 'unknown' : isChargeTrip(t,c) ? 'charging' : 'busy') :
      ['available','maintenance'].includes(c.status) ? c.status : 'unknown'
    return { plate: String(c.plate_number || 'ไม่ระบุทะเบียน'), dept: String(c.departments?.name || ''), ev: clean(c.fuel_type) === 'ev', state }
  })
}
const number = /[0-9๐-๙]{3,4}/
const how = /ยังไง|อย่างไร|วิธี|ขั้นตอน|ตรงไหน|กดไหน|ทำไง|ใช้งานเว็บ|สอน|คู่มือ|ตั้งค่า|บันทึก|แจ้งซ่อม|สมุด|พิมพ์|ดาวน์โหลด|แก้ไข|ลงชื่อ|เอกสาร|ยพ\.?\s*6|ทำไม|ต้องทำ|ชาร์จระหว่าง|แวะชาร์จ/
const past = /เมื่อวาน|ย้อนหลัง|สัปดาห์|อาทิตย์ที่แล้ว|เดือน(นี้|ก่อน|ที่แล้ว)|ปีที่แล้ว|วันนี้.*(กี่เที่ยว|ออกไป|คืนไป)|กี่เที่ยว|ออกวันนี้|ใช้ไปวันนี้|ออก.*วันนี้|วันนี้.*ออก|เกิน\s*12|ใช้มากที่สุด|สถิติ/
const privateQ = /รหัสผ่าน|ขอ.*(รหัสพนักงาน|เบอร์โทร|webhook|เว็บฮุก)|api.?key|token|โทเคน|ใคร(?:ขับ|ใช้|ยืม)|ชื่อคนขับ|ใครเป็นคนขับ|เบอร์โทร/
const statusFilter = q => /ไม่ว่าง|ใช้งานอยู่|กำลังใช้งาน|กำลังวิ่ง|รถออก|ไม่คืน|ยังไม่คืน|ถูกใช้งาน/.test(q) ? 'busy' :
  /ว่าง|พร้อมใช้|พร้อมออก|พร้อมวิ่ง/.test(q) ? 'available' : /ซ่อม/.test(q) ? 'maintenance' : /ชาร์จ|ชาจ/.test(q) ? 'charging' : ''
const unknown = 'ยังไม่มีข้อมูลยืนยันเรื่องนี้ครับ ลองระบุชื่อเมนู ทะเบียน หรือสิ่งที่อยากทำ เช่น “ดาวน์โหลด ZIP ทุกคันอย่างไร”'
export function planQuestion(input, previous = null, branch = '') {
  const q = clean(input)
  const other = branch === 'ท่ามะกา' ? 'กำแพงแสน' : 'ท่ามะกา'
  if (branch && q.includes(other)) return {kind:'fixed', text:'แชตนี้แสดงเฉพาะข้อมูลสาขา' + branch + ' หากต้องการดูสาขาอื่น ให้เปิดเว็บของสาขานั้นครับ'}
  if (privateQ.test(q)) return {kind:'fixed',text:'แชตนี้ไม่แสดงข้อมูลบุคคล รหัส หรือ Webhook ครับ หากต้องจัดการข้อมูล ให้ใช้เมนูที่ได้รับสิทธิ์โดยตรง'}
  const guides = searchGuide(q)
  if (how.test(q) || /discord|webhook|zip|ล็อกอิน/i.test(q)) return { kind:'guide', guides }
  if (past.test(q)) return {kind:'fixed',text:'ข้อมูลในแชตเป็นสถานะปัจจุบัน ไม่ใช่ยอดย้อนหลังครับ ดูรายละเอียดตามเดือนที่หน้ารายงานประจำรถ หรือเลือกดูย้อนหลังใน Dashboard',link:'/dashboard'}
  const part = q.match(number)?.[0]
  const state = statusFilter(q)
  const follow = previous && /^(แล้ว|ขอรายชื่อ|มีคันไหน|ทะเบียนอะไร|คันไหนบ้าง|ขอดู|ทั้งหมดล่ะ)/.test(q)
  if (part || state || /สถานะ|กี่คัน|จำนวนรถ|ทั้งหมดกี่|ภาพรวม|สรุปรถ|รายชื่อรถ|รถทั้งหมด|รถไฟฟ้า|\bev\b/i.test(q) || follow) {
    return {kind:'fleet', state: state || (follow ? previous.state : ''), ev: /ไฟฟ้า|\bev\b/i.test(q) || Boolean(follow && previous.ev),
      part: part || (follow ? previous.part : ''), query:follow ? previous.query+' '+q : q, list:Boolean(part || /ทะเบียน|รายชื่อ|คันไหน|คันใด|มีอะไร|กำลังซ่อมบ้าง|มีรถอะไร|อะไรบ้าง/.test(q)) }
  }
  return {kind:'guide',guides}
}
export function answerFleet(p, cars) {
  const dept = [...new Set(cars.map(c=>c.dept).filter(Boolean))].find(d=>compact(p.query).includes(compact(d)))
  if (!dept && /แผนก|หน่วยงาน/.test(p.query)) return 'กรุณาระบุชื่อย่อแผนกตามหน้าหลัก เช่น “รถว่างของ ผบส. มีกี่คัน”'
  const rows = cars.filter(c=>(!dept||c.dept===dept) && (!p.ev||c.ev) && (!p.state||c.state===p.state) && (!p.part||compact(c.plate).includes(p.part)))
  const subject = [p.ev?'รถ EV':'รถ',p.state?states[p.state]:'',dept?'แผนก '+dept:'',p.part?'ทะเบียนที่มี '+p.part:''].filter(Boolean).join(' ')
  if (!rows.length) return 'ไม่พบ'+subject+' ในรายการรถที่เปิดแสดงของสาขานี้'
  const detail = p.list ? rows.map(c => '• '+c.plate+' · '+states[c.state]+(c.dept?' · '+c.dept:'')).join('\n') :
    !p.state ? Object.entries(states).map(([k,v]) => v+' '+rows.filter(c=>c.state===k).length+' คัน').join(' · ') : 'พิมพ์ “ขอรายชื่อ” เพื่อดูทะเบียนได้ครับ'
  return subject+' '+rows.length+' คัน\n'+detail
}
export function guideAnswer(guides) { return guides.length ? guides[0].title+'\n'+guideText(guides[0]) : unknown }
