import { database } from './db.mjs'
import { accountService } from './accounts.mjs'
import { clearCookie, verifyCookie, revokeCookie } from './auth.mjs'

export function createApi(getDb=database) {
  return async function api(request,context) {
    const respond=(data,status=200,cookie)=>{
      const headers=new Headers({'Cache-Control':'private, no-store'})
      if(cookie) headers.set('Set-Cookie',cookie)
      return Response.json(data,{status,headers})
    }
    if(request.method!=='POST') return respond({},405)
    if(request.headers.get('origin')!==new URL(request.url).origin ||
      request.headers.get('content-type')!=='application/json') return respond({},403)
    try {
      const raw=await request.text()
      if(raw.length>512000) return respond({},413)
      const body=JSON.parse(raw)
      if(body.action!=='saveRows' && raw.length>16000) return respond({},413)
      const db=getDb(),service=accountService(db)
      if(body.action==='logout') {
        await revokeCookie(request.headers.get('cookie'),db)
        return respond({},200,clearCookie)
      }
      if(body.action==='login' || body.action==='signup') {
        const ip=context?.ip || 'local'
        const [attempt]=await db.query(`INSERT INTO login_attempts (ip,window_start,count)
          VALUES ($1,now(),1) ON CONFLICT (ip) DO UPDATE SET
          window_start=CASE WHEN login_attempts.window_start<now()-interval '1 minute' THEN now() ELSE login_attempts.window_start END,
          count=CASE WHEN login_attempts.window_start<now()-interval '1 minute' THEN 1 ELSE login_attempts.count+1 END
          RETURNING count`,[ip])
        if(attempt.count>10) return respond({},429)
        if(body.action==='signup') return respond(await service.signup(body),201)
        const {view,cookie}=await service.signIn(body)
        await db.query('DELETE FROM login_attempts WHERE ip=$1',[ip])
        return respond(view,200,cookie)
      }
      const user=await verifyCookie(request.headers.get('cookie'),db)
      if(!user) return respond({},401)
      if(body.portal && body.portal!==user.role) return respond({},403)
      return respond(await service.handle(body,user))
    } catch(error) {
      return respond({},[400,401,403,409,502,503].includes(error.status)?error.status:500)
    }
  }
}
export default createApi()
