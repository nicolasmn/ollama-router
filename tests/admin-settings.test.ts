import { adminFixture } from './fixtures.js'
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, type AppResult } from '../src/app.js'

describe('dashboard settings', () => {
  let admin: ReturnType<typeof adminFixture>
  let directory: string
  let application: AppResult
  let url: string
  let cookie: string
  let settingsFile: string

  async function start() {
    application = await createApp({
      ollamaNodes: [], autoDiscover: false, port: 0, discoveryInterval: 15000,
      networkScanInterval: 60000, maxConcurrentPerNode: 3, settingsFile, authFile: admin.file, metricsFile: join(directory, 'metrics.json'),
    })
    application.server.listen(0, '127.0.0.1')
    await once(application.server, 'listening')
    const { port } = application.server.address() as AddressInfo
    const base = `http://127.0.0.1:${port}`
    cookie = 'router_session=test-secret'
    url = base + '/admin/settings'
  }

  async function stop() {
    application.managers.discovery.stopPeriodicProbe()
    application.managers.ws.stop()
    await new Promise<void>(resolve => application.server.close(() => resolve()))
  }

  const patch = (body: object) => fetch(url, {
    method: 'PATCH', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })

  beforeEach(async () => {
    admin = adminFixture()
    directory = mkdtempSync(join(tmpdir(), 'ollama-router-settings-'))
    settingsFile = join(directory, 'router-settings.json')
    await start()
  })

  afterEach(async () => {
    admin.dispose()
    await stop()
    rmSync(directory, { recursive: true, force: true })
  })

  it('gates reads and writes and rejects invalid edits as a unit', async () => {
    expect((await fetch(url)).status).toBe(403)
    expect((await fetch(url, { method: 'PATCH' })).status).toBe(403)
    for (const input of [
      { maxConcurrentPerNode: 0 }, { fallbackToAuto: 'false' }, { allowLanHttp: 'true' }, { inferenceTimeout: -1 },
      { maxConcurrentPerNode: 8, OLLAMA_CLOUD_API_KEY: 'example' }, { discoveryInterval: 2 ** 31 },
    ]) {
      expect((await patch(input)).status).toBe(400)
    }
    const response = await fetch(url, { headers: { cookie } })
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect((await response.json()).values.maxConcurrentPerNode).toBe(3)
    expect(application.managers.load.getMaxConcurrentPerNode()).toBe(3)
  })

  it('applies edits live, reloads overrides at startup, and restores defaults', async () => {
    const edits = { allowLanHttp: true, autoDiscover: false, networkScanInterval: 7000, maxConcurrentPerNode: 1, inferenceTimeout: 0 }
    const { load, discovery } = application.managers
    load.incrementLoad('node')
    const response = await patch(edits)
    expect(response.status).toBe(200)
    const { defaults } = await response.json()
    expect(discovery.networkScanInterval).toBe(7000)
    expect(load.getCurrentLoad('node')).toBe(1)
    expect(load.isAtCapacity('node')).toBe(true)
    await stop()
    await start()
    const saved = await fetch(url, { headers: { cookie } })
    expect((await saved.json()).values).toMatchObject(edits)
    expect(application.managers.load.getMaxConcurrentPerNode()).toBe(1)
    expect((await patch(defaults)).status).toBe(200)
    expect(JSON.parse(readFileSync(settingsFile, 'utf8'))).toEqual({})
  })

  it('retains the running configuration when a save fails', async () => {
    // Replace the parent directory with a file so a write fails even when tests run as root.
    rmSync(directory, { recursive: true })
    writeFileSync(directory, '')
    expect((await patch({ maxConcurrentPerNode: 7 })).status).toBe(500)
    expect(application.managers.load.getMaxConcurrentPerNode()).toBe(3)
  })
})
