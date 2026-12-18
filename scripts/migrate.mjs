import { Pool } from '@neondatabase/serverless'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

if (!process.env.DATABASE_URL) throw Error('DATABASE_URL is required')
const folder=fileURLToPath(new URL('../migrations/',import.meta.url))
const files=(await readdir(folder)).filter(name=>/^\d+_[\w-]+\.sql$/.test(name)).sort()
const pool=new Pool({connectionString:process.env.DATABASE_URL})
const client=await pool.connect()
try {
  await client.query('BEGIN')
  await client.query('SELECT pg_advisory_xact_lock(91227821)')
  await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())')
  for (const file of files) {
    const found=await client.query('SELECT 1 FROM schema_migrations WHERE version=$1',[file])
    if(found.rows.length) continue
    const sql=await readFile(new URL('../migrations/'+file,import.meta.url),'utf8')
    await client.query(sql)
    await client.query('INSERT INTO schema_migrations (version) VALUES ($1)',[file])
    process.stdout.write('Applied '+file+'\n')
  }
  await client.query('COMMIT')
} catch(error) {
  await client.query('ROLLBACK')
  throw error
} finally {
  client.release()
  await pool.end()
}
