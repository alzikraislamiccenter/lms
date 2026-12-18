import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { passwordHash, verifyPassword, issueCookie, verifyCookie } from './server/auth.mjs'
import { bootstrapSuperAdmin } from './server/bootstrap.mjs'
import { schoolAction } from './server/school.mjs'
import { accountService } from './server/accounts.mjs'
import { reportAction, dailyReport } from './server/reports.mjs'
import { createApi } from './server/api.mjs'
import { emptySchool } from './demo-api.js'
import { readFile } from 'node:fs/promises'
import reportHandler from './api/daily-report.mjs'

function registrationDb(initialAccounts=[]) {
  const school=emptySchool()
  school.students.push({id:'1',name:'Real Child',history:[],enrolled:['course-1']})
  let state={accounts:[...initialAccounts],requests:[],claims:new Map(),marker:false}
  let tail=Promise.resolve(),failInsert=false
  const query=async(sql,params=[])=>{
    if(sql.startsWith('SELECT version')) return [{version:1,data:school}]
    if(sql.startsWith('SELECT * FROM accounts ORDER')) return state.accounts
    if(sql.startsWith('SELECT id,username,requested')) return state.requests.filter(r=>r.status==='pending')
    if(sql.startsWith('SELECT pg_advisory')) return []
    if(sql.startsWith('SELECT 1 FROM accounts LIMIT')) return state.accounts.length?[{one:1}]:[]
    if(sql.startsWith('SELECT 1 FROM app_bootstrap')) return state.marker?[{one:1}]:[]
    if(sql.startsWith('INSERT INTO username_claims')) {
      const key=params[0].toLowerCase()
      if(state.claims.has(key)) return []
      state.claims.set(key,{kind:params[1],id:params[2]})
      return [{username:key}]
    }
    if(sql.startsWith('INSERT INTO accounts')) {
      if(failInsert) throw Error('Simulated account insert failure')
      const [id,username]=params
      const role=params.length===4?'admin':params[2]
      const hash=params.length===4?params[2]:params[3]
      if(state.accounts.some(a=>a.username.toLowerCase()===username.toLowerCase()))
        throw Object.assign(Error('duplicate'),{code:'23505'})
      state.accounts.push({id,username,role,password_hash:hash,active:true,is_super_admin:role==='admin',
        teacher_id:params.length===8?params[4]:null,course_id:params.length===8?params[5]:null,
        student_id:params.length===8?params[6]:null,session_version:params.at(-1),created_at:new Date()})
      return []
    }
    if(sql.startsWith('INSERT INTO app_bootstrap')) {state.marker=true;return []}
    if(sql.startsWith('INSERT INTO account_requests')) {
      state.requests.push({id:params[0],username:params[1],requested:params[2],status:'pending',password_hash:params[3]})
      return []
    }
    if(sql.startsWith('SELECT * FROM account_requests')) return state.requests.filter(r=>r.id===params[0] && r.status==='pending')
    if(sql.startsWith('UPDATE username_claims')) {
      const key=params[0].toLowerCase(),claim=state.claims.get(key)
      if(claim?.kind!=='request' || claim.id!==params[1]) return []
      state.claims.set(key,{kind:'account',id:params[2]})
      return [{username:key}]
    }
    if(sql.startsWith('UPDATE account_requests')) {
      const row=state.requests.find(r=>r.id===params[0])
      row.status=sql.includes("status='rejected'")?'rejected':'approved'
      row.password_hash=null
      return []
    }
    if(sql.startsWith('DELETE FROM username_claims')) {
      const key=params[0].toLowerCase(),claim=state.claims.get(key)
      if(claim?.kind==='request' && claim.id===params[1]) state.claims.delete(key)
      return []
    }
    throw Error(sql)
  }
  return {query,get state(){return state},set failInsert(value){failInsert=value},
    async transaction(work) {
      const prior=tail
      let release
      tail=new Promise(resolve=>{release=resolve})
      await prior
      const before=structuredClone(state)
      try { return await work({query}) }
      catch(error) {state=before;throw error}
      finally {release()}
    }}
}

