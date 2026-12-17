import { dailyReport } from '../lib/reports.mjs'

export const config = {schedule:'* * * * *'}

export default async function report() {
  await dailyReport()
  return new Response(null,{status:204})
}
