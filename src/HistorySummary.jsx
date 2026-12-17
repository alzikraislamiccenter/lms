import { useTranslation } from './language.js'
import { useState } from 'react'
import DateField, { DisplayDate } from './DateField.jsx'
import { today } from './today.js'

function period(date,unit) {
  const start = new Date(date+'T00:00:00Z')
  const end = new Date(start)
  if (unit==='Week') {
    start.setUTCDate(start.getUTCDate() - (start.getUTCDay()+6)%7)
    end.setTime(start.getTime()+6*86400000)
  } else if (unit==='Month') {
    start.setUTCDate(1)
    end.setUTCMonth(end.getUTCMonth()+1,0)
  } else if (unit==='Year') {
    start.setUTCMonth(0,1)
    end.setUTCMonth(11,31)
  }
  return [start,end].map(d=>d.toISOString().slice(0,10))
}

const attendanceGroups = [
  ['Present','Present','#15803d'],
  ['Absent','Absent','#b91c1c'],
  ['Late Coming','Late','#ea580c']
]
const performanceGroups = [
  ['Tick','Yes','var(--gold)'],
  ['Cross','No','var(--brown)']
]

function ProgressCard({title,entries,courses,attendance=false}) {
  const tr = useTranslation()
  const [open,setOpen] = useState(false)
  const categories = attendance ? attendanceGroups : performanceGroups
  const groups = categories.map(([key,label,color])=>({
    key,label,color,count:entries.filter(r=>(attendance?r.value:r.sectionResult?.result)===key).length
  }))
  const total = groups.reduce((sum,g)=>sum+g.count,0)
  const caption = tr(attendance?'Total Attendance Entries':'Total Performance Entries')
  let offset = 0
  const arcs = groups.filter(g=>g.count).map(g=>{
    const start = offset
    offset += g.count
    return <circle key={g.key} cx="50" cy="50" r="44" fill="none" stroke={g.color}
      strokeWidth="11" pathLength={total} strokeDasharray={g.count+' '+total}
      strokeDashoffset={-start} transform="rotate(-90 50 50)"/>
  })
  return <div className="progress-card">
    <div className="row">
      <b>{tr(title)} {tr(attendance?'Attendance':'Performance')}</b>
      {total>0 && <button aria-expanded={open} onClick={()=>setOpen(!open)}>{tr(open?'Hide Details':'View Details')}</button>}
    </div>
    {!total ? <p>{tr('No data')}</p> : <div className="progress-body">
      <div className="history-donut">
        <svg viewBox="0 0 100 100" aria-hidden="true">{arcs}</svg>
        <div><strong>{total}</strong>{caption}</div>
      </div>
      <ul>{groups.map(g=><li key={g.key}>
        <i style={{background:g.color}}/><span>{tr(g.label)}</span><b>{g.count}</b>
      </li>)}</ul>
    </div>}
    {open && <div className="progress-records">
      {entries.map(entry=>{
        const part = entry.sectionResult
        const group = groups.find(g=>g.key===(attendance?entry.value:part?.result))
        if (!group) return null
        return <div key={entry.id}>
          <time dateTime={entry.date}><DisplayDate day={entry.date}/></time>
          <span>{attendance ? tr(group.label) : <>
            <b>{courses.find(c=>c.id===entry.course)?.name} · {tr(entry.track)}</b><br/>
            {tr(group.label)} · {tr('Ghalti')} {part.ghalti} · {tr('Atkan')} {part.atkan} · {tr('Attempts')} {part.attempts}
          </>}</span>
        </div>
      })}
    </div>}
  </div>
}

export default function HistorySummary({data}) {
  const tr = useTranslation()
  const {students,records,courses} = data
  const [id,setId] = useState('')
  const [course,setCourse] = useState('')
  const [unit,setUnit] = useState('Month')
  const [date,setDate] = useState(today)
  const student = students.find(s=>s.id===id) || students[0]
  if (!student) return <p>{tr('No data')}</p>
  const [start,end] = period(date,unit)
  const all = records.filter(r=>r.student===student.id)
  const options = courses.filter(c=>student.enrolled?.includes(c.id) ||
    all.some(r=>r.course===c.id || r.attendanceCourseId===c.id || r.courseCounts?.[c.id] || (c.id==='course-1' && r.hifz)))
  const rows = all.filter(r=>r.date>=start && r.date<=end).sort((a,b)=>a.date.localeCompare(b.date))
  const attendance = rows.filter(r=>r.kind==='Attendance')
  const performance = rows.filter(r=>r.kind==='Performance' || r.kind==='Progress')
  // Prefer newer section saves over the older attendance-based progress for the same day.
  for (const r of attendance) {
    const parts = Object.entries(r.hifz || {}).map(([track,part])=>['course-1',track,part])
    for (const [id,part] of Object.entries(r.courseCounts || {})) parts.push([id,'Progress',part])
    for (const [id,track,part] of parts) {
      if (!performance.some(p=>p.sectionResult && p.date===r.date && p.course===id && p.track===track))
        performance.push({id:r.id+id+track,date:r.date,course:id,track,sectionResult:part})
    }
  }
  performance.sort((a,b)=>a.date.localeCompare(b.date))
  const title = unit==='Day' && date===today() ? 'Today’s'
    : ({Day:'Daily',Week:'Weekly',Month:'Monthly',Year:'Yearly'})[unit]
  return <section className="student-history">
    <div className="row">
      <select aria-label={tr('Summary student')} value={student.id} onChange={e=>{setId(e.target.value);setCourse('')}}>
        {students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <select aria-label={tr('Course')} value={course} onChange={e=>setCourse(e.target.value)}>
        <option value="">{tr('All courses')}</option>
        {options.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <div className="actions">{['Day','Week','Month','Year'].map(u=>
        <button key={u} aria-pressed={unit===u} onClick={()=>setUnit(u)}>{tr(u)}</button>)}</div>
      <DateField label="Summary date" date={date} setDate={d=>setDate(d || today())}/>
    </div>
    <div className="my-4"><b>{student.name}</b> · <DisplayDate day={start}/>
      {end!==start && <> – <DisplayDate day={end}/></>}</div>
    <div className="progress-cards" key={student.id+unit+start+course}>
      <ProgressCard title={title} attendance entries={attendance.filter(r=>{
        if (!course) return true
        const assigned = r.attendanceCourseId || r.course
        if (assigned) return assigned===course
        if (r.hifz || Object.keys(r.courseCounts || {}).length) return (r.hifz && course==='course-1') || r.courseCounts?.[course]
        return student.enrolled?.includes(course)
      })}/>
      <ProgressCard title={title} courses={courses} entries={performance.filter(r=>!course || r.course===course)}/>
    </div>
  </section>
}