test('scrypt hashes, signed cookies and session invalidation',async()=>{
  const hash=await passwordHash('a secure password')
  assert.match(hash,/^[a-f0-9]{32}:[a-f0-9]{64}$/)
  assert.equal(await verifyPassword('a secure password',hash),true)
  assert.equal(await verifyPassword('wrong password',hash),false)
  process.env.ZIQRA_SESSION_SECRET='x'.repeat(64)
  const account={id:'owner',session_version:randomUUID(),active:true}
  const cookie=(await issueCookie(account,{query:async()=>[]})).split(';')[0]
  const db={query:async()=>[account]}
  assert.equal((await verifyCookie(cookie,db)).id,'owner')
  account.session_version=randomUUID()
  assert.equal(await verifyCookie(cookie,db),null)
})

test('one-time Super Admin setup is guarded in PostgreSQL',async()=>{
  const db=registrationDb()
  db.failInsert=true
  await assert.rejects(bootstrapSuperAdmin(db,'owner','a secure password'))
  assert.equal(db.state.marker,false)
  assert.equal(db.state.claims.size,0)
  db.failInsert=false
  await bootstrapSuperAdmin(db,'owner','a secure password')
  assert.equal(db.state.marker,true)
  assert.equal(db.state.accounts[0].is_super_admin,true)
  assert.notEqual(db.state.accounts[0].password_hash,'a secure password')
  await assert.rejects(bootstrapSuperAdmin(db,'owner2','another secure password'),{status:409})
  const existing=registrationDb([{id:'existing',username:'existing',role:'parent'}])
  await assert.rejects(bootstrapSuperAdmin(existing,'owner','a secure password'),{status:409})
  assert.equal(existing.state.marker,false)
  assert.equal(existing.state.claims.size,0)
})

test('school PostgreSQL snapshot writes and role-specific views',async()=>{
  let row
  const db={query:async(sql,params)=>{
    if(sql.startsWith('SELECT version')) return row?[row]:[]
    if(sql.startsWith('INSERT INTO school_state')) {
      if(row && row.version!==params[1]) return []
      row={version:(row?.version||0)+1,data:JSON.parse(params[0])}
      return [{version:row.version}]
    }
    throw Error(sql)
  }}
  const admin={id:'a',username:'a',role:'admin',active:true,links:[]}
  const teacher={id:'t',username:'t',role:'teacher',active:true,teacherId:'account-t',courseId:'course-1',links:[]}
  const parent={id:'p',username:'p',role:'parent',active:true,links:[]}
  const accounts=[admin,teacher,parent]
  const initial=await schoolAction(db,{action:'view'},admin,accounts)
  assert.equal(initial.students.length,0)
  assert.equal(initial.posts.length,0)
  assert.equal(initial.teachers.length,1)
  await schoolAction(db,{action:'student',name:'Actual Student',father:'Parent Name',cnic:'12345-1234567-1',
    contact:'03001234567',emergency:'03001234567',address:'Address',course:'course-1',branch:1},admin,accounts)
  const student=row.data.students[0]
  parent.links=[student.id]
  const parentView=await schoolAction(db,{action:'view'},parent,accounts)
  assert.equal(parentView.students.length,1)
  assert.equal(parentView.students[0].admission,undefined)
  const teacherView=await schoolAction(db,{action:'view'},teacher,accounts)
  assert.equal(teacherView.students.length,1)
  assert.equal(teacherView.students[0].admission,undefined)
  await assert.rejects(schoolAction(db,{action:'student',name:'Other'},parent,accounts),{status:403})
  await schoolAction(db,{action:'saveRows',kind:'Attendance',date:'2020-01-02',rows:[
    {student:student.id,value:'Present'}]},teacher,accounts)
  assert.equal(row.data.records.length,1)
  await assert.rejects(schoolAction(db,{action:'saveRows',kind:'Attendance',date:'2020-01-02',rows:[
    {student:student.id,value:'Absent'}]},teacher,accounts),{status:409})
})

