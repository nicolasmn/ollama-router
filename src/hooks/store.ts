import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createLogger } from '../logger.js'
import type { Hook } from './actions.js'
import type { Payload } from './events.js'

const logger = createLogger('hooks')
const recordName = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.json$/

export interface Run {
  payload: Payload
  attempts: number
  status: 'pending' | 'running' | 'retrying' | 'success' | 'failed' | 'cancelled'
  error?: string
  duration?: number
  next: number
}
export interface Entry {
  hook: Hook
  jobs: Run[]
  history: Run[]
}

async function writeJson(file: string, value: unknown) {
  const temp = file + '.' + randomUUID() + '.tmp'
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  try {
    await writeFile(temp, JSON.stringify(value), { mode: 0o600, flag: 'wx', flush: true })
    await rename(temp, file)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}

/** The queue file is the commit point. Archived runs are immutable, even on manual retry. */
export class HookStore {
  private directory: string
  private names = new WeakMap<Run, string>()
  private files = new Set<string>()

  constructor(private file: string) {
    this.directory = file + '.history'
  }

  load(): Entry[] {
    let data: string
    try {
      data = readFileSync(this.file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
    const state = JSON.parse(data)
    if (!Array.isArray(state)) throw new Error('Invalid hook state')
    for (const entry of state) {
      if (!entry.hook?.id || !Array.isArray(entry.jobs) || !Array.isArray(entry.history)) {
        throw new Error('Invalid hook entry')
      }
      entry.history = entry.history.map((item: string | Run) => {
        // Older queue files embedded the entire history. Migrate on the next write.
        if (typeof item !== 'string') return item
        if (!recordName.test(item)) throw new Error('Invalid hook history reference')
        const run: Run = JSON.parse(readFileSync(join(this.directory, item), 'utf8'))
        this.names.set(run, item)
        return run
      })
    }
    // Include orphaned records left by a crash between writing a record and its index.
    if (existsSync(this.directory)) {
      this.files = new Set(readdirSync(this.directory).filter(name => recordName.test(name)))
    }
    return state
  }

  async save(state: Entry[]) {
    const live = new Set<string>()
    const index = []
    for (const { hook, jobs, history } of state) {
      const records = []
      for (const run of history) {
        let name = this.names.get(run)
        if (!name) {
          name = randomUUID() + '.json'
          await writeJson(join(this.directory, name), run)
          this.names.set(run, name)
          this.files.add(name)
        }
        live.add(name)
        records.push(name)
      }
      index.push({ hook, jobs, history: records })
    }
    await writeJson(this.file, index)
    // A failed cleanup must never roll back a committed queue or repeat a delivery.
    for (const name of this.files) {
      if (live.has(name)) continue
      try {
        await rm(join(this.directory, name), { force: true })
        this.files.delete(name)
      } catch {
        logger.warn('Could not remove expired hook history. Will retry on the next write.')
      }
    }
  }
}
