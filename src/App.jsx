import { performanceResult, useTranslation, Translation, useLanguage } from './language.js'
import HistorySummary from './HistorySummary.jsx'
import Performance from './Performance.jsx'
import Reports from './Reports.jsx'
import Attendance from './Attendance.jsx'
import Enrollment from './Enrollment.jsx'
import StudentRow from './StudentRow.jsx'
import Courses, { Teachers } from './Courses.jsx'
import Dashboard, { Icon } from './Dashboard.jsx'
import { useEffect, useState } from 'react'
import { portalForPath } from './portal.js'
import './App.css'

const adminPath = '/mmm%20amir'
const path = location.pathname.replace(/\/$/, '')
if (!path || path === '/admin') history.replaceState(null, '', adminPath + location.search + location.hash)
const portal = portalForPath(path)
const portalName = portal[0].toUpperCase() + portal.slice(1)
const wrongRole = 'This account does not have ' + portalName + ' access. Use your assigned login URL.'

async function api(body) {
  const response = await fetch('/api', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({...body,portal})
  })
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

function AccountRequest({request,data,run,busy}) {
  const tr = useTranslation()
  const [role,setRole] = useState(request.requested)
  const options = role==='teacher' ? data.courses.filter(c=>c.active) : data.students
  return <section>
    <h3>{request.username} · {tr('Requested')} {tr(request.requested)}</h3>
    <form onSubmit={e=>{
      e.preventDefault()
      const link = new FormData(e.currentTarget).get('link')
      if (role==='teacher' && !confirm(request.username+' — '+options.find(c=>c.id===link)?.name+'\n'+tr('Save this permanent course assignment?'))) return
      run({action:'approveAccount',id:request.id,role,link})
    }}>
      <select aria-label={tr('Approved role')} value={role} onChange={e=>setRole(e.target.value)}>
        {['teacher','parent','student'].map(r=><option key={r} value={r}>{tr(r)}</option>)}
      </select>
      <select aria-label={tr('Link profile')} key={role} name="link" required defaultValue="">
        <option value="">{tr(role==='teacher'?'Select course':'Select student')}</option>
        {options.map(o=><option key={o.id} value={o.id}>{o.name}{role!=='teacher' && ' · '+o.id}</option>)}
      </select>
      <button disabled={busy}>{tr('Approve')}</button>
      <button className="danger" type="button" disabled={busy}
        onClick={()=>run({action:'rejectAccount',id:request.id})}>{tr('Reject')}</button>
    </form>
  </section>
}

