import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { AdminAuth } from '../src/admin-auth.js'
import { createApp, type AppResult } from '../src/app.js'
import { close, postJson, startServer } from './fixtures.js'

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
