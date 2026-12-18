import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { database } from '../server/db.mjs'
import { bootstrapSuperAdmin } from '../server/bootstrap.mjs'

if (!process.stdin.isTTY) throw Error('Run interactively in a terminal')
let hidden=false
const output=new Writable({write(chunk,encoding,done) { if(!hidden) process.stdout.write(chunk); done() }})
const rl=createInterface({input:process.stdin,output,terminal:true,historySize:0})
const lines=rl[Symbol.asyncIterator]()
async function ask(label,secret=false) {
  hidden=secret
  process.stdout.write(label)
  const {value,done}=await lines.next()
  if(secret) process.stdout.write('\n')
  if(done) throw Error('Input cancelled')
  hidden=false
  return value
}
try {
  const username=(await ask('Super Admin username: ')).trim()
  const password=await ask('Password (12–256 characters, hidden): ',true)
  const confirmation=await ask('Confirm password (hidden): ',true)
  if(password!==confirmation) throw Error('Passwords do not match')
  await bootstrapSuperAdmin(database(),username,password)
  process.stdout.write('Super Admin created. This command cannot create another.\n')
} catch(error) {
  process.stderr.write(error.status===409?'Setup has already been completed.\n':
    error.status===400?'Invalid username or password length.\n':error.message+'\n')
  process.exitCode=1
} finally { rl.close() }
