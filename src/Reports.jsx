import { useTranslation } from './language.js'
import { useEffect, useState } from 'react'

export default function Reports({api}) {
  const tr = useTranslation()
  const [saved,setSaved] = useState(null)
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState('')
  const [dirty,setDirty] = useState(false)
  useEffect(()=>{
    let active = true
    api({action:'reportSettings'}).then(({settings})=>{
      if (active) setSaved(settings || {})
    }).catch(()=>{ if (active) setMessage('Could not load report settings. Reopen this page to retry.') })
    return ()=>{active=false}
  },[api])

  async function request(body) {
    setBusy(true)
    setMessage('')
    try {
      const {settings} = await api(body)
      setSaved(settings)
      setDirty(false)
      setMessage(body.action==='testReport' ? 'Resend accepted the test email. Check your inbox and spam folder.' : 'Report settings saved.')
    } catch (error) {
      setMessage(error.message==='503' ? 'Email service is not configured. Check the Netlify email variables.'
        : body.action==='testReport' ? 'Test email failed. Check the sender domain, recipient and Resend configuration.'
        : 'Could not save settings. Check the email and time, then retry.')
    } finally { setBusy(false) }
  }

  return <section>
    <h3>{tr('Daily email report')}</h3>
    <p>{tr('Attendance, performance and history for the current day up to the selected time in Asia/Karachi.')}</p>
    {saved && <form onChange={()=>{setDirty(true);setMessage('')}} onSubmit={e=>{
      e.preventDefault()
      const fields = new FormData(e.currentTarget)
      request({action:'saveReport',email:fields.get('email').trim(),time:fields.get('time'),enabled:fields.has('enabled')})
    }}>
      <fieldset disabled={busy}>
        <label>{tr('Admin email')}<input className="block" type="email" name="email" defaultValue={saved.email} required/></label>
        <label>{tr('Report time')}<input className="block" type="time" name="time" defaultValue={saved.time || '18:00'} required/></label>
        <label><input name="enabled" type="checkbox" defaultChecked={saved.enabled ?? true}/> Daily delivery</label>
      </fieldset>
      <button disabled={busy}>{tr('Save settings')}</button>
      <button type="button" className="disabled:opacity-50" disabled={busy || dirty || !saved.email}
        onClick={()=>request({action:'testReport'})}>{tr('Send test email')}</button>
    </form>}
    <div role="status">{tr(busy?'Working…':message)}</div>
    <small>{tr('Save changes before testing. Test emails contain no student data.')}</small>
  </section>
}
