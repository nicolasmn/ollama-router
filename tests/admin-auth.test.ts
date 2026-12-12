import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import type { IncomingMessage } from 'node:http'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { request } from 'undici'
import { WebSocket } from 'ws'
import { AdminAuth } from '../src/admin-auth.js'
import { createApp, type AppResult } from '../src/app.js'
import { close, postJson, startServer } from './fixtures.js'

describe('administrator transport policy', () => {
  const peer = (remoteAddress: string, host: string, headers = {}) => ({
    socket: { remoteAddress }, headers: { host, origin: 'http://' + host, ...headers },
  } as IncomingMessage)

  beforeEach(() => {
    jest.replaceProperty(process, 'env', { ...process.env })
    delete process.env.ADMIN_ALLOW_LAN_HTTP
    delete process.env.ADMIN_PROXY_IP
  })
  afterEach(() => { jest.restoreAllMocks() })

  it('only enables direct private addresses on explicit opt-in', () => {
    const lan = peer('192.168.1.25', '192.168.1.5:8000')
    expect(new AdminAuth('').allowedOrigin(lan)).toBe(false)
    process.env.ADMIN_ALLOW_LAN_HTTP = 'false'
    expect(new AdminAuth('').allowedOrigin(lan)).toBe(false)
    process.env.ADMIN_ALLOW_LAN_HTTP = 'true'
    const auth = new AdminAuth('')
    expect(auth.allowedOrigin(lan)).toBe(true)
    expect(auth.allowedOrigin(peer('::ffff:10.1.2.3', '10.0.0.5'))).toBe(true)
    expect(auth.allowedOrigin(peer('fd12::2', '[fd12::1]:8000'))).toBe(true)
    expect(auth.allowedOrigin(peer('172.31.0.2', hostname().split('.')[0] + '.local:8000'))).toBe(true)
    for (const address of ['172.15.255.255', '172.32.0.1', '203.0.113.1', '::ffff:203.0.113.1', '2001:db8::1', '']) {
      expect(auth.allowedOrigin(peer(address, '192.168.1.5:8000'))).toBe(false)
    }
    expect(auth.allowedOrigin(peer('192.168.1.25', 'unrelated.example'))).toBe(false)
    expect(auth.allowedOrigin(peer('192.168.1.25', '192.168.1.5', { origin: 'http://other.example' }))).toBe(false)
  })

  it('keeps the proxy on HTTPS and rejects forwarded HTTP clients', () => {
    const auth = new AdminAuth('')
    auth.allowLanHttp = true
    const host = '10.0.0.1'
    expect(auth.allowedOrigin(peer('10.0.0.2', host, { 'x-forwarded-for': '10.0.0.3' }))).toBe(false)
    expect(auth.allowedOrigin(peer('203.0.113.1', host, { 'x-forwarded-for': '10.0.0.3' }))).toBe(false)
    process.env.ADMIN_PROXY_IP = '10.0.0.2'
    expect(auth.allowedOrigin(peer('::ffff:10.0.0.2', host))).toBe(false)
    expect(auth.allowedOrigin(peer('10.0.0.2', 'router.example', {
      'x-forwarded-proto': 'https', origin: 'https://router.example',
    }))).toBe(true)
  })

  it('reserves the localhost HTTP exception for direct connections', () => {
    const auth = new AdminAuth('')
    const local = (headers = {}) => peer('::ffff:127.0.0.1', 'localhost:8000', { origin: undefined, ...headers })
    expect(auth.allowedOrigin(local())).toBe(true)
    for (const header of ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip']) {
      expect(auth.allowedOrigin(local({ [header]: 'http' }))).toBe(false)
    }
    process.env.ADMIN_PROXY_IP = '127.0.0.1'
    expect(auth.allowedOrigin(local())).toBe(false)
    expect(auth.allowedOrigin(local({ 'x-forwarded-proto': 'http' }))).toBe(false)
    expect(auth.allowedOrigin(local({ 'x-forwarded-proto': 'https' }))).toBe(true)
  })

  it('recognizes equivalent forms of a configured proxy address', () => {
    const auth = new AdminAuth('')
    for (const [proxy, address] of [['::ffff:127.0.0.1', '127.0.0.1'], ['0:0:0:0:0:0:0:1', '::1']]) {
      process.env.ADMIN_PROXY_IP = proxy
      expect(auth.allowedOrigin(peer(address, 'localhost'))).toBe(false)
      expect(auth.allowedOrigin(peer(address, 'router.example', {
        'x-forwarded-proto': 'https', origin: 'https://router.example',
      }))).toBe(true)
    }
  })
})

