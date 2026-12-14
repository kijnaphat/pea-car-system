'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, Menu, Plus, Send, Settings2, X } from 'lucide-react'
import { Face, Flourish, Mark, StickerSheet } from './AskArtwork'

const cards = [
  {q:'ตอนนี้รถว่างกี่คัน',type:'สถานะรถ',color:'lime'},
  {q:'ชาร์จ EV ระหว่างภารกิจอย่างไร',type:'คู่มือ EV',color:'aqua'},
  {q:'รถคันไหนกำลังซ่อม',type:'งานซ่อม',color:'peach'},
  {q:'ดาวน์โหลด ZIP ทุกคันอย่างไร',type:'รายงาน',color:'lilac'}
]
const noopSubscribe = () => () => {}
function seenIntro() { try { return sessionStorage.getItem('fizz:ask:intro:v1') === '1' } catch { return false } }
function Pill({children,onClick}) { return <button type="button" className="fa-cta" onClick={onClick}>{children}<span><ArrowRight size={23}/></span></button> }

export default function AskStudio({branch,messages,draft,setDraft,busy,send,reset,mode,size,setSize,progress,notice,enable,stop,cancel}) {
  const seen = useSyncExternalStore(noopSubscribe,seenIntro,()=>false)
  const [view,setView] = useState(null)
  const screen = view || (seen?'hub':'welcome')
  const [panel,setPanel] = useState('')
  const [expanded,setExpanded] = useState(false)
  const [recent,setRecent] = useState([])
  const heading=useRef(null),input=useRef(null),log=useRef(null),trigger=useRef(null),panelClose=useRef(null)
  const ready = mode==='ready'
  function openScreen(to) {setPanel('');setView(to); if(to!=='welcome')try{sessionStorage.setItem('fizz:ask:intro:v1','1')}catch{/* private mode */} }
  function toggle(which,e) {trigger.current=e.currentTarget;setPanel(p=>p===which?'':which)}
  function closePanel() {setPanel('');trigger.current?.focus()}
  useEffect(()=>{if(panel)panelClose.current?.focus()},[panel])
  useEffect(()=>{if(view){heading.current?.focus({preventScroll:true}); window.scrollTo(0,0)}},[view])
  useEffect(()=>{if(screen==='chat'&&log.current)log.current.scrollTop=log.current.scrollHeight},[messages,busy,screen])
  function submit(q) {
    q=q.trim()
    if(!q || busy)return
    setRecent(old=>[q,...old.filter(x=>x!==q)].slice(0,8))
    openScreen('chat');send(q)
  }
  function newChat() {if(busy)return;reset();openScreen('chat');requestAnimationFrame(()=>input.current?.focus({preventScroll:true}))}
  const title = messages.find(m=>m.role==='user')?.text || 'บทสนทนาใหม่'
  const titleProps = {tabIndex:-1,ref:heading}
  const topics = recent.length ? recent : ['รถพร้อมใช้','การคืนรถ','รายงาน ZIP','ชาร์จ EV']
  const topicQuestions = ['ตอนนี้รถว่างกี่คัน','คืนรถอย่างไร','ดาวน์โหลด ZIP ทุกคันอย่างไร','ชาร์จ EV ระหว่างภารกิจอย่างไร']
  const button=(name,icon,onClick,extra={})=><button type="button" className="fa-round" aria-label={name} title={name} onClick={onClick} {...extra}>{icon}</button>
  return <main className={'fizz-ask fa-'+screen} data-ask-design="sticker-studio">
    <div className="fa-canvas">
    {screen==='welcome'?<section className="fa-welcome-body">
      <Mark/><div className="fa-hello"><h1 {...titleProps}>เรื่องรถของสาขา<br/>ถาม <em>FIZZ AI</em><br/>ได้เลย<span className="fa-spark" aria-hidden="true">✧</span></h1><p>ผู้ช่วยเรื่องรถและคู่มือการใช้งาน · {branch}</p></div>
      <StickerSheet/><div className="fa-welcome-action"><Pill onClick={()=>openScreen('hub')}>เริ่มคุยกันเลย</Pill></div>
    </section>:<>
      <header className="fa-bar">
        {screen==='hub'?button('เมนูผู้ช่วย',<Menu size={21}/>,e=>toggle('menu',e),{'aria-expanded':panel==='menu'}):button('กลับหน้าผู้ช่วย',<ArrowLeft size={21}/>,()=>openScreen('hub'))}
        {screen==='hub'?<Mark/>:<button className="fa-model-label" onClick={e=>toggle('settings',e)} aria-expanded={panel==='settings'}>{ready?'Qwen3 '+size:'FIZZ AI'} <ChevronDown size={16}/></button>}
        {screen==='hub'?<span title={'สาขา'+branch}><Face user/></span>:button('ตั้งค่าผู้ช่วย',<Settings2 size={19}/>,e=>toggle('settings',e),{'aria-expanded':panel==='settings'})}
      </header>
      {panel && <section className="fa-panel" aria-label={panel==='settings'?'ตั้งค่าโมเดล':'ตัวเลือกผู้ช่วย'} onKeyDown={e=>{if(e.key==='Escape')closePanel()}}>
        <header><strong>{panel==='settings'?'โมเดลบนเครื่อง':panel==='menu'?'เมนูผู้ช่วย':'เลือกคำถาม'}</strong><button ref={panelClose} onClick={closePanel} aria-label="ปิดตัวเลือก"><X size={17}/></button></header>
        {panel==='menu'?<div className="fa-panel-actions"><button onClick={()=>setPanel('settings')}>ตั้งค่าโมเดล Qwen3</button><button onClick={()=>openScreen('welcome')}>ดูหน้าแนะนำ</button>{messages.length>0&&<button onClick={()=>openScreen('chat')}>กลับไปบทสนทนาล่าสุด</button>}</div>
        :panel==='settings'?<><p>ถามสถานะรถและคู่มือได้ทันทีโดยไม่ต้องโหลดโมเดล หากต้องการคุยกับ Qwen3 เครื่องต้องรองรับ WebGPU แนะนำ Wi-Fi เพราะครั้งแรกอาจดาวน์โหลดหลาย GB บทสนทนาไม่ถูกส่งไปยังผู้ให้บริการ AI</p><div className="fa-panel-actions"><select aria-label="ขนาดโมเดล" value={size} disabled={mode!=='off'} onChange={e=>setSize(e.target.value)}><option value="1.7B">1.7B · รุ่นเล็ก</option><option value="4B">4B · เครื่องประสิทธิภาพสูง</option></select>{mode==='off'?<button onClick={enable}>เปิดโมเดลบนเครื่อง</button>:<button onClick={stop}>{ready?'ปิดโมเดล':'ยกเลิกดาวน์โหลด'}</button>}</div><p role="status">{mode==='loading'?'กำลังเตรียมโมเดล '+progress+'%':ready?'โมเดลพร้อมตอบแล้ว':notice}</p></>
        :<div className="fa-panel-actions">{cards.map(c=><button key={c.q} disabled={busy} onClick={()=>submit(c.q)}>{c.q}</button>)}</div>}
      </section>}
      {screen==='hub'?<div className="fa-hub-body">
        <div className="fa-hub-intro"><p className="fa-kicker">ผู้ช่วยประจำสาขา · {branch}</p><h1 {...titleProps}>วันนี้ให้ช่วย<br/>เรื่องอะไรดี?</h1>
        <Pill onClick={busy?()=>openScreen('chat'):newChat}>{busy?'กลับไปดูคำตอบ':'เริ่มแชตใหม่'}</Pill></div>
        <section className="fa-topic-section"><div className="fa-section-title"><h2>{recent.length?'คำถามล่าสุด':'ลองถามเรื่องเหล่านี้'}</h2>{messages.length>0&&<button onClick={()=>openScreen('chat')}>คุยต่อ <ArrowRight size={13}/></button>}</div>
        <div className="fa-chips">{topics.map((q,i)=><button key={q} disabled={busy} onClick={()=>submit(recent.length?q:topicQuestions[i])}>{q}</button>)}</div></section>
        <section className="fa-suggestions"><div className="fa-section-title"><h2>คำถามแนะนำ</h2><button onClick={()=>setExpanded(!expanded)} aria-expanded={expanded}>{expanded?'แสดงน้อยลง':'ดูทั้งหมด'}</button></div>
          <div className="fa-grid">{cards.slice(0,expanded?4:2).map((c,i)=><button className={'fa-card '+c.color} key={c.q} disabled={busy} onClick={()=>submit(c.q)} aria-label={c.q}>
            <strong>{c.q}</strong><small>{c.type}</small><Flourish flower={i%2===1}/><span>ใช้คำถามนี้ <ArrowRight size={13}/></span>
          </button>)}</div></section>
      </div>:<>
        <div className="fa-chat-intro"><p className="fa-kicker">{branch} · {ready?'โมเดลบนเครื่อง':'ข้อมูลรถและคู่มือ'}</p><h1 {...titleProps} title={title}>{title}</h1></div>
        <section ref={log} className="fa-chat-log" role="log" aria-label="ข้อความสนทนา" aria-live="polite">
          {!messages.length && <article className="fa-row assistant"><Face/><div className="fa-bubble"><p>สวัสดีครับ อยากทราบสถานะรถ หรือให้ช่วยหาวิธีใช้งานส่วนไหนของเว็บ?</p></div></article>}
          {messages.map((m,i)=><article className={'fa-row '+m.role} key={i}><Face user={m.role==='user'}/><div className="fa-bubble"><p>{m.text}</p>{m.source&&<small>{m.source}</small>}{m.ref&&<small>อ้างอิง: {m.ref}</small>}{m.link&&<a href={m.link}>เปิด Dashboard <ArrowRight size={14}/></a>}</div></article>)}
          {busy&&<div className="fa-row assistant"><Face/><span className="fa-dots" role="status" aria-label="กำลังหาคำตอบ"><i/><i/><i/></span></div>}
        </section>
        <div className="fa-input-area">{busy&&<button className="fa-stop" onClick={cancel}><X size={15}/>หยุดตอบ</button>}
        <form className="fa-compose" onSubmit={e=>{e.preventDefault();submit(draft)}}><div>{button('เลือกคำถามแนะนำ',<Plus size={20}/>,e=>toggle('prompts',e),{'aria-expanded':panel==='prompts'})}
        <input ref={input} aria-label="คำถามของคุณ" maxLength={600} autoComplete="off" value={draft} onChange={e=>setDraft(e.target.value)} placeholder="พิมพ์คำถามของคุณ…"/></div><button type="submit" aria-label="ส่งคำถาม" disabled={busy||!draft.trim()}><Send size={21}/></button></form></div>
      </>}
    </>}
    </div>
  </main>
}
