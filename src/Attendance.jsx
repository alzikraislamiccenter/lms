import { useTranslation } from './language.js'
import DateField, { DisplayDate } from './DateField.jsx'
import { today as karachiToday } from './today.js'
import { useEffect, useState } from 'react'
function Sheet({title,columns,children}) {
  return <div className="attendance-sheet overflow-x-auto" tabIndex={0}>
    <table aria-label={title}>
      <thead><tr>{columns.map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
}

function AttendanceRow({student,date,item,staff,draft,update,busy,onSave,changed}) {
  const tr = useTranslation()
  const mark = item?.value ?? draft?.value
  const time = draft?.arrivalTime ?? ''
  return <tr>
    <td><b className="relative">
      {mark && <span aria-hidden="true" className={'absolute -left-3 inset-y-0 w-1 '+(mark==='Present'?'bg-green-600':mark==='Late Coming'?'bg-orange-600':'bg-red-600')}/>}
      {student.name}
    </b></td>
    <td><time dateTime={date}><DisplayDate day={date}/></time></td>
    <td>{staff && !item ? <div className="actions">
      {['Present','Absent','Late Coming'].map(value=><button type="button" key={value} disabled={busy}
        aria-pressed={mark===value} onClick={()=>update({value})}>{tr(value)}</button>)}
      {mark==='Late Coming' && <label>{tr('Arrival Time')} *
        <input type="time" required disabled={busy} value={time} aria-invalid={!!draft?.error}
          onChange={e=>update({arrivalTime:e.target.value})}/>
        {draft?.error && <span className="block text-red-800" role="alert">{tr('Enter arrival time.')}</span>}
      </label>}
      <button disabled={busy || !changed} onClick={onSave}>{tr('Save')}</button>
    </div> : !item && tr('Not marked')}
    {item &&
      <span className={item.value==='Late Coming'?'inline-block bg-orange-100 text-orange-900 px-2 py-1 font-semibold':''}>
        {staff && tr('Saved')+' · '}{tr(item.value)}
        {item.value==='Late Coming' && ' · '+(item.arrivalTime || tr('Not recorded'))}
      </span>}</td>
  </tr>
}

export default function Attendance({data,run,busy}) {
  const tr = useTranslation()
  const {students,records,role} = data
  const [today,setToday] = useState(karachiToday)
  const [picked,setPicked] = useState('')
  const date = picked || today
  const setDate = day => setPicked(day===today ? '' : day)
  useEffect(()=>{
    const update = ()=>setToday(karachiToday())
    const timer = setInterval(update,30000)
    window.addEventListener('focus',update)
    return ()=>{clearInterval(timer);window.removeEventListener('focus',update)}
  },[])
  const staff = role==='teacher' || role==='admin'
  const [drafts,setDrafts] = useState({})
  const daily = new Map(records.filter(r=>r.kind==='Attendance' && r.date===date).map(r=>[r.student,r]))
  const changes = students.flatMap(({id:student})=>{
    const draft = drafts[date]?.[student]
    if (!draft || daily.has(student)) return []
    const {value,arrivalTime} = draft
    return [{student,value,arrivalTime:value==='Late Coming'?arrivalTime:undefined}]
  })
  async function save(selected) {
    const missing = selected.filter(row=>row.value==='Late Coming' && !row.arrivalTime)
    if (missing.length) setDrafts(prev=>{
      const next = {...prev[date]}
      for (const {student} of missing) next[student] = {...next[student],error:true}
      return {...prev,[date]:next}
    })
    const rows = selected.filter(row=>row.value!=='Late Coming' || row.arrivalTime)
    if (rows.length && await run({action:'saveRows',kind:'Attendance',date,rows}))
      setDrafts(prev=>{
        const remaining = {...prev[date]}
        for (const row of rows) delete remaining[row.student]
        return {...prev,[date]:remaining}
      })
  }
  return <>
    <div className="row my-4">
      <DateField date={date} setDate={setDate} max={today} label="Attendance date"/>
      {staff && <button disabled={busy || !changes.length} onClick={()=>save(changes)}>{tr('Save All')}</button>}
    </div>
    <Sheet title={tr('Attendance')} columns={[tr('Student'),tr('Date'),tr('Attendance')]}>
      {!students.length && <tr><td colSpan={3}>{tr('No students available.')}</td></tr>}
      {students.map(student=>{
        const item = daily.get(student.id)
        const draft = drafts[date]?.[student.id]
        const change = changes.find(row=>row.student===student.id)
        const update = patch=>setDrafts(prev=>({...prev,[date]:{...prev[date],[student.id]:{
          value:item?.value,arrivalTime:item?.arrivalTime || '',...prev[date]?.[student.id],...patch,error:false
        }}}))
        return <AttendanceRow key={student.id} {...{student,date,item,staff,draft,update,busy}}
          changed={!!change} onSave={()=>save([change])}/>
      })}
    </Sheet>
  </>
}
