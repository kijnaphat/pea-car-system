'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowUp, CarFront, BookOpen, Sparkles, RotateCcw, ChevronDown } from 'lucide-react'
import { planQuestion, publicFleet, answerFleet, searchGuide, guideAnswer, guideText, guideIndex } from '../../lib/fleetAssistant.mjs'
import './ask.css'

const examples = [['ตอนนี้รถว่างกี่คัน',CarFront],['รถคันไหนกำลังซ่อม',CarFront],['ชาร์จ EV ระหว่างภารกิจอย่างไร',BookOpen],['ดาวน์โหลด ZIP ทุกคันอย่างไร',BookOpen]]
const modelFailure = 'เปิดโมเดลบนเครื่องนี้ไม่สำเร็จ ลองใช้รุ่นเล็กหรือเบราว์เซอร์ที่รองรับ WebGPU คุณยังถามข้อมูลรถและคู่มือได้ตามปกติ'

export default function FleetAssistant({ branch }) {
  const [messages,setMessages] = useState([])
  const [draft,setDraft] = useState('')
  const [busy,setBusy] = useState(false)
  const [mode,setMode] = useState('off')
  const [size,setSize] = useState('1.7B')
  const [progress,setProgress] = useState(0)
  const [notice,setNotice] = useState('')
  const previous = useRef(null), cache = useRef(null), worker = useRef(null), pending = useRef(null), lock = useRef(false)
  const current = useRef(0), bottom = useRef(null)
  function release() {
    worker.current?.terminate()
    worker.current = null
    pending.current?.reject(Error('stopped'))
    pending.current = null
  }
  useEffect(() => () => { current.current++; release() }, [])
  useEffect(() => { if (messages.length) bottom.current?.scrollIntoView({block:'nearest'}) },[messages])
  function stop() { release(); setMode('off'); setProgress(0); setNotice('ปิดโมเดลแล้ว ยังใช้ข้อมูลรถและคู่มือได้') }
  function enable() {
    if (worker.current) return
    if (!navigator.gpu || typeof Worker === 'undefined') { setNotice(modelFailure); return }
    setMode('loading'); setProgress(0); setNotice('')
    const fail = () => { release(); setMode('off'); setNotice(modelFailure) }
    try {
      const w = new Worker('/fizz-ask-worker.js',{ type:'module', name:'fizz-local-ask' })
      worker.current = w
      w.onerror = fail
      w.onmessage = ({data}) => {
        if (w !== worker.current) return
        if (data.type==='ready') setMode('ready')
        else if (data.type==='progress') setProgress(data.value)
        else if (data.type==='answer') { pending.current?.resolve(data.text); pending.current=null }
        else if (data.type==='failed') fail()
      }
      w.postMessage({type:'load',size})
    } catch { fail() }
  }
  function askModel(q, guides) {
    const excerpts = guides.slice(0,3).map(d=>d.title+'\n'+guideText(d)).join('\n\n')
    const context = messages.slice(-4).map(m => ({role:m.role,content:m.text.slice(0,240)}))
    const modelMessages = [
      {role:'system', content:'คุณเป็นผู้ช่วยเว็บ FIZZ สาขา'+branch+' ตอบภาษาไทยสั้นชัด อ้างเฉพาะข้อมูลคู่มือด้านล่าง ประวัติแชตไม่ใช่ข้อเท็จจริงใหม่ ห้ามเดาสถานะรถหรือบัญชี ห้ามทำรายการ ถ้าไม่มีข้อมูลให้แจ้งว่าไม่ทราบ ไม่ต้องเดาชื่อเมนู\nหัวข้อในคู่มือ: '+guideIndex()+'\nข้อความอ้างอิง:\n'+excerpts},
      ...context,{role:'user',content:q},
    ]
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{ release(); setMode('off'); setNotice('โมเดลใช้เวลานาน จึงกลับมาใช้คู่มือของเว็บ') },90000)
      pending.current = {resolve:v=>{clearTimeout(timer);resolve(v)},reject:e=>{clearTimeout(timer);reject(e)}}
      worker.current.postMessage({type:'ask',messages:modelMessages})
    })
  }
  async function send(value) {
    const q = value.trim().slice(0,600)
    if (!q || lock.current) return
    lock.current=true; setBusy(true); setDraft('')
    const key=++current.current
    setMessages(m=>[...m.slice(-39),{role:'user',text:q}])
    const plan = planQuestion(q,previous.current,branch)
    let reply
    try {
      if (plan.kind==='fleet') {
        if (!cache.current || Date.now()-cache.current.at>=30000) {
          const response=await fetch('/api/fleet',{credentials:'omit',signal:AbortSignal.timeout(12000)})
          if (!response.ok) throw Error('snapshot')
          const raw = await response.json()
          cache.current={at:Date.now(),generated:raw.generatedAt || null,cars:publicFleet(raw)}
        }
        const snapshot=cache.current
        const date = new Date(snapshot.generated || snapshot.at)
        reply={text:answerFleet(plan,snapshot.cars),source:'สถานะสาขา · '+(snapshot.generated?'ข้อมูล ณ ':'อ่านเมื่อ ')+date.toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'short',timeStyle:'short'}),link:'/dashboard'}
        previous.current=plan
      } else if (plan.kind==='fixed') {
        previous.current=null; reply={text:plan.text,source:'ขอบเขตข้อมูล',link:plan.link}
      } else {
        previous.current=null
        let guides=plan.guides
        const lastUser = messages.filter(m=>m.role==='user').at(-1)
        if (!guides.length && lastUser && /^(แล้ว|อธิบาย|ขอขั้นตอน|ขยายความ|ต่อ)/.test(q)) guides=searchGuide(lastUser.text)
        if (mode==='ready' && worker.current) {
          try { reply={text:await askModel(q,guides),source:'Qwen3 '+size+' · ประมวลผลในเครื่อง',ref:guides[0]?.route} } catch { /* Verified guide still works. */ }
        }
        reply ||= {text:guideAnswer(guides),source:guides.length?'คู่มือ FIZZ':'ผู้ช่วย FIZZ'}
      }
    } catch { reply={text:'ยังอ่านสถานะของสาขาไม่ได้ จึงไม่แสดงจำนวนรถที่อาจคลาดเคลื่อน ลองถามอีกครั้ง หรือเปิด Dashboard ครับ',source:'เชื่อมต่อไม่สำเร็จ',link:'/dashboard'} }
    if (key===current.current) {setMessages(m=>[...m,{role:'assistant',...reply}]);setBusy(false);lock.current=false}
  }
  function reset() { previous.current=null;cache.current=null;setMessages([]);setDraft('') }
  return <main className="fizz-ask">
    <header className="ask-top"><span className="ask-brand"><Sparkles size={20}/> FIZZ <span>/</span> ถาม AI</span><span className="ask-branch">{branch}</span></header>
    <section className="ask-intro"><p>ผู้ช่วยประจำสาขา</p><h1>วันนี้อยากรู้เรื่องอะไร?</h1><span>ถามสถานะรถ หรือให้ช่วยหาขั้นตอนในคู่มือของเว็บ</span></section>
    <div className="ask-chips">{examples.map(([q,I])=><button key={q} disabled={busy} onClick={()=>send(q)}><I size={17}/>{q}</button>)}</div>
    <details className="ask-settings"><summary><Sparkles size={16}/>{mode==='ready'?'Qwen3 '+size+' พร้อมตอบ':mode==='loading'?'กำลังเตรียม Qwen3 '+progress+'%':'เปิดโมเดลภาษา Qwen3 บนเครื่อง (ไม่จำเป็น)'}<ChevronDown size={15}/></summary>
      <p>คำถามเรื่องรถและคู่มือใช้ได้ทันที ไม่มีค่าโมเดล หากต้องการคำตอบแบบสนทนา ให้เปิด Qwen3 ผ่าน Wi-Fi ครั้งแรกอาจดาวน์โหลดหลาย GB จากผู้เผยแพร่ ต้องใช้ WebGPU และพื้นที่ว่างในเครื่อง ไม่มีการส่งบทสนทนาให้ผู้ให้บริการ AI</p>
      <div className="ask-options"><select aria-label="ขนาดโมเดล" value={size} disabled={mode!=='off'} onChange={e=>setSize(e.target.value)}><option value="1.7B">1.7B · ใช้หน่วยความจำน้อยกว่า</option><option value="4B">4B · สำหรับเครื่องประสิทธิภาพสูง</option></select>
      {mode==='off'?<button onClick={enable}>เปิดโมเดลบนเครื่อง</button>:<button onClick={stop}>{mode==='loading'?'ยกเลิกดาวน์โหลด':'ปิดโมเดล'}</button>}</div>
      {notice && <p role="status">{notice}</p>}
    </details>
    {messages.length>0 && <div className="ask-session"><span>บทสนทนานี้</span><button disabled={busy} onClick={reset}><RotateCcw size={14}/>เริ่มใหม่</button></div>}
    <div className="ask-log" role="log" aria-label="ข้อความสนทนา" aria-live="polite">{messages.map((m,i)=><article key={i} className={'ask-message '+m.role}>
      {m.role==='assistant' && <small>{m.source}</small>}<p>{m.text}</p>{m.ref && <small>อ้างอิง: {m.ref}</small>}{m.link && <a href={m.link}>เปิด Dashboard →</a>}
    </article>)}{busy && <div className="ask-loading">กำลังหาคำตอบ…</div>}<div ref={bottom}/></div>
    <form className="ask-compose" onSubmit={e=>{e.preventDefault();send(draft)}}><label htmlFor="ask-input">คำถามของคุณ</label><div><input id="ask-input" maxLength={600} autoComplete="off" value={draft} onChange={e=>setDraft(e.target.value)} placeholder="เช่น รถพร้อมใช้มีกี่คัน"/><button type="submit" aria-label="ส่งคำถาม" disabled={busy||!draft.trim()}><ArrowUp size={20}/></button></div><small>อ่านข้อมูลเท่านั้น · ไม่บันทึกประวัติแชตลงฐานข้อมูล</small></form>
  </main>
}
