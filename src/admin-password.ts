import { join, dirname } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { METRICS_FILE } from './config.js'
import { AdminAuth, passwordRule, validPassword } from './admin-auth.js'

async function readPassword() {
  if (!process.stdin.isTTY) {
    let value = ''
    process.stdin.setEncoding('utf8')
    for await (const chunk of process.stdin) {
      value += chunk
      if (value.length > 258) throw new Error(passwordRule)
    }
    return value.replace(/\r?\n$/, '')
  }
  const muted = new Writable({ write(_chunk, _encoding, done) { done() } })
  const input = createInterface({ input: process.stdin, output: muted, terminal: true })
  input.on('SIGINT', () => input.close())
  try {
    process.stdout.write('New admin password (15–256 characters)  ')
    const password = await input.question('')
    process.stdout.write('\nConfirm password  ')
    if (password !== await input.question('')) throw new Error('Passwords do not match.')
    return password
  } finally {
    input.close()
    process.stdout.write('\n')
  }
}

try {
  const password = await readPassword()
  if (!validPassword(password)) throw new Error(passwordRule)
  await new AdminAuth(join(dirname(METRICS_FILE), 'admin-auth.json')).reset(password)
  console.log('Administrator password saved. Previous sessions and API key revoked.')
} catch (error) {
  console.error((error as Error).message)
  process.exitCode = 1
}
