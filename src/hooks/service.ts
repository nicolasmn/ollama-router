import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { createLogger } from '../logger.js'
import type { NodeInfo } from '../models.js'
import { execute, HookError, parseHook, publicHook, scripts, type Hook, type Policy } from './actions.js'
import { HookBus, type Batch } from './bus.js'
import { changes, eventTypes, matchingEvent, snapshot, type Inventory, type ObservedEvent, type Payload } from './events.js'

const logger = createLogger('hooks')
const retryMs = [5000, 15000, 60000]

interface Run {
  payload: Payload
  attempts: number
  status: 'pending' | 'running' | 'retrying' | 'success' | 'failed' | 'cancelled'
  error?: string
  duration?: number
  next: number
}
interface Entry {
  hook: Hook
  jobs: Run[]
  history: Run[]
}
type State = Entry[]

function find(state: State, id: string) {
  const entry = state.find(item => item.hook.id === id)
  if (!entry) throw new HookError('Hook not found.')
  return entry
}

function archive(entry: Entry, run: Run) {
  // Retain full snapshots only when manual retry needs the original payload.
  if (run.status !== 'failed') run.payload.inventory = { nodes: [], models: [] }
  entry.history.unshift(run)
  entry.history.length = Math.min(100, entry.history.length)
}

function summary({ payload, ...run }: Run) {
  const { deliveryId, timestamp, trigger, events } = payload
  return { ...run, deliveryId, timestamp, trigger, events }
}

function enqueue(entry: Entry, trigger: Payload['trigger'], inventory: Inventory, events: Payload['events'] = []) {
  const tail = entry.jobs.at(-1)
  if (trigger === 'change' && tail?.status === 'pending' && tail.payload.trigger === trigger) {
    tail.payload.events.push(...events)
    tail.payload.inventory = inventory
    return tail.payload.deliveryId
  }
  const deliveryId = randomUUID()
  entry.jobs.push({
    payload: { deliveryId, timestamp: new Date().toISOString(), trigger, inventory, events },
    attempts: 0, status: 'pending', next: Date.now(),
  })
  return deliveryId
}

/** Serialized, atomic state transitions. Only delivery runs concurrently, once per hook. */
export class HookService {
  readonly events = new HookBus<ObservedEvent, Inventory>()
  private state: State = []
  private inventory?: Inventory
  private writes = Promise.resolve()
  private active = new Map<string, AbortController>()
  private timer?: NodeJS.Timeout
  private unflushed = false
  private stopped = false
  private unavailable = false

