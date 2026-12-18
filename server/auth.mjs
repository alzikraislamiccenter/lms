import { randomBytes, scrypt, timingSafeEqual, createHmac } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const cookieName = '__Host-ziqra'
const ttl = 8 * 60 * 60
export const roles = ['admin', 'teacher', 'parent', 'student']
export async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  const key = await derive(password, salt, 32, {N:32768,r:8,p:3,maxmem:64*1024*1024})
  return salt + ':' + key.toString('hex')
}
const equal = (a,b) => typeof a === 'string' && typeof b === 'string' &&
  Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b))
export async function verifyPassword(password, hash) {
  if (typeof password !== 'string' || !password || password.length > 256 ||
      !/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(hash || '')) return false
  return equal(await passwordHash(password, hash.split(':')[0]), hash)
}
function secret() {
  const value = process.env.ZIQRA_SESSION_SECRET
  if (!value || value.length < 32) throw Object.assign(new Error('Missing session secret'),{status:503})
  return value
}
const cookie = (value, age) => `${cookieName}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`
export const clearCookie = cookie('', 0)
export async function issueCookie(account,db) {
  const expires=Date.now()+ttl*1000
  const sessionId=randomBytes(16).toString('hex')
  const payload = [account.id,expires,sessionId].join('.')
  const mac = createHmac('sha256',secret()).update(account.session_version+'|'+payload).digest('base64url')
  await db.query('INSERT INTO auth_sessions (id,account_id,expires_at) VALUES ($1,$2,$3)',
    [sessionId,account.id,new Date(expires).toISOString()])
  return cookie(payload+'.'+mac,ttl)
}
export async function verifyCookie(header, db) {
  const value = header?.split(/;\s*/).find(c=>c.startsWith(cookieName+'='))?.slice(cookieName.length+1)
  if (!value) return null
  const parts = value.split('.')
  if (parts.length !== 4 || !/^\d+$/.test(parts[1]) || Number(parts[1]) <= Date.now()) return null
  const [account] = await db.query(`SELECT a.* FROM auth_sessions s JOIN accounts a ON a.id=s.account_id
    WHERE s.id=$1 AND s.account_id=$2 AND s.expires_at>now() AND a.active=true`,[parts[2],parts[0]])
  if (!account) return null
  const expected = createHmac('sha256',secret()).update(account.session_version+'|'+parts.slice(0,3).join('.')).digest('base64url')
  return equal(parts[3],expected) ? account : null
}
export async function revokeCookie(header,db) {
  const value=header?.split(/;\s*/).find(c=>c.startsWith(cookieName+'='))?.slice(cookieName.length+1)
  const sessionId=value?.split('.')[2]
  if(sessionId && /^[a-f0-9]{32}$/.test(sessionId))
    await db.query('DELETE FROM auth_sessions WHERE id=$1',[sessionId])
}
