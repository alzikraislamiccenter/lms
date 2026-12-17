import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { randomUUID } from 'node:crypto'
import { dashboard } from './netlify/lib/accounts.mjs'

import { BlobsServer } from '@netlify/blobs/server'
import hashes from './netlify/lib/demo-hashes.json' with { type: 'json' }

async function configureServer(server) {
  const token = randomUUID()
  const blobs = new BlobsServer({directory:'.netlify/local-history',token})
  const {port} = await blobs.start()
  server.httpServer?.once('close',()=>blobs.stop())
  const storage = {siteID:'local',token,apiURL:'http://localhost:'+port}
  const profiles = ['admin','teacher','parent','student'].map(role => ({
    username: role, role, hash:hashes[role],
    teacherId: role === 'teacher' ? 'teacher-1' : undefined,
    studentId: ['parent','student'].includes(role) ? '1' : undefined
  }))
  const load = dashboard(JSON.stringify(profiles),randomUUID(),storage)
  const sessions = new Map()
  server.middlewares.use('/api', async (req,res) => {
    res.setHeader('Content-Type','application/json')
    res.setHeader('Cache-Control','no-store')
    const fail = status => { res.statusCode = status; res.end('{}') }
    if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
        req.method !== 'POST' || req.headers['content-type'] !== 'application/json' ||
        req.headers.origin !== 'http://' + req.headers.host) return fail(403)
    try {
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 512000) return fail(413)
      }
      const body = JSON.parse(raw)
      if (body.action!=='saveRows' && raw.length>16000) return fail(413)
      const key = req.headers.cookie?.match(/(?:^|;\s*)ziqra_demo=([^;]+)/)?.[1]
      if (body.action === 'logout') {
        sessions.delete(key)
        res.setHeader('Set-Cookie','ziqra_demo=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict')
        return res.end('{}')
      }
      const {auth,signup,handle,signIn} = await load()
      if (body.action==='signup') return res.end(JSON.stringify(await signup(body)))
      if (body.action === 'login') {
        const {cookie,view} = await signIn(body)
        sessions.delete(key)
        const session = randomUUID()
        sessions.set(session,cookie)
        res.setHeader('Set-Cookie','ziqra_demo=' + session + '; Path=/; HttpOnly; SameSite=Strict')
        return res.end(JSON.stringify(view))
      }
      const user = auth.verify(sessions.get(key))
      if (user && body.portal && body.portal !== user.role) return fail(403)
      res.end(JSON.stringify(await handle(body,user)))
    } catch (error) {
      fail(error.status || 400)
    }
  })
}

export default defineConfig({
  server: {watch:{ignored:['**/.netlify/**']},fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.netlify/**','**/netlify/lib/demo-hashes.json']}},
  plugins: [react(), tailwindcss(), {name:'local-demo', apply:'serve', configureServer}],
})


