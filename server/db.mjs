import { neon, Pool } from '@neondatabase/serverless'
let sql, url
export function database() {
  const current = process.env.DATABASE_URL
  if (!current) throw Object.assign(new Error('DATABASE_URL is missing'),{status:503})
  if (!sql || url !== current) { sql = neon(current); url = current }
  return {
    query:(statement,params=[])=>sql.query(statement,params),
    async transaction(work) {
      const pool=new Pool({connectionString:current})
      let client
      try {
        client=await pool.connect()
        await client.query('BEGIN')
        const tx={query:async(statement,params=[])=>(await client.query(statement,params)).rows}
        const result=await work(tx)
        await client.query('COMMIT')
        return result
      } catch(error) {
        if(client) await client.query('ROLLBACK')
        throw error
      } finally {
        client?.release()
        await pool.end()
      }
    }
  }
}
export const fail = status => { throw Object.assign(new Error(String(status)),{status}) }
export const check = (ok,status=403) => { if (!ok) fail(status) }
