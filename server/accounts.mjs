import { randomUUID } from 'node:crypto'
import { passwordHash, verifyPassword, issueCookie } from './auth.mjs'
import { check, fail } from './db.mjs'
import { schoolAction } from './school.mjs'
import { loginHistory } from './history.mjs'
import { reportAction } from './reports.mjs'

const usernameOK = name => typeof name==='string' && /^[A-Za-z0-9_-]{1,64}$/.test(name)
const passwordOK = value => typeof value==='string' && value.length>=12 && value.length<=256
const publicAccount = a => ({id:a.id,username:a.username,role:a.role,active:a.active,
  teacherId:a.teacher_id,courseId:a.course_id,links:a.student_id?[a.student_id]:[]})
async function accounts(db) {
  return (await db.query('SELECT * FROM accounts ORDER BY created_at,id')).map(publicAccount)
}
async function pending(db) {
  return (await db.query("SELECT id,username,requested FROM account_requests WHERE status='pending' ORDER BY created_at,id"))
}
export async function claimUsername(tx,username,kind,id) {
  const rows=await tx.query(`INSERT INTO username_claims (username,owner_kind,owner_id)
    VALUES (lower($1),$2,$3) ON CONFLICT (username) DO NOTHING RETURNING username`,[username,kind,id])
  check(rows.length===1,409)
}
async function insertAccount(db,{username,role,password,hash,studentId,courseId,teacherId}) {
  check(usernameOK(username) && ['teacher','parent','student'].includes(role) && (hash || passwordOK(password)),400)
  check(role==='teacher' ? !!courseId : !!studentId,400)
  const id=randomUUID()
  const passwordHashValue=hash||await passwordHash(password)
  try {
    await db.transaction(async tx=>{
      await claimUsername(tx,username,'account',id)
      await tx.query(`INSERT INTO accounts (id,username,role,password_hash,teacher_id,course_id,student_id,session_version)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id,username,role,passwordHashValue,role==='teacher'?(teacherId||'account-'+id):null,
          role==='teacher'?courseId:null,role==='teacher'?null:studentId,randomUUID()])
    })
  } catch (error) { if (error.code==='23505') fail(409); throw error }
}
async function checkLink(db,role,link,admin) {
  const view=await schoolAction(db,{action:'view'},admin,await accounts(db))
  check(typeof link==='string' && (role==='teacher'
    ? view.courses.some(c=>c.id===link && c.active)
    : view.students.some(s=>s.id===link)),400)
}
export function accountService(db) {
  async function view(user) {
    const result=await schoolAction(db,{action:'view'},publicAccount(user),await accounts(db))
    if (user.role==='admin') {
      result.pendingAccounts=await pending(db)
      result.superAdmin=user.is_super_admin
    }
    return result
  }
  async function signup({username,password,portal}) {
    check(['teacher','parent','student'].includes(portal),403)
    check(usernameOK(username) && passwordOK(password),400)
    const id=randomUUID(),hash=await passwordHash(password)
    try {
      await db.transaction(async tx=>{
        await claimUsername(tx,username,'request',id)
        await tx.query(`INSERT INTO account_requests (id,username,requested,status,password_hash)
          VALUES ($1,$2,$3,'pending',$4)`,[id,username,portal,hash])
      })
    } catch(error) { if(error.code==='23505') fail(409); throw error }
    return {status:'pending'}
  }
  async function signIn({username,password,portal}) {
    const [user]=await db.query('SELECT * FROM accounts WHERE username=$1 AND active=true',[username])
    // Retain the scrypt work for unknown usernames.
    check(await verifyPassword(password,user?.password_hash || '0'.repeat(32)+':'+'0'.repeat(64)),401)
    check(user.role===portal,403)
    const result=await view(user)
    await loginHistory(db).record(user)
    return {view:result,cookie:await issueCookie(user,db)}
  }
  async function handle(body,user) {
    check(user,401)
    const admin=user.role==='admin'
    if (body.action==='loginHistory') return loginHistory(db).read(user,body.before)
    if (body.action==='createAccount') {
      check(user.is_super_admin)
      check(['teacher','parent'].includes(body.role),400)
      await checkLink(db,body.role,body.link,user)
      await insertAccount(db,{username:body.username,role:body.role,password:body.password,
        ...(body.role==='teacher'?{courseId:body.link}:{studentId:body.link})})
      return view(user)
    }
    if (body.action==='resetPassword') {
      check(admin && passwordOK(body.password))
      const rows=await db.query(`UPDATE accounts SET password_hash=$1,session_version=$2
        WHERE id=$3 AND role<>'admin' RETURNING id`,[await passwordHash(body.password),randomUUID(),body.id])
      check(rows.length)
      await db.query('DELETE FROM auth_sessions WHERE account_id=$1',[body.id])
      return view(user)
    }
    if (['reportSettings','saveReport','testReport'].includes(body.action)) {
      check(admin)
      return reportAction(db,body)
    }
    if (body.action==='approveAccount' || body.action==='rejectAccount') {
      check(admin)
      if (body.action==='approveAccount') {
        check(['teacher','parent','student'].includes(body.role),400)
        await checkLink(db,body.role,body.link,user)
      }
      try {
        await db.transaction(async tx=>{
          const [request]=await tx.query("SELECT * FROM account_requests WHERE id=$1 AND status='pending' FOR UPDATE",[body.id])
          check(request,409)
          if (body.action==='rejectAccount') {
            await tx.query("UPDATE account_requests SET status='rejected',password_hash=NULL WHERE id=$1",[body.id])
            await tx.query("DELETE FROM username_claims WHERE username=lower($1) AND owner_kind='request' AND owner_id=$2",
              [request.username,request.id])
            return
          }
          const id=randomUUID()
          const teacherId=body.role==='teacher'?'account-'+id:null
          const claimed=await tx.query(`UPDATE username_claims SET owner_kind='account',owner_id=$3
            WHERE username=lower($1) AND owner_kind='request' AND owner_id=$2 RETURNING username`,
            [request.username,request.id,id])
          check(claimed.length===1,409)
          await tx.query(`INSERT INTO accounts (id,username,role,password_hash,teacher_id,course_id,student_id,session_version)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [id,request.username,body.role,request.password_hash,teacherId,
              body.role==='teacher'?body.link:null,body.role==='teacher'?null:body.link,randomUUID()])
          await tx.query(`UPDATE account_requests SET status='approved',role=$2,teacher_id=$3,
            course_id=$4,student_id=$5,password_hash=NULL WHERE id=$1`,
            [body.id,body.role,teacherId,body.role==='teacher'?body.link:null,
              body.role==='teacher'?null:body.link])
        })
      } catch(error) { if(error.code==='23505') fail(409); throw error }
      return view(user)
    }
    check(body.action!=='assign')
    const result=await schoolAction(db,body,publicAccount(user),await accounts(db))
    if(admin) {
      result.pendingAccounts=await pending(db)
      result.superAdmin=user.is_super_admin
    }
    return result
  }
  return {signup,signIn,handle}
}
