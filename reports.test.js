import test from 'node:test'
import assert from 'node:assert/strict'
import { BlobsServer } from '@netlify/blobs/server'
import { dashboard } from './netlify/lib/accounts.mjs'
import { passwordHash } from './netlify/lib/auth.mjs'
import { dailyReport, reportText, reportAction } from './netlify/lib/reports.mjs'
import { today } from './src/today.js'

test('Karachi day, durable school data, admin-only settings and once-daily reporting',async t=>{
  const token=crypto.randomUUID()
  const server=new BlobsServer({directory:'node_modules/.cache/test-reports',token})
  const {port}=await server.start()
  t.after(()=>server.stop())
  const options={token,siteID:crypto.randomUUID(),apiURL:'http://localhost:'+port}
  const json=JSON.stringify([{username:'principal',role:'admin',hash:await passwordHash(crypto.randomUUID())},
    {username:'teacher',role:'teacher',teacherId:'teacher-1',hash:await passwordHash(crypto.randomUUID())}])
  const open=()=>dashboard(json,token,options)()
  const {auth,handle}=await open()
  const [admin,teacher]=auth.accounts
  for(const action of ['saveReport','reportSettings','testReport']){
    await assert.rejects(handle({action},teacher),{status:403})
  }
  const day=today()
  const entry={action:'record',kind:'Attendance',student:'2',date:day,value:'Absent'}
  const first=await handle(entry,admin)
  const cold=await open()
  assert.equal((await cold.handle({action:'view'},admin)).records[0].value,'Absent')
  await assert.rejects(cold.handle(entry,admin),{status:409})
  const prior={...entry,student:'1',date:'2020-01-02'}
  const saves=await Promise.allSettled([cold.handle(prior,admin),handle(prior,admin)])
  assert.equal(saves.filter(s=>s.status==='fulfilled').length,1)
  await handle({...entry,kind:'Performance',value:'88%'},admin)
  await handle({...entry,kind:'Performance',date:'2020-01-02',value:'OLD'},admin)
  const state=await handle({action:'view'},admin)
  assert.equal(state.records.length,4)
  state.students[1].admission={cnic:'private-id',password:'private-value'}
  const text=reportText(state,day)
  assert.match(text,/Ali Ahmed.*Absent/)
  assert.match(text,/88%/)
  assert.doesNotMatch(text,/private|OLD|Ayesha|2020-01-02/)
  assert.ok(first.records.length)
  const now=new Date('2031-01-01T19:00:00Z')
  assert.equal(today(now),'2031-01-02')
  await handle({action:'saveReport',email:'admin@example.test',time:'00:01',enabled:true},admin)
  const sent=[]
  process.env.RESEND_API_KEY='mock'
  process.env.REPORT_FROM_EMAIL='reports@example.test'
  const mock=async(url,req)=>{
    sent.push(req)
    return Response.json({id:'mock'})
  }
  await reportAction({action:'testReport'},options,mock)
  const preview = JSON.parse(sent.pop().body)
  assert.deepEqual(preview.to,['admin@example.test'])
  assert.doesNotMatch(preview.text,/Ali Ahmed|Ayesha|88%/)
  await assert.rejects(reportAction({action:'testReport'},options,async()=>new Response(null,{status:403})),{status:502})
  await dailyReport(now,options,mock)
  assert.equal(sent.length,0)
  now.setMinutes(now.getMinutes()+1)
  await Promise.all([dailyReport(now,options,mock),dailyReport(now,options,mock)])
  await dailyReport(new Date(+now+3600000),options,mock)
  assert.equal(sent.length,1)
  assert.equal(sent[0].headers['Idempotency-Key'],'ziqra-2031-01-02')
  assert.doesNotMatch(sent[0].body,/88%|Absent|OLD/)
})
