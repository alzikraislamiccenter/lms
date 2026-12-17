import { getStore } from '@netlify/blobs'
import { randomUUID } from 'node:crypto'
import { authConfig, passwordHash } from './auth.mjs'
import { loginHistory } from './history.mjs'
import { persistentSchool } from './school.mjs'
import { reportAction } from './reports.mjs'

const roles = ['teacher','parent','student']
const check = (ok,status=403) => {
  if (!ok) throw Object.assign(new Error(),{status})
}

export function dashboard(json,secret,options={}) {
  const base = authConfig(json,secret)
  const reserved = new Set(base.accounts.map(a=>a.username.toLowerCase()))
  const school = persistentSchool(options)

  return async function load() {
    const store = getStore({name:'ziqra-accounts',consistency:'strong',...options})
    const snapshot = await store.getWithMetadata('directory',{type:'json'})
    const rows = snapshot?.data ?? []
    const approved = rows.filter(r=>r.status==='approved' && !reserved.has(r.username.toLowerCase()))
    const history = loginHistory(options)
    const overrides = rows.filter(r=>r.status==='password-reset')
    const auth = authConfig(json,secret,approved,overrides)
    async function save() {
      // Concurrent submissions and decisions must never overwrite each other.
      const condition = snapshot ? {onlyIfMatch:snapshot.etag} : {onlyIfNew:true}
      const result = await store.setJSON('directory',rows,condition)
      check(result.modified,409)
    }
    async function signup({username,password,portal}) {
      check(roles.includes(portal))
      check(typeof username==='string' && /^[a-zA-Z0-9_-]{1,64}$/.test(username) &&
        typeof password==='string' && password.length>=12 && password.length<=256,400)
      const name = username.toLowerCase()
      check(!reserved.has(name) && !rows.some(r=>r.username.toLowerCase()===name),409)
      rows.push({id:randomUUID(),username,requested:portal,status:'pending',hash:await passwordHash(password)})
      await save()
      return {status:'pending'}
    }
    async function handle(body,user) {
      check(user,401)
      const {action,id,role,link} = body
      const admin = user.role==='admin'
      if (action==='loginHistory') return history.read(user,body.before)
      if (action==='resetPassword') {
        check(admin)
        const target = auth.accounts.find(a=>a.id===id)
        check(target && roles.includes(target.role))
        check(typeof body.password==='string' && body.password.length>=12 && body.password.length<=256,400)
        let row = approved.find(r=>r.username===id)
        if (!row) {
          // An environment credential change supersedes an earlier reset.
          const source = JSON.parse(json).find(a=>a.username===id)
          row = overrides.find(r=>r.username===id)
          if (!row) {
            row = {username:id,status:'password-reset'}
            rows.push(row)
          }
          row.sourceSalt = source.hash.split(':')[0]
        }
        row.hash = await passwordHash(body.password)
        row.resetVersion = randomUUID()
        await save()
        return (await load()).handle({action:'view'},user)
      }
      if (['reportSettings','saveReport','testReport'].includes(action)) {
        check(admin)
        return reportAction(body,options)
      }
      const view = () => school({action:'view'},user,auth.accounts)
      let result
      if (action==='approveAccount' || action==='rejectAccount') {
        check(admin)
        const row = rows.find(r=>r.id===id && r.status==='pending')
        check(row,409)
        if (action==='rejectAccount') {
          row.status='rejected'
          delete row.hash
        } else {
          check(roles.includes(role) && !reserved.has(row.username.toLowerCase()))
          const data = await view()
          if (role==='teacher') {
            check(data.courses.some(c=>c.active && c.id===link),400)
            row.teacherId = 'signup-'+row.id
            row.courseId = link
          } else {
            check(data.students.some(s=>s.id===link),400)
            row.studentId = link
          }
          row.role=role
          row.status='approved'
        }
        await save()
        return (await load()).handle({action:'view'},user)
      }
      check(action!=='assign')
      result = await school(body,user,auth.accounts)
      if (admin) result.pendingAccounts = rows.filter(r=>r.status==='pending')
        .map(({id,username,requested})=>({id,username,requested}))
      return result
    }
    async function signIn({username,password,portal}) {
      const cookie = await auth.login(username,password)
      check(cookie,401)
      const user = auth.accounts.find(a=>a.username===username)
      check(user.role===portal)
      const view = await handle({action:'view'},user)
      await history.record(user)
      return {view,user,cookie}
    }
    return {auth,signup,handle,signIn}
  }
}