function CreateAccount({data,run,busy}) {
  const tr=useTranslation()
  const [role,setRole]=useState('teacher')
  const options=role==='teacher'?data.courses.filter(c=>c.active):data.students
  return <section>
    <h2>{tr('Create login account')}</h2>
    <form onSubmit={async e=>{
      e.preventDefault()
      const form=e.currentTarget
      const fields=new FormData(form)
      if(fields.get('password')!==fields.get('confirmation')) {
        form.elements.confirmation.setCustomValidity(tr('Passwords do not match.'))
        form.elements.confirmation.reportValidity()
        return
      }
      if(await run({action:'createAccount',username:fields.get('username').trim(),password:fields.get('password'),
        role,link:fields.get('link')})) form.reset()
    }}>
      <select aria-label={tr('Role')} value={role} onChange={e=>setRole(e.target.value)}>
        <option value="teacher">{tr('teacher')}</option><option value="parent">{tr('parent')}</option>
      </select>
      <label>{tr('Username')}<input name="username" required pattern="[A-Za-z0-9_\-]{1,64}" autoComplete="off"/></label>
      <select name="link" key={role} required aria-label={tr('Link profile')} defaultValue="">
        <option value="">{tr(role==='teacher'?'Select course':'Select student')}</option>
        {options.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <label>{tr('Password')}<input name="password" type="password" required minLength={12} maxLength={256} autoComplete="new-password"/></label>
      <label>{tr('Confirm password')}<input name="confirmation" type="password" required autoComplete="new-password"
        onInput={e=>e.target.setCustomValidity('')}/></label>
      <button disabled={busy}>{tr('Create account')}</button>
    </form>
  </section>
}

function Branding() {
  return <><img src="/al-zikra.jpg" alt="" width="52" height="52"/><span>Al-Zikra Islamic Center</span></>
}

export default function App() {
  const [data, setData] = useState(null)
  const [historyVersion,setHistoryVersion] = useState(0)
  const [signup,setSignup] = useState(false)
  const [page, setPage] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(true)
  useEffect(() => {
    let active = true
    api({action:'view'}).then(result=>{
      if (active) setData(result)
    }).catch(error=>{
      if (active && error.message !== '401') setMessage(error.message === '403' ? wrongRole : 'Sign-in unavailable. Check the server configuration.')
    }).finally(()=>{ if (active) setBusy(false) })
    return () => { active = false }
  }, [])

  function signIn(e) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    run({action:'login',username:form.get('username').trim(),password:form.get('password')})
  }

  async function requestAccount(e) {
    e.preventDefault()
    const form = e.currentTarget
    const fields = new FormData(form)
    setBusy(true)
    setMessage('')
    try {
      await api({action:'signup',username:fields.get('username').trim(),password:fields.get('password')})
      form.reset()
      setSignup(false)
      setMessage('Request submitted. You can sign in after Admin approval.')
    } catch (error) {
      setMessage(error.message==='409' ? 'Username unavailable. Choose another or check with Admin.'
        : error.message==='429' ? 'Too many attempts. Try again later.' : 'Could not submit the request. Check your details and try again.')
    } finally { setBusy(false) }
  }

  async function run(body) {
    if (busy) return false
    setBusy(true)
    setMessage('')
    try {
      if (body.action === 'logout') {
        await api(body)
        setData(null)
        setPage('')
        return true
      }
      const result = await api(body)
      if (body.action==='login') onLogin(result.username)
      setData(result)
      if (!['login','view','readRequests'].includes(body.action)) setMessage('Saved')
      return true
    } catch (error) {
      if (error.message === '401' || (!data && error.message === '403')) {
        setData(null)
        setPage('')
        setMessage(error.message === '403' ? wrongRole : body.action === 'login' ? 'Invalid username or password.' : 'Session expired. Sign in again.')
      } else if (body.action === 'login') {
        setMessage(error.message === '429' ? 'Too many attempts. Try again later.' : 'Sign-in unavailable. Check the server configuration.')
      } else if (body.action==='saveRows') setMessage('Save failed. Your changes are still here. Please retry.')
      else if (body.kind === 'Attendance') setMessage('Attendance could not be saved. Refresh to check the latest mark and your permissions.')
      else setMessage(error.message === '409' ? 'Already assigned or pending.' : 'Request failed. Check your connection and access, then retry.')
      return false
    } finally {
      setBusy(false)
    }
  }
  const {role, username, students, posts, accounts, requests} = data || {}
  const {language,choose,onLogin,tr} = useLanguage(username)
  const switcher = <select className="language" aria-label="Language / زبان" value={language} onChange={e=>choose(e.target.value)}>
    <option value="en" lang="en">English</option><option value="ur" lang="ur">اردو</option>
  </select>
  const admin = role === 'admin'
  const staff = admin || role === 'teacher'
  const pending = data?.pendingAccounts || []
  const unread = (requests?.filter(q=>q.unread).length || 0) + pending.length
  useEffect(() => {
    if (!staff || busy) return
    let active = true
    const timer = setInterval(async () => {
      try {
        const result = await api({action:'notifications'})
        if (active) setData(prev => prev?.username === username ? {...prev, requests:result.requests, pendingAccounts:result.pendingAccounts} : prev)
      } catch { /* Retry on the next poll. */ }
    }, 10000)
    return () => { active = false; clearInterval(timer) }
  }, [staff, busy, username])
  const pages = ['Dashboard','Courses',
    ...(staff ? ['Students'] : []), 'Attendance', 'Performance',
    'History', ...(posts ? ['Announcements'] : []),
    ...(requests ? ['Deletion requests'] : []), ...(admin ? ['Teachers','Accounts','Login History','Daily Report'] : [])
  ]
  const current = page || pages[0]
  function add(placeholder, body, field) {
    return <form onSubmit={async e => {
      e.preventDefault()
      const form = e.currentTarget
      if (await run({...body, [field]: form.elements.entry.value})) form.reset()
    }}>
      <input name="entry" placeholder={tr(placeholder)} required maxLength={500}/>
      <button>{tr(body.action === 'comment' ? 'Comment' : 'Add')}</button>
    </form>
  }
  function actions(item, body, field, academic = false, edit) {
    if (!staff) return null
    return <div className="actions">
      {edit !== false && <button onClick={edit || (() => {
        const value = prompt(tr('Edit entry'), item[field])
        if (value) run({...body, [field]:value})
      })}>{tr('Edit')}</button>}
      {admin ? <button className="danger" onClick={() => {
        if (confirm(tr(body.action === 'student' ? 'Delete this student and all their records?' : 'Delete this entry?')))
          run({...body, action: academic ? 'delete' : body.action === 'post' ? 'removePost' : 'removeComment'})
      }}>{tr('Delete')}</button> : <button onClick={() => {
        const reason = prompt(tr('Reason for deleting')+' ' + item[field])
        if (reason) run({action:'request', id:item.id, reason})
      }}>{tr('Request deletion')}</button>}
    </div>
  }
  function go(next) {
    if (admin && next === 'Deletion requests') run({action:'readRequests'})
    setPage(next)
    setMessage('')
  }
  const status = <div role="status">{tr(busy ? 'Working…' : message)}</div>
  if (!data) {
    return <main className="access">
      <div className="intro">
        <div className="centre"><Branding/>{switcher}</div>
        <h1>Al-Zikra Islamic <br/><span>LMS System</span></h1>
        <p>{tr('Your administrator assigns access to your dashboard.')}</p>
      </div>
      <div className="feature">
        <div className="demo"><Icon name="Accounts"/> {tr(import.meta.env.DEV ? 'LOCAL DEMO' : 'Account access')}</div>
        <div hidden={signup}>
          <h2 style={{marginTop:22}}>{tr(portalName)} {tr('sign in')}</h2>
          <p>{tr(import.meta.env.DEV ? 'Use your local account to sign in.' : 'Use the username and password assigned to you.')}</p>
          <form method="post" onSubmit={signIn}>
            <label>{tr('Username')}<input name="username" autoComplete="username" placeholder={tr('Enter your username')} required/></label>
            <label>{tr('Password')}<input name="password" type="password" autoComplete="current-password" placeholder={tr('Enter your password')} required/></label>
            {message && <div role="alert">{tr(message)}</div>}
            <button disabled={busy}>{tr(busy ? 'Signing in…' : 'Sign In')}<Icon name="Arrow"/></button>
          </form>
          {portal!=='admin' && <>
            <p className="my-4 text-center">{tr('Don’t have an account?')}</p>
            <button type="button" className="w-full text-[var(--brown)]" onClick={()=>{setMessage('');setSignup(true)}}>{tr('Sign Up')}</button>
          </>}
        </div>
        {signup && <div id="panel-1">
          <h2>{tr('Request')} {tr(portalName)} {tr('access')}</h2>
          <p>{language==="ur" ? <>لاگ ان سے پہلے منتظم کی منظوری اور {portal==="teacher"?"کورس":"طالب علم کا ریکارڈ"} منسلک ہونا ضروری ہے۔</> : <>An Admin must approve your request and link your {portal==='teacher'?'course':'student record'} before you can sign in.</>}</p>
          <form method="post" onSubmit={requestAccount}>
            <label>{tr('Username')}<input required name="username" autoComplete="username" pattern="[A-Za-z0-9_\-]{1,64}" title={tr('Use letters, numbers, underscores or hyphens')}/></label>
            <label>{tr('Password')}<input required name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256} placeholder={tr('At least 12 characters')}/></label>
            {message && <div role="alert">{tr(message)}</div>}
            <button disabled={busy}>{tr('Submit request')}</button>
          </form>
          <button type="button" className="mt-4 w-full text-[var(--brown)]" onClick={()=>{setMessage('');setSignup(false)}}>{tr('Back to Sign In')}</button>
        </div>}
      </div>
    </main>
  }
  return <Translation.Provider value={tr}><div className="shell">
    <aside>
      <div className="brand"><Branding/></div>
      <nav>{pages.map(p => <button key={p} aria-pressed={p === current} onClick={() => go(p)}><Icon name={p==='Login History'?'History':p==='Daily Report'?'Attendance':p}/>{tr(p)}</button>)}</nav>
      <button className="exit" onClick={() => run({action:'logout'})}><Icon name="Exit"/>{tr('Sign out')}</button>
    </aside>
    <main>
      <header><small>Al-Zikra Islamic Center</small>
        <div className="actions">
          {switcher}
          {admin && <button className="relative" aria-label={tr('Requests')+' '+unread+' '+tr('unread')} title={tr(pending.length?'Account requests':'Deletion requests')}
            onClick={()=>go(pending.length?'Accounts':'Deletion requests')}>
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 2v2M5 11a7 7 0 0 1 14 0c0 5 2 5 2 7H3c0-2 2-2 2-7M10 21q2 2 4 0"/>
            </svg>
            {unread>0 && <span className="absolute -right-2 -top-2 rounded-full bg-lime-300 px-1.5 text-xs text-emerald-950">{unread}</span>}
          </button>}
          <button onClick={() => {
            if (current==='Login History') setHistoryVersion(v=>v+1)
            run({action:'view'})
          }}>{tr('Refresh')}</button>
          <span className="avatar">{username[0].toUpperCase()}</span>{username} · {tr(role)}
          {role==='teacher' && data.courses[0] && <small>{tr('Assigned Course')} · {data.courses[0].name}</small>}</div>
      </header>
      {status}
      <article key={current}>
        {admin && current==='Dashboard' && pending.length>0 &&
          <button onClick={()=>go('Accounts')}>{tr('Review account requests')} ({pending.length})</button>}
        {current === 'Dashboard' ? <Dashboard data={data} go={go}/> : <h1>{tr(current)}</h1>}
        {admin && current === 'Daily Report' && <Reports api={api}/>}
        {admin && current === 'Login History' && <LoginHistory key={historyVersion} busy={busy}/>}
        {current === 'Teachers' && <Teachers data={data} run={run}/>}
        {current === 'Attendance' && <Attendance data={data} run={run} busy={busy}/>}
        {current === 'Courses' && <Courses data={data} run={run} actions={actions} add={add}/>}
        {current === 'Students' && staff && <>
          {(admin || data.courses.length > 0) && <Enrollment courses={data.courses} run={run} busy={busy}/>}
          <div className="history-scroll" tabIndex={0}>
            <table aria-label={tr('Students')}>
              <thead><tr>{['Student Name','Father Name','Course Name','Branch','Mobile Number','Save','Share'].map(label=>
                <th scope="col" key={label}>{tr(label)}</th>)}</tr></thead>
              <tbody>
                {!students.length && <tr><td colSpan={7}>{tr('No students linked.')}</td></tr>}
                {students.map(student=><StudentRow key={student.id} student={student} records={data.records}
                  courses={data.courses} admin={admin} run={run} busy={busy}/>)}
              </tbody>
            </table>
          </div>
        </>}
        {current === 'Performance' && <Performance busy={busy} data={data} actions={actions} run={run} add={add}/>}
        {current === 'History' && <HistorySummary data={data}/>}
        {current === 'History' && <>
          {!students.length && <p>{tr('No students linked.')}</p>}
          {role !== 'parent' && students.map(s => <section key={s.id} className="student-history">
            <div className="row"><h3>{s.name}</h3></div>
            <div className="history-scroll" tabIndex={0}>
              <table aria-label={s.name + ' '+tr('history')}>
                <thead><tr>
                  <th scope="col">{tr('Date & Time')}</th><th scope="col">{tr('Action')}</th>
                  <th scope="col">{tr('Type')}</th><th scope="col">{tr('Details')}</th>
                </tr></thead>
                <tbody>{s.history.map((h,i) => {
                  const split = h.detail.indexOf(' · ')
                  const typed = split > 0 && h.action !== 'Renamed' && (h.action !== 'Enrolled' || h.course)
                  const type = h.kind==='Progress' ? 'Performance' : typed ? h.detail.slice(0,split) : 'Student'
                  const detail = typed && h.kind!=='Progress' ? h.detail.slice(split+3) : h.detail
                  return <tr key={i}>
                    <td><time dateTime={h.at}>{loginTime.format(new Date(h.at))}</time></td>
                    <td>{tr(h.action)}</td>
                    <td>{['Attendance','Performance','Progress','Student','Course'].includes(type) ? tr(type) : type}</td>
                    <td>{h.action==='Enrolled' && h.course ? <>{s.name} · {detail}</> : type==='Attendance' ? detail
                      .replace(/(Sabak|Sabki|Manzil) (Tick|Cross)(?= \(Ghalti | · |$)/g,
                        (_,track,result)=>track+' '+performanceResult(result,tr))
                      .split(' · ').map((part,index)=><span key={index}>{index>0 && ' · '}
                        {part==='Late Coming' ? <b className="bg-orange-100 text-orange-900 px-2 py-1">{tr(part)}</b>
                          : ['Present','Absent'].includes(part) ? tr(part) : part}
                      </span>) : detail}</td>
                  </tr>
                })}</tbody>
              </table>
            </div>
          </section>)}
        </>}
        {current === 'Announcements' && <>
          {admin && add('Institute announcement',{action:'post'},'text')}
          {posts.map(p => <section key={p.id}>
            <div className="row"><h3>{p.text}</h3>{actions(p,{action:'post',id:p.id},'text')}</div>
            {p.comments.map(c => <div className="row" key={c.id}>{c.username} · {c.text}{actions(c,{action:'comment',id:p.id,commentId:c.id},'text')}</div>)}
            {add('Write a comment',{action:'comment',id:p.id},'text')}
          </section>)}
        </>}
        {current === 'Deletion requests' && <>
          {!requests.length && <p>{tr('No requests yet.')}</p>}
          {requests.map(q => <section key={q.id}><h3>{q.label}</h3><p>{q.teacher} · {q.reason}</p><strong>{tr(q.status)}</strong>
            {admin && q.status === 'Pending' && <div className="actions">
              <button className="danger" onClick={() => confirm(tr('Approve and permanently delete?')) && run({action:'approve',id:q.id})}>{tr('Approve deletion')}</button>
              <button onClick={() => run({action:'reject',id:q.id})}>{tr('Reject')}</button></div>}
          </section>)}
        </>}
        {current === 'Accounts' && <>
          {data.superAdmin && <CreateAccount data={data} run={run} busy={busy}/>}
          <h2>{tr('Pending requests')} ({pending.length})</h2>
          {pending.map(request=><AccountRequest key={request.id} {...{request,data,run,busy}}/>)}
          <h2>{tr('Accounts')}</h2>
          {accounts.map(a => <section key={a.id}><h3>{a.username} · {tr(a.role)}</h3>
            {admin && a.role!=='admin' && <ResetPassword account={a} run={run} busy={busy}/>}
            <small>{tr(a.active ? 'Active' : 'Inactive')} {a.role==='teacher' ? data.courses.find(c=>c.id===data.teachers.find(t=>t.id===a.teacherId)?.course)?.name : a.links[0] || ''}</small>
          </section>)}
        </>}
      </article>
    </main>
  </div></Translation.Provider>
}


