import { randomUUID } from 'node:crypto'
import { check } from './db.mjs'

const karachi = new Intl.DateTimeFormat('sv-SE',{
  timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
})
export function loginHistory(db) {
  return {
    async record({username,role}) {
      const now=new Date()
      await db.query('INSERT INTO login_events (id,username,role,at) VALUES ($1,$2,$3,$4)',
        [randomUUID(),username,role,now.toISOString()])
    },
    async read(user,before) {
      check(user?.role==='admin')
      check(before==null || (typeof before==='string' && /^\d{13}-[0-9a-f-]{36}$/.test(before)),400)
      const rows=await db.query(`SELECT id,username,role,at FROM login_events
        WHERE $1::timestamptz IS NULL OR (at,id)<($1::timestamptz,$2)
        ORDER BY at DESC,id DESC LIMIT 26`,before
          ? [new Date(Number(before.slice(0,13))).toISOString(),before.slice(14)] : [null,null])
      const page=rows.slice(0,25)
      return {entries:page.map(({username,role,at})=>({username,role,
        at:karachi.format(new Date(at)).replace(' ','T')+'.'+String(new Date(at).getMilliseconds()).padStart(3,'0')+'+05:00'})),
        next:rows.length>25 ? new Date(page.at(-1).at).getTime()+'-'+page.at(-1).id : null}
    }
  }
}