test('Super Admin creates a linked Teacher account; other roles are denied',async()=>{
  const account={id:'owner',username:'owner',role:'admin',active:true,is_super_admin:true,
    session_version:randomUUID(),student_id:null,teacher_id:null,course_id:null,created_at:new Date()}
  const db=registrationDb([account])
  const service=accountService(db)
  const view=await service.handle({action:'createAccount',role:'teacher',username:'teacher_one',
    password:'a secure password',link:'course-1'},account)
  assert.equal(view.superAdmin,true)
  assert.equal(db.state.accounts.length,2)
  assert.equal(db.state.accounts[1].role,'teacher')
  assert.equal(db.state.accounts[1].course_id,'course-1')
  await service.handle({action:'createAccount',role:'parent',username:'parent_one',
    password:'another secure password',link:'1'},account)
  assert.equal(db.state.accounts[2].role,'parent')
  assert.equal(db.state.accounts[2].student_id,'1')
  await assert.rejects(service.handle({action:'createAccount',role:'teacher',username:'other',
    password:'a secure password',link:'course-1'},{...account,is_super_admin:false}),{status:403})
})

test('concurrent signup and Super Admin creation reserve one username',async()=>{
  const admin={id:'owner',username:'owner',role:'admin',active:true,is_super_admin:true,
    session_version:randomUUID(),student_id:null,teacher_id:null,course_id:null,created_at:new Date()}
  const db=registrationDb([admin]),service=accountService(db)
  const outcomes=await Promise.allSettled([
    service.signup({username:'Shared_Name',password:'a secure password',portal:'parent'}),
    service.handle({action:'createAccount',role:'parent',username:'shared_name',
      password:'another secure password',link:'1'},admin)
  ])
  assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1)
  assert.equal(outcomes.find(o=>o.status==='rejected').reason.status,409)
  assert.equal(db.state.claims.size,1)
  const pending=db.state.requests.find(r=>r.status==='pending')
  if(pending) {
    await service.handle({action:'approveAccount',id:pending.id,role:'parent',link:'1'},admin)
    assert.equal(db.state.claims.get('shared_name').kind,'account')
  }
  assert.equal(db.state.accounts.filter(a=>a.username.toLowerCase()==='shared_name').length,1)
})

test('approval transfers the claim; rejection releases it for later creation',async()=>{
  const admin={id:'owner',username:'owner',role:'admin',active:true,is_super_admin:true,
    session_version:randomUUID(),student_id:null,teacher_id:null,course_id:null,created_at:new Date()}
  const db=registrationDb([admin]),service=accountService(db)
  await service.signup({username:'parent_one',password:'a secure password',portal:'parent'})
  const request=db.state.requests[0]
  db.failInsert=true
  await assert.rejects(service.handle({action:'approveAccount',id:request.id,role:'parent',link:'1'},admin))
  assert.equal(db.state.requests[0].status,'pending')
  assert.equal(db.state.claims.get('parent_one').kind,'request')
  db.failInsert=false
  await service.handle({action:'approveAccount',id:request.id,role:'parent',link:'1'},admin)
  assert.equal(db.state.accounts.find(a=>a.username==='parent_one').student_id,'1')
  assert.equal(db.state.claims.get('parent_one').kind,'account')
  await assert.rejects(service.handle({action:'approveAccount',id:request.id,role:'parent',link:'1'},admin),{status:409})
  await service.signup({username:'teacher_two',password:'a secure password',portal:'teacher'})
  const rejected=db.state.requests.find(r=>r.username==='teacher_two')
  await service.handle({action:'rejectAccount',id:rejected.id},admin)
  assert.equal(db.state.claims.has('teacher_two'),false)
  await service.handle({action:'createAccount',role:'teacher',username:'teacher_two',
    password:'another secure password',link:'course-1'},admin)
  assert.equal(db.state.accounts.find(a=>a.username==='teacher_two').role,'teacher')
})

