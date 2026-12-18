import { createApi } from '../server/api.mjs'
import { database } from '../server/db.mjs'

export function createVercelApi(getDb=database) {
  const handler=createApi(getDb)
  return {fetch(request) {
    const forwarded=request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-forwarded-for') || 'local'
    return handler(request,{ip:forwarded.split(',')[0].trim()})
  }}
}
export default createVercelApi()
