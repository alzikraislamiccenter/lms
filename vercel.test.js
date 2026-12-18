import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomBytes, randomUUID } from 'node:crypto'
import { BlobsServer } from '@netlify/blobs/server'
import { getStore } from '@netlify/blobs'
import { passwordHash } from './netlify/lib/auth.mjs'
import { initialSchool } from './demo-api.js'
import { portalForPath } from './src/portal.js'
import vercelApi, { createVercelApi } from './api/route.mjs'

test('Vercel routes the API before the SPA and serves every login URL', async () => {
  const {rewrites} = JSON.parse(await readFile(new URL('./vercel.json',import.meta.url),'utf8'))
  const destination = path => rewrites.find(({source})=>new RegExp('^'+source+'$').test(path))?.destination
  assert.equal(destination('/api'),'/api/route')
  for (const path of ['/mmm%20amir','/admin','/teacher','/parent','/parents','/student']) {
    assert.equal(destination(path),'/index.html')
  }
  assert.equal(portalForPath('/mmm%20amir'),'admin')
  assert.equal(portalForPath('/admin'),'admin')
  assert.equal(portalForPath('/teacher'),'teacher')
  assert.equal(portalForPath('/parent'),'parent')
  assert.equal(portalForPath('/parents'),'parent')
  assert.equal(portalForPath('/parents/'),'parent')
  assert.equal(portalForPath('/student'),'student')
})

test('Vercel API refuses to open an unconfigured Blob store', async () => {
  const response = await vercelApi.fetch(new Request('https://example.test/api'))
  assert.equal(response.status,503)
})

test('Vercel API uses existing accounts, school records, cookies and role checks', async t => {
  const token = randomBytes(32).toString('hex')
  const server = new BlobsServer({directory:'node_modules/.cache/test-vercel',token})
  const {port} = await server.start()
  t.after(()=>server.stop())
  const options = {apiURL:'http://localhost:'+port,siteID:randomUUID(),token}
  const password = randomBytes(16).toString('hex')
  const hash = await passwordHash(password)
  process.env.ZIQRA_SESSION_SECRET = randomBytes(32).toString('hex')
  process.env.ZIQRA_ACCOUNTS = JSON.stringify([
    {username:'owner',role:'admin',hash},
    {username:'teacher',role:'teacher',teacherId:'teacher-1',hash},
    {username:'parent',role:'parent',studentId:'1',hash}
  ])
  const state = initialSchool()
  state.students[0].name = 'Persisted Student'
  await getStore({name:'ziqra-school',consistency:'strong',...options}).setJSON('records',state)
  await getStore({name:'ziqra-accounts',consistency:'strong',...options}).setJSON('directory',[
    {id:randomUUID(),username:'approved',role:'parent',studentId:'1',hash,status:'approved'}
  ])
  const api = createVercelApi(options)
  const origin = 'https://example.test'
  const post = (body,cookie='') => api.fetch(new Request(origin+'/api',{
    method:'POST',headers:{origin,cookie,'Content-Type':'application/json','x-forwarded-for':'192.0.2.1'},
    body:JSON.stringify(body)
  }))
  for (const [username,portal] of [['owner','admin'],['teacher','teacher'],['parent','parent'],['approved','parent']]) {
    const response = await post({action:'login',username,password,portal})
    assert.equal(response.status,200,username)
    const view = await response.json()
    assert.equal(view.role,portal)
    assert.ok(view.students.some(student=>student.name==='Persisted Student'))
    const cookie = response.headers.get('set-cookie')
    assert.match(cookie,/__Host-ziqra=.*HttpOnly; Secure; SameSite=Strict/)
    assert.equal((await post({action:'view',portal},cookie.split(';')[0])).status,200)
    if (portal==='parent') assert.equal((await post({action:'view',portal:'admin'},cookie.split(';')[0])).status,403)
  }
  assert.equal((await post({action:'login',username:'owner',password,portal:'parent'})).status,403)
  assert.equal((await post({action:'view',portal:'admin'})).status,401)
  assert.equal((await getStore({name:'ziqra-school',...options}).get('records',{type:'json'})).students[0].name,'Persisted Student')
})
