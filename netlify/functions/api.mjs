import { dashboard } from '../lib/accounts.mjs'

export function createApi(storageOptions) {
  let load
  const attempts = new Map()
  return async function api(request,context) {
    const respond = (data,status=200,cookie) => {
      const headers = new Headers({'Cache-Control':'private, no-store'})
      if (cookie) headers.set('Set-Cookie',cookie)
      return Response.json(data,{status,headers})
    }
    if (request.method !== 'POST') return respond({},405)
    if (request.headers.get('origin') !== new URL(request.url).origin ||
        request.headers.get('content-type') !== 'application/json') return respond({},403)
    try {
      load ??= dashboard(process.env.ZIQRA_ACCOUNTS,process.env.ZIQRA_SESSION_SECRET,storageOptions)
      const raw = await request.text()
      if (raw.length > 512000) return respond({},413)
      const body = JSON.parse(raw)
      if (body.action!=='saveRows' && raw.length>16000) return respond({},413)
      const {auth,signup,handle,signIn} = await load()
      if (body.action === 'logout') return respond({},200,auth.clear)
      if (body.action === 'login' || body.action === 'signup') {
        // Best-effort throttling per warm function instance.
        const ip = context?.ip || 'local'
        const now = Date.now()
        for (const [key,entry] of attempts) if (entry.until<=now) attempts.delete(key)
        const entry = attempts.get(ip) || {until:now+60000,count:0}
        attempts.set(ip,entry)
        if (++entry.count>10) return respond({},429)
        if (body.action==='signup') return respond(await signup(body),201)
        const {view,cookie} = await signIn(body)
        attempts.delete(ip)
        return respond(view,200,cookie)
      }
      const user = auth.verify(request.headers.get('cookie'))
      if (!user) return respond({},401)
      if (body.portal && body.portal !== user.role) return respond({},403)
      return respond(await handle(body,user))
    } catch (error) {
      return respond({},[400,401,403,409,502,503].includes(error.status) ? error.status : 500)
    }
  }
}

export default createApi()
