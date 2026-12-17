import { useState } from 'react'
import { performanceResult, useTranslation } from './language.js'
import { today } from './today.js'
import { Branch } from './Branch.jsx'

export function studentDrafts(student,courses,records,tr) {
  const date = today()
  const daily = records.filter(r=>r.student===student.id && r.date===date)
  const attendance = daily.find(r=>r.kind==='Attendance')
  const progress = []
  const courseName = id => courses.find(c=>c.id===id)?.name
  function details(part) {
    const values = part?.result ? [performanceResult(part.result,tr)] : []
    for (const key of ['Ghalti','Atkan','Attempts']) {
      const count = part?.[key.toLowerCase()]
      if (count!=null) values.push(tr(key)+' '+count)
    }
    return values.join(' · ') || tr('No data')
  }
  for (const r of daily) {
    if (!['Performance','Progress'].includes(r.kind) || r.sectionResult) continue
    progress.push([courseName(r.course),tr(r.track),r.value].filter(Boolean).join(' · '))
  }
  if (!progress.length) progress.push(tr('General performance note')+': '+tr('No data'))
  const enrolled = new Set([...(student.enrolled || []),...Object.keys(attendance?.courseCounts || {})])
  if (attendance?.hifz) enrolled.add('course-1')
  for (const r of daily) if (r.sectionResult) enrolled.add(r.course)
  for (const id of enrolled) {
    const counts = attendance?.courseCounts?.[id]
    progress.push(courseName(id) || counts?.name || tr('Progress'))
    if (counts) progress.push(details(counts))
    for (const track of ['Sabak','Sabki','Manzil']) {
      const saved = daily.find(r=>r.course===id && r.track===track && r.sectionResult)
      const legacy = id==='course-1' ? attendance?.hifz?.[track] : null
      progress.push(tr(track)+': '+details(saved?.sectionResult ?? legacy))
    }
  }
  const message = [student.name+' · '+date,
    tr('Attendance')+': '+tr(attendance?.value || 'Not marked'),
    tr('Performance'),...progress].join('\n')
  const encoded = encodeURIComponent(message)
  return {message,whatsapp:'https://wa.me/?text='+encoded,email:'mailto:?body='+encoded}
}

export default function StudentRow({student,courses,records,admin,run,busy}) {
  const tr = useTranslation()
  const [feedback,setFeedback] = useState('')
  const [sharing,setSharing] = useState(false)
  const form = 'student-'+student.id
  const canAssign = admin && !student.enrolled?.length
  const saved = courses.filter(c=>student.enrolled?.includes(c.id))
  const drafts = sharing && studentDrafts(student,courses,records,tr)
  async function submit(e) {
    e.preventDefault()
    if (!canAssign || busy) return
    const course = new FormData(e.currentTarget).get('course')
    if (!courses.some(c=>c.active && c.id===course)) return
    setSharing(false)
    setFeedback('Working…')
    const ok = await run({action:'enrollment',student:student.id,course,join:true})
    setFeedback(ok?'Saved':'Request failed. Check your connection and access, then retry.')
  }
  return <>
    <tr onChange={()=>setFeedback('')}>
      <td>{student.name}</td>
      <td>{student.admission?.father || '—'}</td>
      <td>{canAssign ? <select form={form} name="course" required defaultValue="" disabled={busy} aria-label={tr('Course Name')}>
        <option value="" disabled>{tr('Select course')}</option>
        {courses.filter(c=>c.active).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select> : saved.map(c=>c.name).join(', ') || '—'}</td>
      <td><Branch value={student.branch}/></td>
      <td><bdi dir="ltr">{student.admission?.contact || '—'}</bdi></td>
      <td>{canAssign ? <form id={form} onSubmit={submit}>
        <button disabled={busy}>{tr('Save')}</button>
        <span role="status">{tr(feedback)}</span>
      </form> : tr(feedback) || '—'}</td>
      <td><button type="button" disabled={busy} aria-expanded={sharing}
        onClick={()=>setSharing(!sharing)}>{tr(sharing?'Close preview':'Share')}</button></td>
    </tr>
    {sharing && <tr><td colSpan={7}>
      <div className="whitespace-pre-line">{drafts.message}</div>
      <div className="actions my-2">
        <a className="bg-[var(--gold)] px-4 py-2" href={drafts.whatsapp} target="_blank" rel="noopener noreferrer">{tr('WhatsApp')}</a>
        <a className="bg-[var(--gold)] px-4 py-2" href={drafts.email}>{tr('Email')}</a>
      </div>
      <small>{tr('Choose the recipient and press Send in your app.')}</small>
    </td></tr>}
  </>
}