function ResetPassword({account,run,busy}) {
  const tr = useTranslation()
  const [open,setOpen] = useState(false)
  if (!open) return <button disabled={busy} onClick={()=>setOpen(true)}>{tr('Reset password')}</button>
  return <form method="post" onSubmit={async e=>{
    e.preventDefault()
    const form = e.currentTarget
    const {password,confirmation} = form.elements
    if (password.value!==confirmation.value) {
      confirmation.setCustomValidity(tr('Passwords do not match.'))
      confirmation.reportValidity()
      return
    }
    const pending = run({action:'resetPassword',id:account.id,password:password.value})
    form.reset()
    if (await pending) setOpen(false)
  }}>
    <label>{tr('New password')}<input type="password" name="password" required minLength={12} maxLength={256}
      autoComplete="new-password" placeholder={tr('At least 12 characters')}/></label>
    <label>{tr('Confirm password')}<input type="password" name="confirmation" required autoComplete="new-password"
      onInput={e=>e.target.setCustomValidity('')}/></label>
    <button disabled={busy}>{tr('Reset password')}</button>
    <button type="button" onClick={()=>setOpen(false)}>{tr('Cancel')}</button>
  </form>
}

const loginTime = new Intl.DateTimeFormat('en-GB',{
  timeZone:'Asia/Karachi',dateStyle:'medium',timeStyle:'medium'
})

