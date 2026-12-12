import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { IncomingMessage } from 'node:http'
import { BlockList, isIP } from 'node:net'
import { hostname } from 'node:os'
import { writePrivateJson } from './private-file.js'

export const SESSION_MS = 7 * 24 * 60 * 60 * 1000
export const COOKIE = 'router_session'
export const passwordRule = 'Use a password of 15 to 256 characters.'

interface Credentials {
  salt: string
  passwordHash: string
  keyHash?: string
  sessions: { hash: string; expires: number }[]
}

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // Limit memory use on small router hosts.
    scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 ** 2 },
      (err, hash) => err ? reject(err) : resolve(hash))
  })
}

export function validPassword(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 15 && value.length <= 256
}

function sessionHash(req: IncomingMessage) {
  const token = req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='))
  return token && digest(token.slice(COOKIE.length + 1))
}

function loopback(req: IncomingMessage) {
  return ['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')
}

const privateNetworks = new BlockList()
privateNetworks.addSubnet('10.0.0.0', 8)
privateNetworks.addSubnet('172.16.0.0', 12)
privateNetworks.addSubnet('192.168.0.0', 16)
privateNetworks.addSubnet('fc00::', 7, 'ipv6')

function privateAddress(ip: string) {
  const family = isIP(ip)
  return family !== 0 && privateNetworks.check(ip, family === 6 ? 'ipv6' : 'ipv4')
}

const serverName = hostname().toLowerCase().split('.')[0]

function directLan(req: IncomingMessage, host: string) {
  if (!privateAddress(req.socket.remoteAddress ?? '')) return false

  // Keep the Host check so unrelated DNS names cannot point at a LAN address.
  const match = /^(?:\[([a-f0-9:.]+)\]|([a-z0-9.-]+))(?::\d{1,5})?$/i.exec(host)
  if (!match) return false
  const name = (match[1] ?? match[2]).toLowerCase()
  return privateAddress(name) || name === serverName || name === serverName + '.local'
}

function fromAdminProxy(req: IncomingMessage) {
  const proxy = process.env.ADMIN_PROXY_IP
  const peer = req.socket.remoteAddress
  if (!proxy || !peer) return false
  const family = isIP(proxy)
  if (!family) return false
  // Compare addresses, including compressed IPv6 and IPv4-mapped peers.
  const trusted = new BlockList()
  trusted.addAddress(proxy, family === 6 ? 'ipv6' : 'ipv4')
  return trusted.check(peer, isIP(peer) === 6 ? 'ipv6' : 'ipv4')
}

export function secureTransport(req: IncomingMessage) {
  if ('encrypted' in req.socket && req.socket.encrypted) return true
  return req.headers['x-forwarded-proto'] === 'https' && fromAdminProxy(req)
}

export class AdminAuth {
  private lanHttp = process.env.ADMIN_ALLOW_LAN_HTTP === 'true'
  private attempts: number[] = []
  private verifying = false
  private listeners = new Set<() => void>()

  constructor(private readonly file: string) {}

  // Read the small bounded file on demand so local recovery works without a restart.
  private read(): Credentials | undefined {
    try {
      const state = JSON.parse(readFileSync(this.file, 'utf8'))
      if (typeof state.salt === 'string' && /^[a-f0-9]{64}$/.test(state.passwordHash) &&
          Array.isArray(state.sessions) && state.sessions.every((s: Credentials['sessions'][number]) =>
            typeof s.hash === 'string' && Number.isFinite(s.expires))) return state
    } catch { /* Missing or unreadable credentials lock administration. */ }
  }

  private save(state: Credentials) {
    writePrivateJson(this.file, state)
    for (const listener of this.listeners) listener()
  }

  onChange(listener: () => void) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  get configured() { return !!this.read() }

  get allowLanHttp() { return this.lanHttp }
  set allowLanHttp(enabled: boolean) {
    if (enabled === this.lanHttp) return
    this.lanHttp = enabled
    for (const listener of this.listeners) listener()
  }

  allowedOrigin(req: IncomingMessage): boolean {
    const secure = secureTransport(req)
    const host = req.headers.host ?? ''
    if (req.headers.origin && req.headers.origin !== (secure ? 'https://' : 'http://') + host) return false
    if (secure) return true
    // Both plaintext exceptions apply only to direct connections, even on loopback.
    if (fromAdminProxy(req) || Object.keys(req.headers).some(key =>
      key === 'forwarded' || key === 'x-real-ip' || key.startsWith('x-forwarded-'))) return false
    if (loopback(req)) return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)
    return this.lanHttp && directLan(req, host)
  }

  authorized(req: IncomingMessage): boolean {
    if (!this.allowedOrigin(req)) return false
    const state = this.read()
    if (!state) return false
    const authorization = req.headers.authorization
    if (authorization) {
      const token = /^Bearer ([\w-]+)$/i.exec(authorization)?.[1]
      return !!token && !!state.keyHash && /^[a-f0-9]{64}$/.test(state.keyHash) &&
        timingSafeEqual(Buffer.from(state.keyHash), Buffer.from(digest(token)))
    }
    const hash = sessionHash(req)
    return state.sessions.some(s => s.hash === hash && s.expires > Date.now())
  }

  async reset(password: string) {
    if (!validPassword(password)) throw new Error(passwordRule)
    const salt = randomBytes(16).toString('hex')
    const passwordHash = (await derive(password, salt)).toString('hex')
    this.save({ salt, passwordHash, sessions: [] })
  }

  async authenticate(password: unknown, replacement?: string) {
    const now = Date.now()
    this.attempts = this.attempts.filter(time => time > now - 60_000)
    if (this.verifying || this.attempts.length >= 5) return 'limited'
    const state = this.read()
    if (!state) return 'locked'
    this.attempts.push(now)
    if (!validPassword(password)) return 'denied'
    this.verifying = true
    try {
      const hash = await derive(password, state.salt)
      if (!timingSafeEqual(hash, Buffer.from(state.passwordHash, 'hex'))) return 'denied'
      const salt = randomBytes(16).toString('hex')
      const next = replacement && await derive(replacement, salt)
      // A CLI reset, logout or key rotation may have raced password verification.
      const current = this.read()
      if (!current || current.passwordHash !== state.passwordHash) return 'denied'
      this.attempts = []
      if (next) {
        this.save({ ...current, salt, passwordHash: next.toString('hex'), sessions: [] })
        return 'changed'
      }
      const token = randomBytes(32).toString('base64url')
      current.sessions = current.sessions.filter(s => s.expires > now).slice(-31)
      current.sessions.push({ hash: digest(token), expires: now + SESSION_MS })
      this.save(current)
      return { token }
    } finally {
      this.verifying = false
    }
  }

  private requireState() {
    const state = this.read()
    if (!state) throw new Error('Administrator is locked')
    return state
  }

  status() {
    const state = this.requireState()
    return { hasKey: !!state.keyHash, sessions: state.sessions.filter(s => s.expires > Date.now()).length }
  }

  changeKey(generate: boolean) {
    const state = this.requireState()
    const token = generate ? randomBytes(32).toString('base64url') : undefined
    state.keyHash = token && digest(token)
    this.save(state)
    return token
  }

  logout(req?: IncomingMessage) {
    const state = this.requireState()
    state.sessions = req ? state.sessions.filter(s => s.hash !== sessionHash(req)) : []
    this.save(state)
  }
}
