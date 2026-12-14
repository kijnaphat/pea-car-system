import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { publicFleet, planQuestion, answerFleet, guideAnswer, searchGuide } from '../lib/fleetAssistant.mjs'
const car=(id,status,other={})=>({id,status,plate_number:'ทด-'+(1000+id),departments:{name:'ทดสอบ'},...other})
const rows=publicFleet({carsDataRaw:[car(1,'available'),car(2,'busy',{fuel_type:'EV'}),car(3,'maintenance'),car(4,'available',{is_visible:false}),car(5,'busy')],activeLogs:[{car_id:2,activity_type:'charge',driver_name:'private',station_name:'private'}]})
test('snapshot matches the dashboard, omits hidden cars and does not retain identifying trip fields',()=>{
  assert.deepEqual(rows.map(c=>c.state),['available','charging','maintenance','unknown'])
  assert.deepEqual(Object.keys(rows[1]).sort(),['dept','ev','plate','state'])
  assert.throws(()=>publicFleet({}))
})
test('separate counts, plate search, follow-up and empty fleet',()=>{
  const initial=planQuestion('รถว่างของแผนกทดสอบกี่คัน')
  assert.match(answerFleet(initial,rows),/พร้อมใช้ แผนก ทดสอบ 1 คัน/)
  assert.match(answerFleet(planQuestion('ขอรายชื่อ',initial),rows),/ทด-1001/)
  assert.match(answerFleet(planQuestion('รถ EV กำลังชาร์จกี่คัน'),rows),/กำลังชาร์จ 1 คัน/)
  assert.match(answerFleet(planQuestion('รถ 1003'),rows),/กำลังซ่อม/)
  assert.match(answerFleet(initial,[]),/ไม่พบ|ระบุชื่อ/)
})
test('restricts cross-branch, private and historical requests; returns the matching guide, not fake live numbers',()=>{
  for (const [branch,other] of [['ท่ามะกา','กำแพงแสน'],['กำแพงแสน','ท่ามะกา']]) assert.equal(planQuestion('รถว่างของ'+other,null,branch).kind,'fixed')
  for(const q of ['เมื่อวานใช้กี่เที่ยว','ขอรหัสผ่าน','ใครขับรถ']) assert.equal(planQuestion(q).kind,'fixed')
  for(const [q,re] of [['ดาวน์โหลด ZIP ทุกคันอย่างไร',/ZIP/],['ชาร์จ EV ระหว่างภารกิจอย่างไร',/แวะชาร์จ/],['ตั้งค่า discord',/Discord/],['เบิกรถยังไง',/สแกน/]]) {
    assert.equal(planQuestion(q).kind,'guide');assert.match(searchGuide(q)[0].title,re)
  }
  assert.match(guideAnswer(searchGuide('asdfghjkl')),/ยังไม่มีข้อมูลยืนยัน/)
})
test('local worker pins its weights and never calls a remote completion API',()=>{
  const src=readFileSync(new URL('../public/fizz-ask-worker.js',import.meta.url),'utf8')
  assert.equal((src.match(/': '[0-9a-f]{40}'/g)||[]).length,4)
  assert.doesNotMatch(src,/apiKey|\/api\/chat|fetch\(/)
})
