import { spawn } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { accessSync, constants, lstatSync, readdirSync } from 'node:fs'
import { validateHeaderName, validateHeaderValue } from 'node:http'
import { join, resolve } from 'node:path'
import { request } from 'undici'
import { eventTypes, type Subscription, type Payload } from './events.js'

export interface Hook extends Subscription {
  id: string
  name: string
  enabled: boolean
  startup: boolean
  timeout: number
  retries: number
  action: Action
}
type Action = { type: 'script'; script: string } | {
  type: 'webhook'
  url: string
  bearer: string
  signingKey: string
  headers: Record<string, string>
}

export interface Policy {
  directory: string
  origins: string[]
}

export class HookError extends Error {}

function executable(directory: string, script: string) {
  if (!script || script.startsWith('.') || script.includes('/') || script.includes('\\') || script.includes('\0')) return false
  try {
    const file = join(directory, script)
    accessSync(file, constants.X_OK)
    return lstatSync(file).isFile()
  } catch { return false }
}

export function scripts(directory: string) {
  try {
    return readdirSync(directory).filter(name => executable(directory, name)).sort()
  } catch { return [] }
}

function destination(value: string, policy: Policy) {
  let url
  try { url = new URL(value) } catch { throw new HookError('Enter a valid webhook URL.') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash ||
      !policy.origins.includes(url.origin)) throw new HookError('Use a webhook URL on an allowed origin without embedded credentials or fragments.')
  return url
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 100 && value.every(item =>
    typeof item === 'string' && item.length > 0 && item.length <= 512)
}

function secret(value: unknown, saved = '') {
  if (value == null) return saved
  if (typeof value !== 'string' || value.length > 4096 || /[\r\n]/.test(value)) throw new HookError('Invalid credential or header.')
  return value
}

const reserved = /^(host|connection|content-.*|transfer-encoding|upgrade|expect|trailer|te|proxy-.*|x-hook-.*)$/i

function parseAction(input: unknown, policy: Policy, previous?: Action): Action {
  if (!record(input)) throw new HookError('Choose an action.')
  if (input.type === 'script') {
    if (typeof input.script !== 'string' || !executable(policy.directory, input.script)) {
      throw new HookError('Choose an installed executable.')
    }
    return { type: 'script', script: input.script }
  }
  if (input.type !== 'webhook') throw new HookError('Choose an action.')
  const saved = previous?.type === 'webhook' ? previous : undefined
  const url = destination(secret(input.url, saved?.url), policy).href
  // Credentials are never silently moved to a different target.
  const prior = saved?.url === url ? saved : undefined
  const bearer = secret(input.bearer, prior?.bearer)
  const signingKey = secret(input.signingKey, prior?.signingKey)
  const fields = input.headers ?? prior?.headers ?? {}
  if (!record(fields) || Object.keys(fields).length > 20) throw new HookError('Invalid custom headers.')
  const headers: Record<string, string> = Object.create(null)
  for (const [key, value] of Object.entries(fields)) {
    const name = key.toLowerCase()
    if (reserved.test(name) || Object.hasOwn(headers, name) || (bearer && name === 'authorization')) {
      throw new HookError('Reserved or duplicate header.')
    }
    const savedValue = prior?.headers && Object.hasOwn(prior.headers, name) ? prior.headers[name] : ''
    const content = secret(value, savedValue)
    try {
      validateHeaderName(name)
      validateHeaderValue(name, content)
    } catch { throw new HookError('Invalid header name or value.') }
    headers[name] = content
  }
  if (bearer && !/^[\x21-\x7e]+$/.test(bearer)) throw new HookError('Invalid bearer token.')
  return { type: 'webhook', url, bearer, signingKey, headers }
}

