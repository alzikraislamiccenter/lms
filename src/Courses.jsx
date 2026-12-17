import { useTranslation } from './language.js'
import { validPhone } from './enrollment.js'
import { Branch, BranchSelect } from './Branch.jsx'
import { useState } from 'react'

export function Track({fixedDate, course, student, track, entries, canAdd, admin, actions, run}) {
  const tr = useTranslation()
  const [editing, setEditing] = useState(null)
  const [localDate] = useState(() => {
    const today = new Date()
    return new Date(today - today.getTimezoneOffset()*60000).toISOString().slice(0,10)
  })
  const body = {action:'record', kind:'Progress', course:course.id, student:student.id, track}
  return <div className="mt-4 rounded-xl bg-emerald-50/60 p-4">
    <h3>{tr(track)}</h3>
    {entries.length === 0 && <span>{tr('No entries yet')}</span>}
    {entries.map(entry => <div key={entry.id} className="row py-2">
      <div><time className="font-semibold">{entry.date}</time> · {entry.value}</div>
      {(admin || canAdd) && actions(entry, {...body,id:entry.id}, 'value', true, () => setEditing(entry))}
    </div>)}
    {(canAdd || (admin && editing)) && <form key={editing?.id || 'new'} onSubmit={async e => {
      e.preventDefault()
      const form = e.currentTarget
      if (await run({...body,id:editing?.id,...Object.fromEntries(new FormData(form))})) {
        form.reset()
        setEditing(null)
      }
    }}>
      <input type={fixedDate ? "hidden" : "date"} name="date" aria-label={tr('Progress date')} defaultValue={fixedDate || editing?.date || localDate} required/>
      <input className="min-w-0 grow" name="value" placeholder={tr(track)+' '+tr('notes')} defaultValue={editing?.value} maxLength={500} required/>
      <button>{tr(editing ? 'Save changes' : 'Add progress')}</button>
      {editing && <button type="button" onClick={() => setEditing(null)}>{tr('Cancel')}</button>}
    </form>}
  </div>
}

export default function Courses({data}) {
  const tr = useTranslation()
  return <ul className="mt-4 space-y-3 font-semibold">
    {data.courses.filter(c=>!c.legacy).map(c=>
      <li key={c.id}>{c.name} — {tr(c.active?'Active':'Inactive')}</li>)}
  </ul>
}

function AddTeacher({courses,run}) {
  const tr = useTranslation()
  const [open,setOpen] = useState(false)
  const [error,setError] = useState('')
  if (!open) return <button className="my-3" onClick={()=>setOpen(true)}>{tr('+ Add Teacher')}</button>
  return <form className="grid! sm:grid-cols-2 gap-4 mb-5" onSubmit={async e=>{
    e.preventDefault()
    const {name,contact,course,status,branch} = Object.fromEntries(new FormData(e.currentTarget))
    if (!name.trim()) return setError('Enter a teacher name.')
    if (!validPhone(contact.trim())) return setError('Enter a Pakistani phone number, e.g. 03001234567.')
    const selected = courses.find(c=>c.active && c.id===course)
    if (!selected) return setError('Select course')
    if (!confirm(name.trim()+' — '+selected.name+'\n'+tr('Save this permanent course assignment?'))) return
    setError('')
    if (await run({action:'addTeacher',name,contact,course,branch:Number(branch),active:status==='active'})) setOpen(false)
  }}>
    <label>{tr('Teacher name *')}<input className="w-full" name="name" maxLength={500} required/></label>
    <label>{tr('Contact number *')}<input className="w-full" name="contact" type="tel" maxLength={30} required/></label>
    <label>{tr('Assigned course *')}<select className="w-full" name="course" required defaultValue="">
      <option disabled value="">{tr('Select course')}</option>
      {courses.filter(c=>c.active).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
    </select></label>
    <BranchSelect/>
    <label>{tr('Account status *')}<select className="w-full" name="status" required>
      <option value="active">{tr('Active')}</option><option value="inactive">{tr('Inactive')}</option>
    </select></label>
    <small className="sm:col-span-2">{tr('This saves a demo profile only. Logins are configured separately on the server.')}</small>
    {error && <div role="alert" className="text-red-800 sm:col-span-2">{tr(error)}</div>}
    <div className="actions"><button>{tr('Save teacher')}</button>
      <button type="button" className="danger" onClick={()=>{setOpen(false);setError('')}}>{tr('Cancel')}</button>
    </div>
  </form>
}

export function Teachers({data,run}) {
  const tr = useTranslation()
  const {teachers,courses} = data
  const roster = teachers
  return <section>
    {data.role==='admin' && <AddTeacher courses={courses} run={run}/>}
    {roster.length === 0 && <p>{tr('No teachers assigned.')}</p>}
    <div className="history-scroll" tabIndex={0}>
      <table aria-label={tr('Teachers')}>
        <thead><tr>
          <th scope="col" className="capitalize">{tr('Teacher name *').replace(' *','')}</th>
          <th scope="col" className="capitalize">{tr('Assigned course *').replace(' *','')}</th>
          <th scope="col">{tr('Branch')}</th>
        </tr></thead>
        <tbody>{roster.map(t => <tr key={t.id}>
          <td>{t.name}</td>
          <td>{courses.find(c=>c.id===t.course && !c.legacy)?.name || t.courseLabel || courses.find(c=>c.id===t.course)?.name || '—'}</td>
          <td><Branch value={t.branch}/></td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>
}

