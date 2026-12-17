import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { passwordHash } from './netlify/lib/auth.mjs'
import { BlobsServer } from '@netlify/blobs/server'
import { setEnvironmentContext } from '@netlify/blobs'
import api from './netlify/functions/api.mjs'

test('Netlify username login, secure cookie and server-side role checks', async t => {
  const token = randomBytes(32).toString('hex')
  const server = new BlobsServer({directory:'node_modules/.cache/test-history',token})
  const {port} = await server.start()
  t.after(()=>server.stop())
  setEnvironmentContext({apiURL:'http://localhost:'+port,siteID:crypto.randomUUID(),token})
  const otherPassword = randomBytes(24).toString('hex')
  const password = randomBytes(24).toString('hex')
  const hash = await passwordHash(password)
  process.env.ZIQRA_SESSION_SECRET = randomBytes(32).toString('hex')
  process.env.ZIQRA_ACCOUNTS = JSON.stringify([
    {username:'owner',role:'admin',hash},
    ...await Promise.all(['student','parent','teacher'].map(async role=>({
      username:role,role,studentId:'1',teacherId:'teacher-1',hash:await passwordHash(otherPassword+role)
    })))
  ])
  const origin='https://example.test'
  const post=(body,cookie='')=>api(new Request(origin+'/api',{
    method:'POST',headers:{origin,cookie,'Content-Type':'application/json'},body:JSON.stringify(body)
  }))
  const login={action:'login',portal:'admin',username:'owner',password}
  assert.equal((await post({...login,username:'student'})).status,401)
  assert.equal((await post({action:'view',role:'admin'})).status,401)
  assert.equal((await post({...login,portal:'teacher'})).status,403)
  const response=await post(login)
  assert.equal(response.status,200)
  const data=await response.json()
  assert.equal(data.role,'admin')
  assert.ok(!JSON.stringify(data).includes(hash))
  const header=response.headers.get('set-cookie')
  assert.match(header,/HttpOnly; Secure; SameSite=Strict/)
  const cookie=header.split(';')[0]
  assert.equal((await post({action:'view'},cookie)).status,200)
  const history = {action:'loginHistory'}
  assert.equal((await post(history)).status,401)
  for (const role of ['student','parent','teacher']) {
    const result = await post({...login,portal:role,username:role,password:otherPassword+role})
    assert.equal(result.status,200)
    const session = result.headers.get('set-cookie').split(';')[0]
    assert.equal((await post({...history,role:'admin'},session)).status,403)
  }
  const first = await (await post(history,cookie)).json()
  assert.equal((await post({action:'view',portal:'admin'},cookie)).status,200)
  const {entries} = await (await post({...history,portal:'admin'},cookie)).json()
  assert.deepEqual(entries,first.entries)
  assert.deepEqual(entries.map(e=>e.role),['teacher','parent','student','admin'])
  assert.deepEqual(entries.map(e=>e.username),['teacher','parent','student','owner'])
  for (const entry of entries) {
    assert.deepEqual(Object.keys(entry).sort(),['at','role','username'])
    assert.ok(Number.isFinite(Date.parse(entry.at)))
    assert.match(entry.at,/\+05:00$/)
  }
  assert.equal((await post({action:'view'},cookie+'x')).status,401)
  const signup = {action:'signup',portal:'parent',username:'newparent',password:randomBytes(16).toString('hex')}
  assert.equal((await post({...signup,portal:'admin'})).status,403)
  assert.equal((await post({...signup,username:'OWNER'})).status,409)
  let parentCookie
  for (const role of ['parent','teacher','student','rejected']) {
    const portal = role==='rejected'?'student':role
    const request = {...signup,portal,username:'new'+role,role:'admin',password:signup.password+role}
    assert.equal((await post(request)).status,201)
    assert.equal((await post(request)).status,409)
    const loginRequest = {...request,action:'login'}
    assert.equal((await post(loginRequest)).status,401)
    const {pendingAccounts} = await (await post({action:'notifications'},cookie)).json()
    assert.equal(pendingAccounts.length,1)
    const [pending] = pendingAccounts
    assert.deepEqual(Object.keys(pending).sort(),['id','requested','username'])
    assert.equal(pending.requested,portal)
    const decision = {action:'approveAccount',id:pending.id,role:portal,link:portal==='teacher'?'course-1':'1'}
    if (parentCookie) assert.equal((await post(decision,parentCookie)).status,403)
    assert.equal((await post({...decision,role:'admin'},cookie)).status,403)
    assert.equal((await post({...decision,link:''},cookie)).status,400)
    if (role==='rejected') decision.action='rejectAccount'
    const response = await post(decision,cookie)
    assert.equal(response.status,200)
    const signed = await post(loginRequest)
    if (role==='rejected') { assert.equal(signed.status,401); continue }
    assert.equal(signed.status,200)
    const view = await signed.json()
    assert.equal(view.role,portal)
    assert.deepEqual(view.students.map(s=>s.id),['1'])
    assert.equal(view.pendingAccounts,undefined)
    if (role==='parent') parentCookie=signed.headers.get('set-cookie').split(';')[0]
    if (role==='teacher') assert.equal(view.courses[0].name,'Hifz-Quran')
  }
  const refreshed = await (await post(history,cookie)).json()
  assert.deepEqual(refreshed.entries.slice(0,3).map(e=>e.username),['newstudent','newteacher','newparent'])
  const reset = {action:'resetPassword',id:'newparent',password:randomBytes(24).toString('hex')}
  assert.equal((await post(reset,parentCookie)).status,403)
  assert.equal((await post({...reset,id:'owner'},cookie)).status,403)
  for (const id of ['newparent','parent']) {
    const result = await post({...reset,id},cookie)
    assert.equal(result.status,200)
    assert.ok(!(await result.text()).includes(reset.password))
    const credentials = {action:'login',username:id,portal:'parent'}
    const old = (id==='parent'?otherPassword:signup.password)+'parent'
    assert.equal((await post({...credentials,password:old})).status,401)
    assert.equal((await post({...credentials,password:reset.password})).status,200)
  }
  assert.equal((await post({action:'view'},parentCookie)).status,401)
  assert.match((await post({action:'logout'},cookie)).headers.get('set-cookie'),/Max-Age=0/)
})
