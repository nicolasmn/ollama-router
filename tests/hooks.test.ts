import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { createHmac } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import type { Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { text } from 'node:stream/consumers'
import { setTimeout as delay } from 'node:timers/promises'
import { createApp } from '../src/app.js'
import { HookBus } from '../src/hooks/bus.js'
import { parseHook, scripts, type Policy } from '../src/hooks/actions.js'
import { changes, matches, matchingEvent, snapshot, type Payload } from '../src/hooks/events.js'
import { HookService } from '../src/hooks/service.js'
import { ModelInfo, ModelProfile } from '../src/models.js'
import { disabledModelsStore } from '../src/routing-state.js'
import { adminFixture, close, listen, makeDiscovery, postJson, serverUrl, startServer } from './fixtures.js'

async function waitFor(condition: () => boolean) {
  const end = Date.now() + 10000
  while (!condition()) {
    if (Date.now() > end) throw new Error('Timed out waiting for hook')
    await delay(20)
  }
}

const node = 'http://node:11434'
const cloud = 'https://cloud.example'
const model = () => new ModelInfo('demo', 'demo', 10, new ModelProfile())
const script = { name: 'Catalog', events: ['model.added', 'model.removed'], action: { type: 'script', script: 'sync' } }

describe('inventory events', () => {
  it('isolates asynchronous typed subscribers and supports unsubscribe', async () => {
    const bus = new HookBus<string, { count: number }>()
    const observed: number[] = []
    const unsubscribe = bus.subscribe(batch => { batch.context.count = 42 })
    bus.subscribe(({ context }) => { observed.push(context.count) })
    bus.publish({ events: ['changed'], context: { count: 1 }, startup: false })
    expect(observed).toEqual([])
    await delay(0)
    expect(observed).toEqual([1])
    expect(unsubscribe()).toBe(true)
  })


  it('distinguishes per-node copies, digest updates, enablement and cluster membership', () => {
    const discovery = makeDiscovery({ [node]: { demo: {}, auto: {} }, [cloud]: {} }, [cloud])
    const nodes = discovery.getNodes()
    const local = nodes.get(node)!
    const remote = nodes.get(cloud)!
    local.models.get('demo')!.digest = 'abc'
    const initial = snapshot(nodes)
    expect(initial.models).toEqual(['demo'])
    local.reachable = false
    expect(changes(initial, snapshot(nodes))).toEqual([])
    remote.models.set('demo', model())
    const both = snapshot(nodes)
    expect(changes(initial, both)).toEqual([expect.objectContaining({ type: 'model.added', node: cloud, cloud: true })])
    local.models.get('demo')!.digest = 'def'
    disabledModelsStore.disable(node, 'demo')
    const disabled = snapshot(nodes)
    disabledModelsStore.reset()
    expect(changes(both, disabled).map(e => e.type)).toEqual(['model.updated', 'model.disabled'])
    expect(changes(disabled, snapshot(nodes))[0].type).toBe('model.enabled')
    nodes.delete(node)
    const onlyCloud = snapshot(nodes)
    expect(changes(both, onlyCloud).map(e => e.type)).toEqual(['model.removed'])
    nodes.clear()
    expect(changes(onlyCloud, snapshot(nodes)).map(e => e.type)).toEqual(['model.removed', 'model.unavailable'])
    expect(changes(snapshot(nodes), both).filter(e => e.type === 'model.available')).toHaveLength(1)
  })

  it('combines source, node, event and literal wildcard patterns', () => {
    const filter = { models: ['other', 'llama*.v*:8b'], nodes: [node], source: 'local' as const, events: ['model.added' as const] }
    const event = { type: 'model.added' as const, node, cloud: false, model: 'llama3.v2:8b' }
    expect(matches(filter, event)).toBe(true)
    expect(matches(filter, { ...event, model: 'llama3-v2:8b' })).toBe(false)
    expect(matches(filter, { ...event, cloud: true })).toBe(false)
    expect(matches(filter, { ...event, node: cloud })).toBe(false)
    expect(matches(filter, { ...event, type: 'model.removed' })).toBe(false)
  })

  it.each(['model.available', 'model.unavailable'] as const)('filters %s against all affected copies in either node order', type => {
    const filter = { models: ['demo'], nodes: [] as string[], source: 'all' as const, events: [type] }
    const empty = snapshot(new Map())
    const full = snapshot(makeDiscovery({ [node]: { demo: {} }, [cloud]: { demo: {} } }, [cloud]).getNodes())
    for (const inventory of [full, { ...full, nodes: [...full.nodes].reverse() }]) {
      const batch = type === 'model.available' ? changes(empty, inventory) : changes(inventory, empty)
      const transitions = batch.filter(event => matches(filter, event))
      expect(transitions).toHaveLength(1)
      const [event] = transitions
      expect(matchingEvent({ ...filter, source: 'cloud' }, event)).toMatchObject({ node: cloud, cloud: true })
      expect(matchingEvent({ ...filter, nodes: [node] }, event)).toMatchObject({ node, cloud: false })
      expect(matches({ ...filter, nodes: [node], source: 'cloud' }, event)).toBe(false)
      expect(matchingEvent(filter, event)).not.toHaveProperty('copies')
    }
  })
})

describe('hook delivery', () => {
  let directory: string
  let file: string
  let service: HookService
  let policy: Policy
  let server: Server | undefined
  const runs = () => service.list().hooks[0].runs
  const install = (body: string) => writeFileSync(join(directory, 'sync'), '#!/bin/sh\n' + body + '\n', { mode: 0o700 })
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'router-hooks-'))
    file = join(directory, 'hooks.json')
    policy = { directory, origins: [] }
    service = new HookService(file, policy)
  })
  afterEach(async () => {
    await service.stop()
    if (server) await close(server)
    server = undefined
    rmSync(directory, { recursive: true, force: true })
  })

  // A directory at the destination makes atomic replacement fail even when running as root.
  function interruptStorage() {
    renameSync(file, file + '.backup')
    mkdirSync(file)
    return () => {
      rmSync(file, { recursive: true })
      renameSync(file + '.backup', file)
    }
  }

  it('delivers changes observed while the first hook and its initial sync are being saved', async () => {
    const output = join(directory, 'capture')
    install('(cat; echo) >> "' + output + '"')
    const nodes = makeDiscovery({ [node]: {} }).getNodes()
    service.observe(nodes)
    await delay(0)
    const saving = service.save({ ...script, sync: true })
    // Let the save take its inventory snapshot, then change it before the async write finishes.
    await Promise.resolve()
    nodes.get(node)!.models.set('demo', model())
    service.observe(nodes)
    await saving
    service.observe(nodes)
    await waitFor(() => runs().length === 2 && runs().every(run => run.status === 'success'))
    const payloads: Payload[] = readFileSync(output, 'utf8').trim().split('\n').map(line => JSON.parse(line))
    expect(payloads.map(p => [p.trigger, p.inventory.models])).toEqual([['manual', []], ['change', ['demo']]])
    expect(payloads[1].events[0]).toMatchObject({ type: 'model.added', model: 'demo' })
  })

  it('retries writing a completed delivery without replaying the action', async () => {
    let calls = 0
    let restore: (() => void) | undefined
    server = await listen(async (req, res) => {
      await text(req)
      if (++calls === 1) restore = interruptStorage()
      res.writeHead(204).end()
    })
    const url = serverUrl(server)
    policy.origins.push(url)
    service.observe(new Map())
    await service.save({ ...script, sync: true, retries: 0, action: { type: 'webhook', url } })
    await waitFor(() => runs()[0]?.status === 'success')
    restore!()
    await waitFor(() => JSON.parse(readFileSync(file, 'utf8'))[0].jobs.length === 0)
    await service.stop()
    service = new HookService(file, policy)
    expect(runs()).toMatchObject([{ attempts: 1, status: 'success' }])
    expect(calls).toBe(1)
  })

  it('migrates embedded history once and keeps failed payloads retryable across restarts', async () => {
    const output = join(directory, 'capture')
    install('cat > "' + output + '"')
    const id = await service.save(script)
    await service.stop()

    const legacy = JSON.parse(readFileSync(file, 'utf8'))
    const payload: Payload = {
      deliveryId: 'original', timestamp: new Date().toISOString(), trigger: 'manual', events: [],
      inventory: { nodes: [], models: ['previous-inventory'] },
    }
    legacy[0].history.push({ status: 'failed', attempts: 1, next: 0, payload })
    writeFileSync(file, JSON.stringify(legacy))
    service = new HookService(file, policy)
    service.observe(new Map())
    const other = await service.save({ ...script, name: 'Another hook' })
    const history = file + '.history'
    const [record] = readdirSync(history)
    const archived = join(history, record)
    const original = statSync(archived)
    expect(original.mode & 0o777).toBe(0o600)
    expect(readFileSync(file, 'utf8')).not.toContain('previous-inventory')
    expect(JSON.parse(readFileSync(archived, 'utf8')).payload).toEqual(payload)

    await service.run(other, 'manual')
    await waitFor(() => service.list().hooks[1].runs[0]?.status === 'success')
    expect(statSync(archived).ino).toBe(original.ino)
    expect(statSync(archived).mtimeMs).toBe(original.mtimeMs)
    await service.stop()
    service = new HookService(file, policy)
    service.observe(new Map())
    await service.run(id, 'retry', payload.deliveryId)
    await waitFor(() => runs()[0]?.status === 'success')
    expect(JSON.parse(readFileSync(output, 'utf8'))).toEqual(payload)
    expect(readdirSync(history)).not.toContain(record)
    await service.remove(id)
    await service.remove(other)
    expect(readdirSync(history)).toEqual([])
  })

  it('retains the previous history if committing a manual retry fails', async () => {
    install('exit 1')
    service.observe(new Map())
    const id = await service.save({ ...script, sync: true, retries: 0 })
    await waitFor(() => runs()[0]?.status === 'failed')
    const delivery = runs()[0].deliveryId
    const restore = interruptStorage()
    await expect(service.run(id, 'retry', delivery)).rejects.toThrow()
    restore()
    expect(runs()).toMatchObject([{ deliveryId: delivery, status: 'failed' }])
    await service.stop()
    service = new HookService(file, policy)
    expect(runs()).toMatchObject([{ deliveryId: delivery, status: 'failed' }])
  })

  it('retains ordered changes through a failed write and retries without another transition', async () => {
    const output = join(directory, 'capture')
    install('cat >> "' + output + '"')
    await service.save(script)
    const nodes = makeDiscovery({ [node]: {} }).getNodes()
    service.observe(nodes)
    const restore = interruptStorage()
    nodes.get(node)!.models.set('demo', model())
    service.observe(nodes)
    await waitFor(() => runs()[0]?.events.length === 1)
    const deliveryId = runs()[0].deliveryId
    nodes.get(node)!.models.clear()
    service.observe(nodes)
    await waitFor(() => runs()[0]?.events.length === 2)
    expect(runs()[0].attempts).toBe(0)
    restore()
    service.observe(nodes)
    await waitFor(() => runs()[0]?.status === 'success')
    const payload: Payload = JSON.parse(readFileSync(output, 'utf8'))
    expect(payload.deliveryId).toBe(deliveryId)
    expect(payload.events.map(event => event.type)).toEqual(['model.added', 'model.removed'])
    expect(payload.inventory.models).toEqual([])
    expect(runs()).toHaveLength(1)
  })

  it('resumes saved jobs and startup deliveries after a failed startup write', async () => {
    install('exit 0')
    await service.save({ ...script, startup: true })
    service.observe(new Map())
    await service.stop()
    const original = runs()[0].deliveryId
    service = new HookService(file, policy)
    const restore = interruptStorage()
    service.observe(new Map())
    await waitFor(() => runs().length === 2)
    restore()
    await waitFor(() => runs().filter(run => run.status === 'success').length === 2)
    expect(runs()[1].deliveryId).toBe(original)
    expect(runs()[0].trigger).toBe('startup')
  })

  it('saves a hook and initial synchronization together or neither', async () => {
    install('exit 0')
    const withSync = { ...script, sync: true }
    await expect(service.save(withSync)).rejects.toThrow('initial discovery')
    expect(service.list().hooks).toHaveLength(0)
    service.observe(new Map())
    await expect(service.save({ ...script, sync: 'true' })).rejects.toThrow('boolean')
    await expect(service.save({ ...withSync, enabled: false })).rejects.toThrow('Enable')
    const id = await service.save(withSync)
    await waitFor(() => runs()[0]?.status === 'success')
    expect(service.list().hooks).toHaveLength(1)
    expect(service.list().hooks[0]).not.toHaveProperty('sync')
    expect(runs()).toHaveLength(1)
    expect(runs()[0].trigger).toBe('manual')
    const restore = interruptStorage()
    await expect(service.save({ ...withSync, name: 'Updated' }, id)).rejects.toThrow()
    restore()
    expect(service.list().hooks[0].name).toBe(script.name)
    expect(runs()).toHaveLength(1)
  })

  it('only accepts listed executables and exact allowed webhook origins', () => {
    install('exit 0')
    symlinkSync(join(directory, 'sync'), join(directory, 'alias'))
    expect(scripts(directory)).toEqual(['sync'])
    for (const name of ['alias', '../sync', '/bin/sh', 'sync --version']) {
      expect(() => parseHook({ ...script, action: { type: 'script', script: name } }, 'id', policy)).toThrow()
    }
    policy.origins.push('https://receiver.example')
    for (const url of ['https://receiver.example.invalid', 'http://receiver.example', 'https://user@receiver.example']) {
      expect(() => parseHook({ ...script, action: { type: 'webhook', url } }, 'id', policy)).toThrow()
    }
    expect(() => parseHook({ ...script, action: { type: 'webhook', url: policy.origins[0], headers: { Host: 'invalid' } } }, 'id', policy)).toThrow()
  })

  it('establishes a silent baseline and sends matching changes with the full inventory on stdin', async () => {
    const output = join(directory, 'capture')
    install('cat >> "' + output + '"')
    const discovery = makeDiscovery({ [node]: { keep: {}, old: {} } })
    const nodes = discovery.getNodes()
    const id = await service.save({ ...script, models: ['de*', 'old'] })
    service.observe(nodes)
    service.observe(nodes)
    const local = nodes.get(node)!
    local.models.delete('old')
    local.models.set('demo', model())
    local.models.set('other', model())
    service.observe(nodes)
    await waitFor(() => runs()[0]?.status === 'success')
    const payload: Payload = JSON.parse(readFileSync(output, 'utf8'))
    expect(payload.trigger).toBe('change')
    expect(payload.events.map(event => event.type)).toEqual(['model.added', 'model.removed'])
    expect(payload.inventory.models).toEqual(['demo', 'keep', 'other'])
    expect(runs()).toHaveLength(1)
    expect(statSync(file).mode & 0o777).toBe(0o600)
    await service.run(id, 'test')
    await service.run(id, 'manual')
    await waitFor(() => runs().filter(run => run.status === 'success').length === 3)
    expect(runs().map(run => run.trigger)).toEqual(['manual', 'test', 'change'])
  })

  it('signs the exact POST body, redacts credentials, refuses redirects and retries the same delivery after restart', async () => {
    const received: string[] = []
    const signatures: string[] = []
    let authorized = false
    server = await listen(async (req, res) => {
      received.push(await text(req))
      signatures.push(String(req.headers['x-hook-signature']))
      authorized = req.headers.authorization === 'Bearer secret-token' && req.headers['x-private'] === 'sensitive'
      if (received.length === 1) res.writeHead(307, { location: '/redirected' })
      res.end('no response body in history')
    })
    const origin = serverUrl(server)
    policy.origins.push(origin)
    const action = { type: 'webhook', url: origin + '/private-path', bearer: 'secret-token',
      headers: { 'X-Private': 'sensitive' }, signingKey: 'secret-key' }
    const id = await service.save({ ...script, startup: true, action })
    const safe = JSON.stringify(service.list())
    for (const secret of ['secret-token', 'sensitive', 'secret-key', 'private-path']) expect(safe).not.toContain(secret)
    await service.save({ ...script, startup: true, action: { type: 'webhook' } }, id)
    service.observe(new Map())
    await waitFor(() => runs()[0]?.status === 'retrying')
    expect(runs()[0].error).toBe('Webhook returned HTTP 307.')
    expect(received).toHaveLength(1)
    await service.stop()
    const persisted = JSON.parse(readFileSync(file, 'utf8'))
    persisted[0].jobs[0].next = 0
    writeFileSync(file, JSON.stringify(persisted))
    service = new HookService(file, policy)
    service.observe(new Map())
    await waitFor(() => runs().filter(run => run.status === 'success').length === 2)
    expect(received[1]).toEqual(received[0])
    expect(authorized).toBe(true)
    expect(signatures[1]).toEqual('sha256=' + createHmac('sha256', 'secret-key').update(received[1]).digest('hex'))
    expect(runs()[1].attempts).toBe(2)
  })

  it('serializes runs, batches changes while busy and cancels pending work on edit', async () => {
    install('sleep 20')
    const id = await service.save({ ...script, startup: true })
    const nodes = makeDiscovery({ [node]: {} }).getNodes()
    service.observe(nodes)
    await waitFor(() => runs()[0]?.status === 'running')
    for (const name of ['a','b','c']) {
      nodes.get(node)!.models.set(name, model())
      service.observe(nodes)
    }
    await waitFor(() => runs()[1]?.events.length === 3)
    expect(runs().map(run => run.status)).toEqual(['running', 'pending'])
    await service.save({ ...script, enabled: false }, id)
    expect(runs().map(run => run.status)).toEqual(['cancelled', 'cancelled'])
    await expect(service.run(id, 'manual')).rejects.toThrow()
    await service.remove(id)
    expect(service.list().hooks).toHaveLength(0)
  })

  it('records timeouts, redacts script output and permits manual retry', async () => {
    install('echo private >&2; sleep 20')
    const id = await service.save({ ...script, timeout: 1, retries: 0 })
    service.observe(new Map())
    const delivery = await service.run(id, 'manual')
    await waitFor(() => runs()[0]?.status === 'failed')
    expect(runs()[0].error).toBe('Execution timed out.')
    install('exit 0')
    expect(await service.run(id, 'retry', delivery)).toBe(delivery)
    await waitFor(() => runs()[0]?.status === 'success')
  })
})

