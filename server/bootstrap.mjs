import { randomUUID } from 'node:crypto'
import { passwordHash } from './auth.mjs'
import { check, fail } from './db.mjs'
import { claimUsername } from './accounts.mjs'

export async function bootstrapSuperAdmin(db,username,password) {
  check(typeof username==='string' && /^[A-Za-z0-9_-]{1,64}$/.test(username) &&
    typeof password==='string' && password.length>=12 && password.length<=256,400)
  const hash=await passwordHash(password)
  try {
    await db.transaction(async tx=>{
      await tx.query('SELECT pg_advisory_xact_lock(91227822)')
      const existing=await tx.query('SELECT 1 FROM accounts LIMIT 1')
      const completed=await tx.query('SELECT 1 FROM app_bootstrap WHERE id=true')
      check(!existing.length && !completed.length,409)
      const id=randomUUID()
      await claimUsername(tx,username,'account',id)
      await tx.query(`INSERT INTO accounts (id,username,role,password_hash,active,is_super_admin,session_version)
        VALUES ($1,$2,'admin',$3,true,true,$4)`,[id,username,hash,randomUUID()])
      await tx.query('INSERT INTO app_bootstrap (id) VALUES (true)')
    })
  } catch(error) { if(error.code==='23505') fail(409); throw error }
}
