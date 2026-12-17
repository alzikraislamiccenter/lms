import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { passwordHash, authConfig } from '../netlify/lib/auth.mjs'

if (!process.stdin.isTTY) throw Error('Run interactively in a terminal')
let hidden = false
const output = new Writable({write(chunk,encoding,done) {
  if (!hidden) process.stdout.write(chunk)
  done()
}})
const rl = createInterface({input:process.stdin,output,terminal:true,historySize:0})
// Consume one continuous stream so a quick second Enter cannot fall between questions.
const lines = rl[Symbol.asyncIterator]()
rl.on('line', () => { hidden = true })
async function prompt(label, secret = false) {
  hidden = secret
  process.stdout.write(label)
  const {value,done} = await lines.next()
  if (secret) process.stdout.write('\n')
  if (done) process.exit(1)
  return value
}

async function promptHash() {
  while (true) {
    const password = await prompt('Password (12–256 characters, hidden): ', true)
    if (password.length < 12 || password.length > 256) {
      console.error('Password must be 12–256 characters. Try again.')
      continue
    }
    const confirmation = await prompt('Confirm password: ', true)
    if (password !== confirmation) {
      console.error('Passwords do not match. Try again.')
      continue
    }
    return passwordHash(password)
  }
}

async function resetAdmin(username) {
  const clipboard = (command,input) => execFileSync('powershell.exe', [
    '-NoProfile','-NonInteractive','-Command',
    '[Console]::InputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); '+command
  ], {input,encoding:'utf8',stdio:['pipe','pipe','ignore']})
  const read = () => clipboard('[Console]::Write((Get-Clipboard -Raw))')
  const original = read()
  const validationKey = randomBytes(32).toString('hex')
  authConfig(original,validationKey)
  const accounts = JSON.parse(original)
  const admin = accounts.find(a=>a.username===username && a.role==='admin')
  if (!admin) return false
  admin.hash = await promptHash()
  const updated = JSON.stringify(accounts)
  authConfig(updated,validationKey)
  if (read()!==original) return false
  clipboard('Set-Clipboard -Value ([Console]::In.ReadToEnd()) -ErrorAction Stop',updated)
  return read()===updated
}

async function createAccount(username,role) {
  const account = {username,role}
  if (role==='teacher') account.teacherId = (await prompt('Teacher profile ID: ')).trim()
  if (['student','parent'].includes(role)) account.studentId = (await prompt('Linked student ID: ')).trim()
  account.hash = await promptHash()
  const json = JSON.stringify([account])
  const secret = randomBytes(32).toString('hex')
  authConfig(json,secret)
  console.log('Keep private. For a new site, set these Netlify Functions variables:')
  console.log('ZIQRA_ACCOUNTS='+json)
  console.log('ZIQRA_SESSION_SECRET='+secret)
  console.log('For an existing site, append only the account object to the array. Keep your existing secret.')
}

try {
  const mode = process.argv[2] || 'admin'
  const username = (await prompt('Username (letters, digits, _ or -): ')).trim()
  if (mode==='reset-admin') {
    if (!await resetAdmin(username)) throw Error()
    console.log('Updated ZIQRA_ACCOUNTS copied to clipboard. Paste into Netlify, then clear the clipboard.')
  } else {
    await createAccount(username,mode)
  }
} catch {
  console.error('No confirmed update. Check the username and, for reset-admin, copy the original ZIQRA_ACCOUNTS JSON again.')
  process.exitCode = 1
} finally {
  rl.close()
}
// Finish after the output drains, even if Windows still has a console read pending.
process.stdout.write('', () => process.exit(process.exitCode || 0))