test('report settings and delivery use PostgreSQL and preserve idempotency',async()=>{
  let settings,delivery,school={students:[],records:[],courses:[]}
  const db={query:async(sql,params)=>{
    if(sql.startsWith('INSERT INTO report_settings')) {settings={email:params[0],send_time:params[1],enabled:params[2],saved_at:new Date('2020-01-01')};return []}
    if(sql.startsWith('SELECT email,send_time')) return settings?[settings]:[]
    if(sql.startsWith('SELECT payload,retry_after')) return delivery?[delivery]:[]
    if(sql.startsWith('SELECT version')) return [{version:1,data:school}]
    if(sql.startsWith('INSERT INTO report_deliveries')) {
      if(delivery && delivery.retry_after>new Date(params[3])) return []
      delivery={payload:JSON.parse(params[1]),retry_after:new Date(params[2]),sent_at:null}
      return [{day:params[0]}]
    }
    if(sql.startsWith('UPDATE report_deliveries')) {delivery.sent_at=new Date(params[1]);return []}
    throw Error(sql)
  }}
  await reportAction(db,{action:'saveReport',email:'reports@example.test',time:'00:01',enabled:true})
  assert.equal((await reportAction(db,{action:'reportSettings'})).settings.email,'reports@example.test')
  assert.equal(settings.send_time,'23:00')
  process.env.RESEND_API_KEY='mock'
  process.env.REPORT_FROM_EMAIL='sender@example.test'
  const sent=[]
  const transport=async(url,options)=>{sent.push(options);return Response.json({id:'ok'})}
  await dailyReport(db,new Date('2031-01-01T15:00:00Z'),transport)
  assert.equal(sent.length,0)
  const now=new Date('2031-01-01T18:30:00Z')
  await dailyReport(db,now,transport)
  await dailyReport(db,new Date(+now+60000),transport)
  assert.equal(sent.length,1)
  assert.equal(sent[0].headers['Idempotency-Key'],'ziqra-2031-01-01')
  assert.equal(delivery.sent_at instanceof Date,true)
  school={...school,students:[{id:'1',name:'Private Name',history:[]}]}
  assert.ok(!sent[0].body.includes('Private Name'))
})

test('Hobby cron is daily and report endpoint keeps authorization',async()=>{
  const config=JSON.parse(await readFile(new URL('./vercel.json',import.meta.url),'utf8'))
  assert.deepEqual(config.crons,[{path:'/api/daily-report',schedule:'0 18 * * *'}])
  process.env.CRON_SECRET='test-cron-secret'
  const response=await reportHandler(new Request('https://example.test/api/daily-report'))
  assert.equal(response.status,401)
})

test('Vercel API keeps origin, role, and cookie checks',async()=>{
  const user={id:'owner',username:'owner',role:'admin',active:true,is_super_admin:true,
    session_version:randomUUID(),student_id:null,teacher_id:null,course_id:null,created_at:new Date()}
  process.env.ZIQRA_SESSION_SECRET='x'.repeat(64)
  const db={query:async(sql)=>{
    if(sql.startsWith('SELECT a.* FROM auth_sessions')) return [user]
    if(sql.startsWith('SELECT * FROM accounts ORDER')) return [user]
    if(sql.startsWith('SELECT version')) return []
    if(sql.startsWith('SELECT id,username,requested')) return []
    if(sql.startsWith('DELETE FROM auth_sessions')) return []
    throw Error(sql)
  }}
  const api=createApi(()=>db),origin='https://example.test'
  const post=(body,cookie='',from=origin)=>api(new Request(origin+'/api',{
    method:'POST',headers:{origin:from,cookie,'Content-Type':'application/json'},body:JSON.stringify(body)
  }))
  assert.equal((await post({action:'view'},'', 'https://evil.test')).status,403)
  assert.equal((await post({action:'view'})).status,401)
  const cookie=(await issueCookie(user,{query:async()=>[]})).split(';')[0]
  assert.equal((await post({action:'view',portal:'parent'},cookie)).status,403)
  const response=await post({action:'view',portal:'admin'},cookie)
  assert.equal(response.status,200)
  assert.equal((await response.json()).role,'admin')
  assert.match((await post({action:'logout'},cookie)).headers.get('set-cookie'),/Max-Age=0/)
})
