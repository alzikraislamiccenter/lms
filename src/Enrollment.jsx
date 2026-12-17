import { useTranslation } from './language.js'
import { useState } from 'react'
import { fields, enrollmentError } from './enrollment.js'
import { BranchSelect } from './Branch.jsx'

export default function Enrollment({courses, run, busy}) {
  const tr = useTranslation()
  const [enrollmentId,setEnrollmentId] = useState(null)
  const [error,setError] = useState('')
  const active = courses.filter(c => c.active)
  if (!enrollmentId) return <button className="my-3" onClick={()=>setEnrollmentId(crypto.randomUUID())}>{tr('+ Add Student')}</button>
  return <section>
    <h3>{tr('Add Student')}</h3>
    <small>{tr('Demo only · Use fictional details. All fields marked * are required.')}</small>
    <form className="grid! gap-4 sm:grid-cols-2" noValidate autoComplete="off" onSubmit={async e=>{
      e.preventDefault()
      if (busy) return
      const values = Object.fromEntries(new FormData(e.currentTarget))
      values.branch = Number(values.branch)
      const message = enrollmentError(values) || (![1,2].includes(values.branch) ? 'Select branch' : '')
      setError(message)
      if (!message && await run({action:'student', enrollmentId, ...values})) setEnrollmentId(null)
    }}>
      {Object.entries(fields).map(([key,label])=><label key={key} className={key==='address'?'sm:col-span-2':''}>
        {tr(label)} *
        {key==='course' ? <select className="mt-1 w-full" name={key} required defaultValue={active.length===1?active[0].id:''}>
          <option disabled value="">{tr('Select a course')}</option>
          {active.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
        </select> : <input className="mt-1 w-full" name={key} required maxLength={500}
          type={['emergency','contact'].includes(key)?'tel':'text'} placeholder={key==='cnic'?'12345-1234567-1':undefined}/>}
      </label>)}
      <BranchSelect/>
      {error && <div role="alert" className="text-red-800 sm:col-span-2">{tr(error)}</div>}
      <div className="actions"><button disabled={busy}>{tr('Save student')}</button>
        <button type="button" disabled={busy} className="danger" onClick={()=>{setEnrollmentId(null);setError('')}}>{tr('Cancel')}</button>
      </div>
    </form>
  </section>
}