function LoginHistory({busy}) {
  const tr = useTranslation()
  const [page,setPage] = useState(null)
  const [cursors,setCursors] = useState([null])
  const [error,setError] = useState(false)
  useEffect(()=>{
    if (busy) return
    let active = true
    const refresh = () => api({action:'loginHistory',before:cursors.at(-1)}).then(result=>{
      if (active) { setPage(result); setError(false) }
    }).catch(()=>{ if (active) setError(true) })
    refresh()
    if (cursors.length===1) window.addEventListener('focus',refresh)
    const timer = cursors.length===1 ? setInterval(refresh,15000) : undefined
    return ()=>{active=false; clearInterval(timer); window.removeEventListener('focus',refresh)}
  },[busy,cursors])
  if (error) return <p role="alert">{tr('Login history unavailable. Please refresh.')}</p>
  if (!page) return <p>{tr('Loading login history…')}</p>
  return <section>
    <small>{tr('Successful sign-ins · Asia/Karachi')}</small>
    {!page.entries.length && <p>{tr('No sign-ins recorded yet.')}</p>}
    <div className="history-scroll"><table>
      <thead><tr><th>{tr('Username')}</th><th>{tr('Role')}</th><th>{tr('Date & Time')} (Asia/Karachi)</th></tr></thead>
      <tbody>{page.entries.map(({username,role,at},index)=>
        <tr key={at+index}>
          <td>{username}</td><td>{tr(role)}</td>
          <td><time dateTime={at}>{loginTime.format(new Date(at))}</time></td>
        </tr>)}</tbody>
    </table></div>
    <div className="actions">
      {cursors.length>1 && <button onClick={()=>setCursors(cursors.slice(0,-1))}>{tr('Newer')}</button>}
      {page.next && <button onClick={()=>setCursors([...cursors,page.next])}>{tr('Older')}</button>}
    </div>
  </section>
}
