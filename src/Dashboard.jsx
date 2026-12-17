import { useTranslation } from './language.js'
import { useState } from 'react'

const paths = {
  Dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  Students: 'M15 21v-2a6 6 0 0 0-12 0v2 M9 3a4 4 0 1 0 .01 0 M16 4a4 4 0 0 1 0 7 M17 14q5 1 5 7',
  Attendance: 'M5 5h14q2 0 2 2v13H3V7q0-2 2-2 M7 3v4 M17 3v4 M3 10h18 M8 15l3 2 5-4',
  Performance: 'M3 20h18 M6 16v-4 M12 16V8 M18 16V4',
  History: 'M3 11a9 9 0 1 1 2 7 M3 5v6h6 M12 7v6l4 2',
  Announcements: 'M3 10v5h5l12 5V4L8 10z M8 10v5 M5 15l2 6h3l-2-6',
  'Deletion requests': 'M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h3',
  Accounts: 'M12 2l9 4v6q-1 7-9 10-8-3-9-10V6z M8 12l3 3 5-6',
  Search: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M16 16l6 6',
  Exit: 'M10 3H4v18h6 M9 12h12l-5-5 M21 12l-5 5',
  Teachers: 'M3 3h18v12H11 M7 8a3 3 0 1 0 .01 0 M2 21v-1a5 5 0 0 1 10 0v1 M14 8h4',
  Book: 'M2 5q5-2 10 2 5-4 10-2v14q-5-2-10 2-5-4-10-2z M12 7v14',
  Arrow: 'M5 19 19 5 M6 5h13v13'
}
export function Icon({name}) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name === 'Courses' ? 'Book' : name]}/></svg>
}

export default function Dashboard({data, go}) {
  const tr = useTranslation()
  const {role, username, students, records, requests, posts} = data
  const admin = role === 'admin'
  const staff = admin || role === 'teacher'
  const parent = role === 'parent'
  const [query,setQuery] = useState('')
  const [filters,setFilters] = useState({})
  const [from,setFrom] = useState('')
  const [to,setTo] = useState('')
  // The demo API has no cohort fields. Keep example enrollment details local.
  const cohorts = students.map((s,i) => ({
    ...s, year:'2026–27', grade:'Class ' + (1+i%3), section:'Section ' + (i%2 ? 'B':'A'),
    enrolled: '2026-0' + (4+i%6) + '-01'
  }))
  const cohort = cohorts.filter(s => Object.entries(filters).every(([k,v]) => !v || s[k]===v)
    && (!from || s.enrolled>=from) && (!to || s.enrolled<=to))
  const term = query.trim().toLowerCase()
  const matches = cohort.filter(s => s.name.toLowerCase().includes(term))
  const group = matches.length ? matches : cohort
  const ids = new Set(group.map(s=>s.id))
  const rows = records.filter(r=>ids.has(r.student))
  const attendance = rows.filter(r=>r.kind==='Attendance')
  const performance = rows.filter(r=>r.kind==='Performance')
  const count = list => new Set(list.map(r=>r.student)).size
  const review = (requests || []).filter(q=>group.length===students.length || ids.has(q.student))
  const status = value => review.filter(q=>q.status===value).length
  const cards = staff ? [
    [admin?'Total students':'Assigned students',group.length,'Students'],
    ['Classes',new Set(group.map(s=>s.grade)).size,'Students'],
    ['Sections',new Set(group.map(s=>s.section)).size,'Students'],
    ['History entries',group.reduce((n,s)=>n+s.history.length,0),'History'],
    ['Attendance entries',attendance.length,'Attendance'],
    ['With attendance',count(attendance),'Attendance'],
    ['Performance entries',performance.length,'Performance'],
    ['With performance',count(performance),'Performance'],
    ['Deletion requests',review.length,'Deletion requests'],
    ['Pending review',status('Pending'),'Deletion requests'],
    ['Approved requests',status('Approved'),'Deletion requests'],
    ['Rejected requests',status('Rejected'),'Deletion requests']
  ] : [
    ['Performance entries',performance.length,'Performance'],
    ...(parent ? [['Announcements',posts.length,'Announcements'],['My comments',posts.reduce((n,p)=>n+p.comments.length,0),'Announcements']]
      : [['Attendance entries',attendance.length,'Attendance'],['History entries',group[0]?.history.length || 0,'History']])
  ]
  const visible = cards.filter(([label,,page])=>matches.length || (tr(label)+' '+tr(page)).toLowerCase().includes(term))
  const shortcuts = staff ? ['Students',admin?'Accounts':'Deletion requests'] : ['Performance',parent?'Announcements':'History']
  return <>
    <div className="titlebar"><h1>{tr('Dashboard')}</h1>
      <label className="search"><Icon name="Search"/><input type="search" placeholder={tr(staff?'Search students or metrics':'Search metrics')} value={query} onChange={e=>setQuery(e.target.value)}/></label>
    </div>
    <div className="welcome">
      <h2>{tr('Welcome back,')} {username}!</h2>
      <p>{admin?tr('Your institute at a glance.'):staff?tr('An overview of your assigned students.'):(students[0]?.name || tr('No student linked'))}</p>
      <div className="actions">{[...shortcuts,'Courses'].map(p=><button key={p} onClick={()=>go(p)}>{staff && (admin || p==='Students')?tr('Manage')+' ':''}{tr(p)}<Icon name="Arrow"/></button>)}</div>
    </div>
    {staff && <div className="filters">
      {Object.entries({year:'Academic year',grade:'Class',section:'Section'}).map(([key,label])=>
        <label key={key}>{tr(label)}<select value={filters[key] || ''} onChange={e=>setFilters({...filters,[key]:e.target.value})}>
          <option value="">{tr(key==='grade'?'All classes':key==='year'?'All years':'All sections')}</option>
          {[...new Set(cohorts.map(s=>s[key]))].map(v=><option key={v}>{v}</option>)}
        </select></label>)}
      <label>{tr('Enrolled from')}<input type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)}/></label>
      <label>{tr('Enrolled to')}<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label>
      <button onClick={()=>{setFilters({});setFrom('');setTo('');setQuery('')}}>{tr('Reset')}</button>
    </div>}
    <div className="row overview"><h2>{tr(admin?'Institute overview':staff?'Class overview':'My overview')}</h2>
      <small>{tr(staff?'Demo year, classes, sections and enrollment dates':'Local demo')}</small></div>
    {term && matches.length>0 && <p>{matches.map(s=>s.name).join(', ')}</p>}
    <div className="metrics">{visible.map(([label,value,page])=>
      <button key={label} onClick={()=>go(page)}>
        <span><Icon name={page}/></span><Icon name="Arrow"/>
        <b>{value}</b>{tr(label)}
      </button>)}</div>
    {!visible.length && <p>{tr('No results found.')}</p>}
  </>
}