describe('single administrator', () => {
  const password = 'a long test password'
  let directory: string
  let file: string
  let app: AppResult
  let base: string
  let auth: AdminAuth
  const login = async () => {
    const response = await postJson(base, '/login', { password })
    expect(response.status).toBe(200)
    const cookie = response.headers.get('set-cookie')!
    expect(cookie).toMatch(/Max-Age=604800.*HttpOnly.*SameSite=Strict/)
    return { cookie: cookie.split(';')[0] }
  }

  beforeEach(async () => {
    directory = mkdtempSync(join(tmpdir(), 'admin-auth-'))
    file = join(directory, 'admin-auth.json')
    auth = new AdminAuth(file)
    app = await createApp({
      ollamaNodes: [], autoDiscover: false, port: 0, discoveryInterval: 15000,
      networkScanInterval: 60000, maxConcurrentPerNode: 3, metricsFile: join(directory, 'metrics.json'),
    })
    base = await startServer(app.server)
  })

  afterEach(async () => {
    app.managers.ws.stop()
    app.managers.discovery.stopPeriodicProbe()
    await close(app.server)
    rmSync(directory, { recursive: true })
  })

  it('starts locked and leaves public endpoints usable', async () => {
    const response = await fetch(base)
    expect(await response.text()).toContain('Administrator sign in')
    expect(response.headers.has('set-cookie')).toBe(false)
    expect((await postJson(base, '/login', { password })).status).toBe(403)
    for (const path of ['/admin/inventory', '/admin/requests', '/admin/security', '/dashboard-assets/index.html']) {
      expect((await fetch(base + path)).status).toBe(403)
    }
    for (const path of ['/v1/models', '/api/tags', '/login/login.js']) expect((await fetch(base + path)).status).toBe(200)
    expect((await fetch(base + '/health')).status).toBe(503)
    expect((await postJson(base, '/api/pull', { model: 'test' })).status).toBe(503)
    const socket = new WebSocket(base.replace('http:', 'ws:') + '/ws')
    await expect(once(socket, 'open')).rejects.toThrow('401')
  })

  it('applies LAN HTTP changes to login, protected routes and live sockets', async () => {
    await auth.reset(password)
    const admin = await login()
    const enable = await fetch(base + '/admin/settings', {
      method: 'PATCH', headers: { ...admin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ allowLanHttp: true }),
    })
    expect((await enable.json()).values.allowLanHttp).toBe(true)

    // Keep the test server on loopback and simulate the peer seen on a dual-stack LAN listener.
    app.server.on('connection', socket => Object.defineProperty(socket, 'remoteAddress', { value: '::ffff:192.168.7.23' }))
    const host = '192.168.7.1:8000'
    const origin = 'http://' + host
    const headers = { host, origin, 'content-type': 'application/json' }
    const page = await request(base, { headers })
    expect(await page.body.text()).toContain('Administrator sign in')
    const denied = await request(base + '/admin/inventory', { headers })
    expect(denied.statusCode).toBe(403)
    await denied.body.dump()
    const loginResponse = await request(base + '/login', { method: 'POST', headers, body: JSON.stringify({ password }) })
    expect(loginResponse.statusCode).toBe(200)
    await loginResponse.body.dump()
    const cookie = String(loginResponse.headers['set-cookie'])
    expect(cookie).toContain('HttpOnly')
    expect(cookie).not.toContain('Secure')
    const signedIn = { ...headers, cookie: cookie.split(';')[0] }
    const socket = new WebSocket(base.replace('http:', 'ws:') + '/ws', { headers: signedIn, origin })
    await once(socket, 'message')
    const disconnected = once(socket, 'close')
    const disable = await request(base + '/admin/settings', {
      method: 'PATCH', headers: signedIn, body: JSON.stringify({ allowLanHttp: false }),
    })
    expect(disable.statusCode).toBe(200)
    await disable.body.dump()
    expect((await disconnected)[0]).toBe(4001)
    const blocked = await request(base, { headers: signedIn })
    expect(blocked.statusCode).toBe(403)
    await blocked.body.dump()
  })

  it('persists hashed credentials and closes live connections at logout', async () => {
    await auth.reset(password)
    const headers = await login()
    expect(await (await fetch(base, { headers })).text()).toContain('<router-dashboard>')
    expect((await fetch(base + '/admin/inventory', { headers: { ...headers, origin: 'https://other.invalid' } })).status).toBe(403)
    const socket = new WebSocket(base.replace('http:', 'ws:') + '/ws', { headers, origin: base })
    await once(socket, 'message')
    const disconnected = once(socket, 'close')
    const keyUrl = base + '/admin/security/key'
    const { key } = await (await fetch(keyUrl, { method: 'POST', headers })).json()
    expect(key).toBeTruthy()
    const saved = readFileSync(file, 'utf8')
    for (const secret of [key, password, headers.cookie.split('=')[1]]) expect(saved).not.toContain(secret)
    expect(statSync(file).mode & 0o777).toBe(0o600)
    expect((await postJson(base, '/admin/security/logout', {}, headers)).ok).toBe(true)
    expect((await disconnected)[0]).toBe(4001)
    expect((await fetch(base + '/admin/inventory', { headers })).status).toBe(403)
    const api = { authorization: 'Bearer ' + key }
    expect((await fetch(base + '/admin/inventory', { headers: api })).status).toBe(200)
    expect((await fetch(keyUrl, { method: 'DELETE', headers: api })).ok).toBe(true)
    expect((await fetch(base + '/admin/inventory', { headers: api })).status).toBe(403)
  })

  it('isolates an oversized dashboard message to the offending socket', async () => {
    await auth.reset(password)
    const headers = await login()
    const connect = () => new WebSocket(base.replace('http:', 'ws:') + '/ws', { headers, origin: base })
    const healthy = connect()
    const invalid = connect()
    await Promise.all([once(healthy, 'message'), once(invalid, 'message')])
    const closed = once(invalid, 'close')
    invalid.send(Buffer.alloc(1025))
    expect((await closed)[0]).toBe(1009)
    expect((await fetch(base + '/admin/inventory', { headers })).ok).toBe(true)
    const pong = once(healthy, 'pong')
    healthy.ping()
    await pong
    healthy.close()
  })

  it('invalidates all sessions on password changes and limits failed logins', async () => {
    await auth.reset(password)
    const headers = await login()
    const second = await login()
    const newPassword = 'replacement password'
    expect((await postJson(base, '/admin/security/password', { password, newPassword }, headers)).ok).toBe(true)
    for (const h of [headers, second]) expect((await fetch(base + '/admin/security', { headers: h })).status).toBe(403)
    expect((await postJson(base, '/login', { password })).status).toBe(401)
    expect((await postJson(base, '/login', { password: newPassword })).ok).toBe(true)
    for (let i = 0; i < 5; i++) expect((await postJson(base, '/login', { password: 'bad' })).status).toBe(401)
    expect((await postJson(base, '/login', { password })).status).toBe(429)
  })
})
