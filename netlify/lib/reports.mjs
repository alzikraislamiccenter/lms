import { randomUUID } from 'node:crypto'
import { today } from '../../src/today.js'
import { schoolStore, serialize } from './school.mjs'

const clock = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Karachi',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const fail = status => { throw Object.assign(new Error('Report unavailable'),{status}) }
const clean = value => String(value).replace(/[\r\n]+/g,' ')
  .replace(/\d(?:[ -]?\d){12}/g,'[redacted]')
  .replace(/\b(?:cnic|password|passwd|passcode|pwd)\b.*/i,'[redacted]')

export function reportText(state,day) {
  const sections = {Attendance:[],Performance:[],History:[]}
  for (const student of state?.students ?? []) {
    const name = clean(student.name)
    for (const event of student.history) {
      const time = new Date(event.at)
      if (today(time)!==day || (event.recordDate && event.recordDate!==day)) continue
      sections.History.push(clock.format(time)+' · '+name+' · '+event.action+' · '+event.kind)
    }
    for (const r of state.records) {
      if (r.student!==student.id || r.date!==day || (r.updatedAt && today(new Date(r.updatedAt))!==day)) continue
      if (r.kind==='Attendance') {
        const parts = [name,r.value]
        for (const [track,part] of Object.entries(r.hifz || {})) {
          parts.push(track+' '+part.result+' · '+counts(part))
        }
        for (const part of Object.values(r.courseCounts || {})) parts.push(clean(part.name)+' · '+counts(part))
        sections.Attendance.push(parts.join(' | '))
      } else if (r.kind==='Performance' || r.kind==='Progress') {
        const course = state.courses.find(c=>c.id===r.course)
        sections.Performance.push([name,course?.name,r.track,r.value].filter(Boolean).map(clean).join(' · '))
      }
    }
  }
  return ['Al-Zikra Islamic Center · '+day+' (Asia/Karachi)',
    ...Object.entries(sections).map(([label,lines])=>label+'\n'+(lines.sort().join('\n') || 'No updates'))
  ].join('\n\n')
}

function counts(p) {
  return 'Ghalti '+p.ghalti+', Atkan '+p.atkan+', Attempts '+p.attempts
}

async function send(payload,key,transport=fetch) {
  const token = process.env.RESEND_API_KEY
  if (!token || !payload.from) fail(503)
  const res = await transport('https://api.resend.com/emails',{
    method:'POST',signal:AbortSignal.timeout(12000),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Idempotency-Key':key},
    body:JSON.stringify(payload)
  })
  if (!res.ok || !(await res.json()).id) fail(502)
}

export async function reportAction(body,options,transport=fetch) {
  const store = schoolStore(options)
  if (body.action==='saveReport') {
    const {email,time,enabled} = body
    if (typeof email!=='string' || email.length>254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) ||
        typeof time!=='string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || typeof enabled!=='boolean') fail(400)
    await store.setJSON('report-settings',{email,time,enabled,savedAt:new Date().toISOString()})
  }
  const settings = await store.get('report-settings',{type:'json'})
  if (body.action==='testReport') {
    if (!settings) fail(400)
    await send({from:process.env.REPORT_FROM_EMAIL,to:[settings.email],
      subject:'Al-Zikra Islamic Center · Test email',text:'This is a test of your daily report email settings.'},
      'test-'+randomUUID(),transport)
  }
  return {settings}
}

export const dailyReport = serialize(async function dailyReport(now=new Date(),options={},transport=fetch) {
  const store = schoolStore(options)
  const settings = await store.get('report-settings',{type:'json'})
  if (!settings?.enabled || clock.format(now)<settings.time) return
  const day = today(now)
  const saved = new Date(settings.savedAt)
  if (today(saved)===day && clock.format(saved)>settings.time) return
  const key = 'daily-'+day
  const prior = await store.getWithMetadata(key,{type:'json'})
  if (prior?.data.sent || prior?.data.retryAfter>now.getTime()) return
  // Freeze the payload across retries, including if Resend accepted a timed-out request.
  const payload = prior?.data.payload ?? {
    from:process.env.REPORT_FROM_EMAIL,to:[settings.email],
    subject:'Al-Zikra Islamic Center · Daily report · '+day,
    text:reportText(await store.get('records',{type:'json'}),day)
  }
  if (!payload.from || !process.env.RESEND_API_KEY) fail(503)
  if (payload.to[0]!==settings.email) return
  const lock = await store.setJSON(key,{payload,retryAfter:now.getTime()+300000},
    prior?{onlyIfMatch:prior.etag}:{onlyIfNew:true})
  if (!lock.modified) return
  await send(payload,'ziqra-'+day,transport)
  await store.setJSON(key,{sent:true,at:now.toISOString()},{onlyIfMatch:lock.etag})
})