  constructor(private file: string, private policy: Policy) {
    this.events.subscribe(batch => this.dispatch(batch))
    try {
      const state = JSON.parse(readFileSync(file, 'utf8'))
      if (!Array.isArray(state)) throw new Error()
      for (const entry of state) {
        if (!entry.hook?.id || !Array.isArray(entry.jobs) || !Array.isArray(entry.history)) throw new Error()
        for (const run of entry.jobs) if (run.status === 'running') run.status = 'retrying'
      }
      this.state = state
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.unavailable = true
        logger.error('Cannot load hook state. Hooks locked to preserve the file.')
      }
    }
  }

  private async persist(state: State) {
    const temp = this.file + '.' + randomUUID() + '.tmp'
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 })
    try {
      await writeFile(temp, JSON.stringify(state), { mode: 0o600, flag: 'wx', flush: true })
      await rename(temp, this.file)
    } finally {
      await rm(temp, { force: true })
    }
  }

  private change<T>(update: (draft: State) => T, onFailure: 'rollback' | 'retain' = 'rollback') {
    const result = this.writes.then(async () => {
      if (this.unavailable) throw new HookError('Hook storage unavailable. Check the server logs.')
      const draft = structuredClone(this.state)
      const value = update(draft)
      try {
        await this.persist(draft)
        this.unflushed = false
      } catch (error) {
        if (onFailure === 'rollback') throw error
        // Discovery cannot replay a transition. Keep its jobs in order so the
        // next successful snapshot includes them, even if no more models change.
        this.unflushed = true
        logger.error('Failed to persist hook events. Retaining queued work in memory.')
      }
      this.state = draft
      return value
    })
    this.writes = result.then(() => {}, () => {})
    return result
  }

  /** First observation is a silent baseline except for explicit startup subscriptions. */
  observe(nodes: Map<string, NodeInfo>) {
    if (this.stopped || this.unavailable) return
    const before = this.inventory
    const inventory = snapshot(nodes)
    this.inventory = inventory
    const events = before ? changes(before, inventory) : []
    if (before && !events.length) return
    this.events.publish({ events, context: inventory, startup: !before })
  }

  private async dispatch({ events, context: inventory, startup }: Batch<ObservedEvent, Inventory>) {
    if (!this.state.length) return
    await this.change(state => {
      for (const entry of state) {
        if (!entry.hook.enabled) continue
        if (startup && entry.hook.startup) enqueue(entry, 'startup', inventory)
        const matching = events.flatMap(event => matchingEvent(entry.hook, event) ?? [])
        if (matching.length) enqueue(entry, 'change', inventory, matching)
      }
    }, 'retain')
    this.pump()
  }

  list() {
    if (this.unavailable) throw new HookError('Hook storage unavailable. Check the server logs.')
    return {
      ready: !!this.inventory, events: eventTypes, nodes: this.inventory?.nodes.map(n => n.node) ?? [],
      scripts: scripts(this.policy.directory), origins: this.policy.origins,
      hooks: this.state.map(({ hook, jobs, history }) => ({
        ...publicHook(hook), runs: [...jobs, ...history].map(summary),
      })),
    }
  }

  async save(value: unknown, id?: string) {
    // Sync belongs to this save operation and must never become a saved setting.
    const sync = value && typeof value === 'object' && 'sync' in value ? value.sync : false
    if (typeof sync !== 'boolean') throw new HookError('Expected a boolean sync option.')
    const saved = await this.change(state => {
      const entry = id ? find(state, id) : undefined
      const hook = parseHook(value, id ?? randomUUID(), this.policy, entry?.hook)
      const target: Entry = { hook, jobs: [], history: entry?.history ?? [] }
      if (entry) {
        for (const run of entry.jobs) archive(target, { ...run, status: 'cancelled' })
        state[state.indexOf(entry)] = target
      } else state.push(target)
      if (sync) {
        if (!hook.enabled) throw new HookError('Enable this hook first.')
        if (!this.inventory) throw new HookError('Wait for initial discovery to finish.')
        enqueue(target, 'manual', this.inventory)
      }
      return hook.id
    })
    if (id) this.active.get(id)?.abort()
    this.pump()
    return saved
  }

  async remove(id: string) {
    await this.change(state => state.splice(state.indexOf(find(state, id)), 1))
    this.active.get(id)?.abort()
    this.pump()
  }

  async run(id: string, trigger: 'manual' | 'test' | 'retry', retryId?: string) {
    const inventory = this.inventory
    if (!inventory) throw new HookError('Wait for initial discovery to finish.')
    const deliveryId = await this.change(state => {
      const entry = find(state, id)
      if (trigger !== 'test' && !entry.hook.enabled) throw new HookError('Enable this hook first.')
      if (entry.jobs.length >= 100) throw new HookError('Too many queued executions.')
      if (trigger === 'retry') {
        const failed = entry.history.find(run => run.payload.deliveryId === retryId && run.status === 'failed')
        if (!failed) throw new HookError('Failed delivery not found.')
        entry.history.splice(entry.history.indexOf(failed), 1)
        entry.jobs.push({ payload: failed.payload, attempts: 0, status: 'retrying', next: Date.now() })
        return failed.payload.deliveryId
      }
      return enqueue(entry, trigger, inventory, trigger === 'test' ? [{
        type: entry.hook.events[0], model: 'example:latest', node: 'http://example.invalid:11434', cloud: false,
      }] : [])
    })
    this.pump()
    return deliveryId
  }

  private pump() {
    if (this.stopped || !this.inventory) return
    clearTimeout(this.timer)
    if (this.unflushed) {
      // Retry the entire current queue through the same serialized writer.
      this.timer = setTimeout(() => {
        void this.change(() => undefined, 'retain').then(() => this.pump())
      }, 5000)
      return
    }
    let wake = Infinity
    for (const { hook, jobs } of this.state) {
      const job = jobs[0]
      if (!job || this.active.has(hook.id)) continue
      if (job.next > Date.now()) {
        wake = Math.min(wake, job.next)
        continue
      }
      const controller = new AbortController()
      this.active.set(hook.id, controller)
      void this.deliver(hook.id, controller.signal).catch(() => {
        logger.error({ hookId: hook.id }, 'Failed to persist hook delivery state. Retrying in 5s.')
        const pending = this.state.find(entry => entry.hook.id === hook.id)?.jobs[0]
        if (pending) pending.next = Date.now() + 5000
      }).finally(() => {
        this.active.delete(hook.id)
        this.pump()
      })
    }
    if (Number.isFinite(wake)) this.timer = setTimeout(() => this.pump(), Math.max(0, wake - Date.now()))
  }

  private async deliver(id: string, signal: AbortSignal) {
    const assignment = await this.change(state => {
      const entry = state.find(item => item.hook.id === id)
      const run = entry?.jobs[0]
      if (!entry || !run || signal.aborted) return
      run.status = 'running'
      run.attempts++
      return { hook: entry.hook, run }
    })
    if (!assignment || signal.aborted) return
    const { hook, run } = assignment
    const start = Date.now()
    let failure: string | undefined
    try {
      await execute(hook, run.payload, this.policy, signal)
    } catch (err) {
      failure = err instanceof HookError ? err.message : 'Execution failed.'
    }
    if (signal.aborted) return
    await this.change(state => {
      const entry = state.find(item => item.hook.id === id)
      const job = entry?.jobs[0]
      if (!entry || !job || job.payload.deliveryId !== run.payload.deliveryId) return
      job.duration = Date.now() - start
      job.error = failure
      if (failure && job.attempts <= hook.retries) {
        job.status = 'retrying'
        job.next = Date.now() + retryMs[Math.min(job.attempts - 1, retryMs.length - 1)]
      } else {
        job.status = failure ? 'failed' : 'success'
        entry.jobs.shift()
        archive(entry, job)
      }
    })
  }

  async stop() {
    this.stopped = true
    clearTimeout(this.timer)
    for (const controller of this.active.values()) controller.abort()
    // Let observers already scheduled by the current discovery cycle enqueue their writes.
    await Promise.resolve()
    await this.writes
    if (this.unflushed) {
      await this.change(() => undefined, 'retain')
      if (this.unflushed) logger.error('Shutting down with unsaved hook events.')
    }
  }
}
