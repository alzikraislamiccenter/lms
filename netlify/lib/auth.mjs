import { randomBytes, scrypt, timingSafeEqual, createHmac } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const cookieName = '__Host-ziqra'
const ttl = 8 * 60 * 60
const roles = ['admin','teacher','student','parent']

export async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  const key = await derive(password,salt,32,{N:32768,r:8,p:3,maxmem:64*1024*1024})
  return salt + ':' + key.toString('hex')
}

export function authConfig(json,secret,approved=[],overrides=[]) {
  const entries = JSON.parse(json)
  if (!Array.isArray(entries) || !entries.length || !secret || secret.length<32) throw Error('Missing auth configuration')
  const credentials = new Map()
  const accounts = [...entries,...approved].map(({username,role,hash,active=true,teacherId,studentId,courseId})=>{
    if (typeof username !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(username) ||
        credentials.has(username) || !roles.includes(role) || typeof active !== 'boolean' ||
        typeof hash !== 'string' || !/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(hash)) throw Error('Invalid account configuration')
    const linked = ['parent','student'].includes(role)
    if ((linked && (typeof studentId !== 'string' || !studentId)) ||
        (role==='teacher' && (typeof teacherId !== 'string' || !teacherId))) throw Error('Missing profile link')
    const reset = role!=='admin' && overrides.find(r=>r.username===username && r.sourceSalt===hash.split(':')[0])
    credentials.set(username,reset ? reset.hash : hash)
    return {id:username,username,role,active,courseId,teacherId:role==='teacher'?teacherId:undefined,links:linked?[studentId]:[]}
  })
  const sign = payload => {
    const username = payload.split('.')[0]
    const version = [...approved,...overrides].find(r=>r.username===username)?.resetVersion || ''
    return createHmac('sha256',secret).update(json).update(version+'|'+payload).digest('base64url')
  }
  const equal = (a,b) => Buffer.byteLength(a)===Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a),Buffer.from(b))
  const cookie = (value,age) => cookieName+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age
  return {
    accounts,
    clear:cookie('',0),
    async login(username,password) {
      if (typeof password !== 'string' || !password || password.length>256) return null
      const expected = credentials.get(username) || entries[0].hash
      const hash = await passwordHash(password,expected.split(':')[0])
      if (!equal(hash,expected) || !accounts.some(a=>a.active && a.username===username)) return null
      const payload = [username,Date.now()+ttl*1000,randomBytes(16).toString('hex')].join('.')
      return cookie(payload+'.'+sign(payload),ttl)
    },
    verify(header) {
      const value = header?.split(/;\s*/).find(c=>c.startsWith(cookieName+'='))?.slice(cookieName.length+1)
      if (!value) return null
      const parts = value.split('.')
      const signature = parts.pop()
      if (parts.length!==3 || !equal(signature,sign(parts.join('.'))) || Number(parts[1])<=Date.now()) return null
      return accounts.find(a=>a.active && a.id===parts[0])
    }
  }
}
