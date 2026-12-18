import { database } from '../server/db.mjs'
import { dailyReport } from '../server/reports.mjs'

export default async function handler(request) {
  if(request.headers.get('authorization')!==`Bearer ${process.env.CRON_SECRET}` || !process.env.CRON_SECRET)
    return new Response(null,{status:401})
  await dailyReport(database())
  return new Response(null,{status:204})
}