it('detects changes from public Ollama writes and ignores malformed or failed probes', async () => {
  const admin = adminFixture()
  const directory = mkdtempSync(join(tmpdir(), 'hook-app-'))
  const output = join(directory, 'received')
  writeFileSync(join(directory, 'sync'), '#!/bin/sh\ncat > "' + output + '"\n', { mode: 0o700 })
  let inventory: unknown = { models: [] }
  const upstream = await listen(async (req, res) => {
    await text(req)
    res.setHeader('content-type', 'application/json')
    if (req.url === '/api/copy') inventory = { models: [{ name: 'demo', digest: 'first' }] }
    if (inventory === null) res.statusCode = 503
    res.end(JSON.stringify(req.url === '/api/tags' ? inventory : { capabilities: ['tools'] }))
  })
  const app = await createApp({
    ollamaNodes: [serverUrl(upstream)], port: 0, autoDiscover: false, discoveryInterval: 60000,
    networkScanInterval: 60000, maxConcurrentPerNode: 3, metricsFile: join(directory, 'metrics.json'), authFile: admin.file,
    hookPolicy: { directory, origins: [] },
  })
  const { hooks, discovery, ws } = app.managers
  try {
    // Keep idle connections across multiple probes and process launches on slow CI hosts.
    app.server.keepAliveTimeout = upstream.keepAliveTimeout = 30000
    const base = await startServer(app.server)
    await waitFor(() => hooks.list().ready)
    const headers = { cookie: 'router_session=test-secret' }
    const denied = await fetch(base + '/admin/hooks')
    expect(denied.status).toBe(403)
    expect(await denied.json()).toEqual({ error: 'Forbidden' })
    const listing = await fetch(base + '/admin/hooks', { headers })
    expect(await listing.json()).toMatchObject({ hooks: [], scripts: ['sync'] })
    const invalid = await postJson(base, '/admin/hooks', {}, headers)
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toHaveProperty('error')
    const disabled = await postJson(base, '/admin/hooks', { ...script, enabled: false, sync: true }, headers)
    expect(disabled.status).toBe(400)
    expect(await disabled.json()).toHaveProperty('error')
    expect(hooks.list().hooks).toHaveLength(0)
    const created = await postJson(base, '/admin/hooks', { ...script, events: [...script.events, 'model.updated'] }, headers)
    expect(created.status).toBe(201)
    const { id } = await created.json()
    const runs = () => hooks.list().hooks[0].runs
    const copied = await postJson(base, '/api/copy', { source: 'src', destination: 'demo' })
    expect(copied.status).toBe(200)
    expect(await copied.json()).toEqual({ capabilities: ['tools'] })
    const local = discovery.getNodes().get(serverUrl(upstream))!
    await waitFor(() => runs()[0]?.status === 'success')
    const payload = JSON.parse(readFileSync(output, 'utf8'))
    expect(payload.events[0]).toMatchObject({ type: 'model.added', model: 'demo' })
    expect(payload.inventory.nodes[0].models[0].capabilities).toContain('tools')
    expect(local.models.get('demo')?.digest).toBe('first')
    expect(local.models.get('demo')?.profile.supportsTools).toBe(true)
    for (const malformed of [null, {}, { models: [null] }]) {
      inventory = malformed
      await discovery.performProbe()
      expect(local.models.has('demo')).toBe(true)
    }
    expect(runs()).toHaveLength(1)
    inventory = { models: [{ name: 'demo', digest: 'replacement' }] }
    await discovery.performProbe()
    await waitFor(() => runs().length === 2 && runs()[0].status === 'success')
    expect(runs()[0].events[0]).toMatchObject({ type: 'model.updated', previousDigest: 'first', digest: 'replacement' })
    inventory = { models: [] }
    await discovery.performProbe()
    expect(local.models.size).toBe(0)
    await waitFor(() => runs().length === 3 && runs()[0].status === 'success')
    expect(runs()[0].events[0].type).toBe('model.removed')
    const edited = await fetch(base + '/admin/hooks/' + id, {
      method: 'PUT', headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ ...script, sync: true }),
    })
    expect(await edited.json()).toEqual({ id })
    await waitFor(() => runs().length === 4 && runs()[0].status === 'success')
    expect(runs()[0].trigger).toBe('manual')
    expect(hooks.list().hooks).toHaveLength(1)
    expect((await fetch(base + '/admin/hooks/' + id, { method: 'DELETE', headers })).status).toBe(204)
    expect(hooks.list().hooks).toHaveLength(0)
  } finally {
    ws.stop()
    discovery.stopPeriodicProbe()
    await hooks.stop()
    await close(app.server)
    await close(upstream)
    admin.dispose()
    rmSync(directory, { recursive: true })
  }
})