export function parseHook(value: unknown, id: string, policy: Policy, previous?: Hook): Hook {
  if (!record(value)) throw new HookError('Expected a hook definition.')
  const { name, events, models = [], nodes = [], source = 'all', enabled = true, startup = false,
    timeout = 30, retries = 3 } = value
  if (typeof name !== 'string' || !name.trim() || name.length > 100) throw new HookError('Enter a name of up to 100 characters.')
  if (!strings(events) || !events.length || !events.every(type => eventTypes.some(t => t === type))) {
    throw new HookError('Select at least one valid event.')
  }
  if (!strings(models) || !strings(nodes) || (source !== 'all' && source !== 'cloud' && source !== 'local')) {
    throw new HookError('Invalid model or node filters.')
  }
  if (typeof enabled !== 'boolean' || typeof startup !== 'boolean') throw new HookError('Expected boolean switches.')
  if (typeof timeout !== 'number' || !Number.isInteger(timeout) || timeout < 1 || timeout > 3600 ||
      typeof retries !== 'number' || !Number.isInteger(retries) || retries < 0 || retries > 10) {
    throw new HookError('Use 1–3600 seconds and 0–10 retries.')
  }
  return { id, name: name.trim(), events: events as Hook['events'], source, nodes, models, enabled, startup,
    timeout, retries, action: previous && !enabled && value.action == null
      ? previous.action : parseAction(value.action, policy, previous?.action) }
}

export function publicHook(hook: Hook) {
  const { action } = hook
  if (action.type === 'script') return hook
  return { ...hook, action: {
    type: 'webhook', origin: new URL(action.url).origin, hasBearer: !!action.bearer,
    signed: !!action.signingKey, headerNames: Object.keys(action.headers),
  } }
}

function runScript(file: string, body: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const group = process.platform !== 'win32'
    const child = spawn(file, [], {
      detached: group, stdio: ['pipe', 'ignore', 'ignore'],
      env: { PATH: process.env.PATH || '/usr/bin:/bin' },
    })
    const abort = () => {
      if (child.pid) {
        try {
          if (group) process.kill(-child.pid, 'SIGKILL')
          else child.kill('SIGKILL')
        } catch { /* Already exited. */ }
      }
    }
    signal.addEventListener('abort', abort, { once: true })
    child.stdin.on('error', () => { /* An executable may close stdin early. */ })
    child.stdin.end(body)
    child.on('error', () => reject(new HookError('Script could not start.')))
    child.once('close', code => {
      signal.removeEventListener('abort', abort)
      if (code === 0) resolve()
      else reject(new HookError(code === null ? 'Script terminated.' : 'Script exited with code ' + code + '.'))
    })
  })
}

export async function execute(hook: Hook, payload: Payload, policy: Policy, cancellation: AbortSignal) {
  const { action } = hook
  const body = JSON.stringify(payload)
  const signal = AbortSignal.any([cancellation, AbortSignal.timeout(hook.timeout * 1000)])
  signal.throwIfAborted()
  try {
    if (action.type === 'script') {
      if (!executable(policy.directory, action.script)) throw new HookError('Script is unavailable.')
      await runScript(resolve(policy.directory, action.script), body, signal)
    } else {
      const url = destination(action.url, policy)
      const headers: Record<string, string> = {
        ...action.headers, 'content-type': 'application/json', 'x-hook-delivery': payload.deliveryId,
      }
      if (action.bearer) headers.authorization = 'Bearer ' + action.bearer
      if (action.signingKey) headers['x-hook-signature'] = 'sha256=' + createHmac('sha256', action.signingKey).update(body).digest('hex')
      const response = await request(url, { method: 'POST', headers, body, signal, maxRedirections: 0 })
      response.body.on('error', () => {}).destroy()
      if (response.statusCode < 200 || response.statusCode >= 300) throw new HookError('Webhook returned HTTP ' + response.statusCode + '.')
    }
  } catch (error) {
    if (signal.aborted) throw new HookError('Execution timed out.')
    if (error instanceof HookError) throw error
    throw new HookError('Could not deliver webhook.')
  }
}
