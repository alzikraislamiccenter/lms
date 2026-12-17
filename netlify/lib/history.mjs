import { getStore } from '@netlify/blobs'
import { randomUUID } from 'node:crypto'

const karachi = new Intl.DateTimeFormat('sv-SE',{
  timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
})

export function loginHistory(options={}) {
  const store = getStore({name:'ziqra-login-history',consistency:'strong',...options})
  return {
    async record({username,role}) {
      const now = new Date()
      const at = karachi.format(now).replace(' ','T') + '.' + String(now.getMilliseconds()).padStart(3,'0') + '+05:00'
      // Immutable keys prevent concurrent logins from overwriting each other.
      await store.setJSON(now.getTime()+'-'+randomUUID(),{username,role,at})
    },
    async read(user,before) {
      if (user?.role!=='admin') throw Object.assign(new Error(),{status:403})
      const {blobs} = await store.list()
      const keys = blobs.map(b=>b.key).filter(k=>!before || k<before).sort().reverse()
      const page = keys.slice(0,25)
      const entries = await Promise.all(page.map(async key=>{
        const {username,role,at} = await store.get(key,{type:'json'})
        return {username,role,at}
      }))
      return {entries,next:keys.length>page.length?page.at(-1):null}
    }
  }
}
