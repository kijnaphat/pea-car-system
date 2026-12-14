'use client'

import { useEffect, useRef, useState } from 'react'
import AskStudio from './AskStudio'
import { planQuestion, publicFleet, answerFleet, searchGuide, guideAnswer, guideText, guideIndex } from '../../lib/fleetAssistant.mjs'
import './ask.css'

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
  const current = useRef(0)
  const request = useRef(null)
  function release() {
    worker.current?.terminate()
    worker.current = null
    pending.current?.reject(Error('stopped'))
    pending.current = null
  }
  useEffect(() => () => { current.current++; request.current?.abort(); release() }, [])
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
    const controller=new AbortController()
    request.current=controller
    setMessages(m=>[...m.slice(-39),{role:'user',text:q}])
    const plan = planQuestion(q,previous.current,branch)
    let reply
    try {
      if (plan.kind==='fleet') {
        if (!cache.current || Date.now()-cache.current.at>=30000) {
          const timeout=setTimeout(()=>controller.abort(),12000)
          let raw
          try {
            const response=await fetch('/api/fleet',{credentials:'omit',signal:controller.signal})
            if (!response.ok) throw Error('snapshot')
            raw=await response.json()
          } finally {clearTimeout(timeout)}
          if (key!==current.current) return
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
    if (key===current.current) {request.current=null;setMessages(m=>[...m,{role:'assistant',...reply}]);setBusy(false);lock.current=false}
  }
  function cancel() {
    if (!lock.current) return
    ++current.current;request.current?.abort();request.current=null
    if (pending.current) stop()
    setMessages(m=>[...m,{role:'assistant',text:'หยุดตอบแล้วครับ',source:'FIZZ AI'}])
    lock.current=false;setBusy(false)
  }
  function reset() { previous.current=null;cache.current=null;setMessages([]);setDraft('') }
  return <AskStudio {...{branch,messages,draft,setDraft,busy,send,reset,mode,size,setSize,progress,notice,enable,stop,cancel}} />
}
