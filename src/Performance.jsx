import { performanceResult, useTranslation } from './language.js'
import { today as karachiToday } from './today.js'
import { useId, useState } from 'react'
import DateField from './DateField.jsx'

const tracks = ['Sabak','Sabki','Manzil']
const counts = ['Ghalti','Atkan','Attempts']

function ResultRow({student,course,track,saved,editable,busy,update,staff,onSave}) {
  const tr = useTranslation()
  const group = useId()
  const label = student.name+' · '+course.name+' · '+tr(track)
  return <tr>
    <td><b>{student.name}</b></td>
    <td>{course.name}</td>
    <td>{editable ? <div className="actions">
      {['Tick','Cross'].map(result=><label key={result}>
        <input name={group} type="radio" value={result} required disabled={busy}
          checked={saved?.result===result} onChange={()=>update('result',result)}/> {performanceResult(result,tr)}
      </label>)}
    </div> : saved ? performanceResult(saved.result,tr) : '—'}</td>
    {counts.map(key=><td key={key}>{editable ?
      <input type="number" name={key} aria-label={label+' '+tr(key)}
        min="0" max={Number.MAX_SAFE_INTEGER} step="1" required disabled={busy}
        value={saved?.[key.toLowerCase()] ?? ''}
        onChange={e=>update(key.toLowerCase(),e.target.value)}/> : saved?.[key.toLowerCase()] ?? '—'}</td>)}
    {staff && <td><button disabled={!editable || busy || !onSave} onClick={onSave}>{tr('Save')}</button></td>}
  </tr>
}

export default function Performance({data,run,busy}) {
  const tr = useTranslation()
  const [date,setDate] = useState(karachiToday)
  const [track,setTrack] = useState(tracks[0])
  const [filter,setFilter] = useState('')
  const {students,records,courses,role} = data
  const staff = role==='admin' || role==='teacher'
  const [drafts,setDrafts] = useState({})
  const changes = Object.entries(drafts).filter(([,r])=>r.date===date)
  const ready = changes.filter(([,r])=>r.sectionResult.result &&
    counts.every(k=>String(r.sectionResult[k.toLowerCase()] ?? '')!==''))
  const byKey = new Map(ready)
  async function save(selected) {
    const rows = selected.map(([,r])=>{
      const sectionResult = {...r.sectionResult}
      for (const key of counts) sectionResult[key.toLowerCase()] = Number(sectionResult[key.toLowerCase()])
      return {...r,sectionResult}
    })
    if (await run({action:'saveRows',date,kind:'Progress',rows})) {
      setDrafts(prev=>{
        const next = {...prev}
        for (const [key] of selected) delete next[key]
        return next
      })
    }
  }
  const daily = records.filter(r=>r.date===date)
  const visible = courses.filter(c=>!filter || c.id===filter)
  const rows = []
  const older = []
  for (const student of students) {
    const entries = daily.filter(r=>r.student===student.id)
    const attendance = entries.find(r=>r.kind==='Attendance')
    for (const course of visible) {
      const enrolled = student.enrolled?.includes(course.id)
      const entry = entries.find(r=>r.sectionResult && r.course===course.id && r.track===track)
      const legacy = course.id==='course-1' ? attendance?.hifz?.[track] : undefined
      if ((enrolled && (course.active || course.legacy)) || entry || legacy) {
        const key = JSON.stringify([date,student.id,course.id,track])
        const original = entry?.sectionResult ?? legacy
        const saved = drafts[key]?.sectionResult ?? original
        function update(field,value) {
          setDrafts(prev=>{
            const sectionResult = {...(prev[key]?.sectionResult ?? original),[field]:value}
            const next = {...prev}
            if (['result','ghalti','atkan','attempts'].every(k=>String(sectionResult[k] ?? '')===String(original?.[k] ?? '')))
              delete next[key]
            else next[key] = {student:student.id,course:course.id,track,date,id:entry?.id,sectionResult}
            return next
          })
        }
        rows.push({key,student,course,saved,update,editable:staff && !!enrolled && (course.active || course.legacy)})
      }
      // Older non-Hifz counts had no section or Yes/No result.
      const part = attendance?.courseCounts?.[course.id]
      if (part) older.push([student.name,course.name,...counts.map(k=>tr(k)+' '+part[k.toLowerCase()])])
    }
    for (const r of entries) {
      if (r.sectionResult || !['Progress','Performance'].includes(r.kind) || (filter && r.course!==filter)) continue
      older.push([student.name,courses.find(c=>c.id===r.course)?.name,tr(r.track),r.value])
    }
  }
  return <>
    <div className="row my-4">
      <DateField date={date} setDate={d=>setDate(d || karachiToday())} max={karachiToday()} label="Performance date"/>
      <select aria-label={tr('Course')} value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="">{tr('All courses')}</option>
        {courses.filter(c=>c.active || c.legacy).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {staff && <button disabled={busy || !ready.length} onClick={()=>save(ready)}>{tr('Save All')}</button>}
      {changes.length>ready.length && <small>{tr('Pending')} · {changes.length-ready.length}</small>}
    </div>
    <div className="actions my-4">{tracks.map(t=>
      <button key={t} aria-pressed={track===t} onClick={()=>setTrack(t)}>{tr(t)}</button>)}</div>
    <div className="attendance-sheet overflow-x-auto" tabIndex={0}>
      <table aria-label={tr(track)}>
        <thead><tr>{[tr('Student'),tr('Course'),tr('Yes')+' / '+tr('No'),...counts.map(tr),...(staff?[tr('Save')]:[])]
          .map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>
          {!rows.length && <tr><td colSpan={staff?7:6}>{tr('No students available.')}</td></tr>}
          {rows.map(({key,...row})=><ResultRow key={key} {...row} track={track} busy={busy} staff={staff}
            onSave={byKey.has(key) ? ()=>save([[key,byKey.get(key)]]) : undefined}/>)}
        </tbody>
      </table>
    </div>
    {older.length>0 && <details className="my-4"><summary>{tr('Earlier entries')}</summary>
      {older.map((parts,i)=><p key={i}>{parts.filter(Boolean).join(' · ')}</p>)}
    </details>}
  </>
}
