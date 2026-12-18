import { demoApi, emptySchool } from '../demo-api.js'
import { check, fail } from './db.mjs'

export async function readSchool(db) {
  const [row] = await db.query('SELECT version,data FROM school_state WHERE id=true')
  return row || {version:0,data:emptySchool()}
}

export async function schoolAction(db,body,user,accounts) {
  const readOnly = ['view','notifications'].includes(body.action)
  for (let attempt=0;attempt<5;attempt++) {
    const snapshot = await readSchool(db)
    const state = structuredClone(snapshot.data)
    const handle = demoApi(accounts,state)
    if (body.action==='saveRows') {
      const {kind,date,rows} = body
      check(['Attendance','Progress'].includes(kind) && Array.isArray(rows) && rows.length,400)
      for (const {student,id,value,arrivalTime,course,track,sectionResult} of rows) {
        if (kind==='Progress') check(!!sectionResult,400)
        await handle({action:'record',kind,date,student,id,
          ...(kind==='Attendance'?{value,arrivalTime,statusOnly:true}:{course,track,sectionResult})},user,accounts,true)
      }
    }
    const result = await handle(body.action==='saveRows'?{action:'view'}:body,user)
    if (readOnly) return result
    const rows = await db.query(`INSERT INTO school_state (id,version,data) VALUES (true,1,$1::jsonb)
      ON CONFLICT (id) DO UPDATE SET version=school_state.version+1,data=excluded.data
      WHERE school_state.version=$2 RETURNING version`,[JSON.stringify(state),snapshot.version])
    if (rows.length) return result
  }
  fail(409)
}
