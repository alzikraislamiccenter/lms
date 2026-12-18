import { createApi } from '../netlify/functions/api.mjs'

export function createVercelApi(storageOptions = {}) {
  let handler
  return {fetch(request) {
    const siteID = storageOptions.siteID || process.env.NETLIFY_SITE_ID
    const token = storageOptions.token || process.env.NETLIFY_AUTH_TOKEN
    if (!siteID || !token) return Response.json({}, {
      status:503,headers:{'Cache-Control':'private, no-store'}
    })
    handler ??= createApi({...storageOptions,siteID,token})
    return handler(request,{ip:request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-forwarded-for') || 'local'})
  }}
}

export default createVercelApi()
