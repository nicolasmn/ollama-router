import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { createLogger } from './logger.js'

export const tuningDefaults = {
  adaptiveReasoning: false,
  decisionTimeout: 200,
  adaptiveContext: false,
  predictiveRouting: false,
}
export type TuningSettings = typeof tuningDefaults

export interface RouterSettings extends TuningSettings {
  maxConcurrentPerNode: number
  fallbackToAuto: boolean
  inferenceTimeout: number
  autoDiscover: boolean
  discoveryInterval: number
  networkScanInterval: number
  networkScanIntervalActive: number
}

export class InvalidSetting extends Error {}

function validatePatch(input: unknown, defaults: RouterSettings): Partial<RouterSettings> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new InvalidSetting('Expected a settings object.')
  }
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(defaults, key)) throw new InvalidSetting(`Unknown setting: ${key}`)
    if (typeof defaults[key as keyof RouterSettings] === 'boolean') {
      if (typeof value !== 'boolean') throw new InvalidSetting(`${key} must be true or false.`)
    } else {
      const min = key === 'inferenceTimeout' ? 0 : 1
      if (!Number.isInteger(value) || value < min || value > 2_147_483_647) {
        throw new InvalidSetting(`${key} must be a whole number between ${min} and 2147483647.`)
      }
    }
  }
  return input as Partial<RouterSettings>
}

/** Only explicit differences from startup configuration survive a restart. */
export class RouterSettingsStore {
  values: Readonly<RouterSettings>
  constructor(
    readonly defaults: Readonly<RouterSettings>,
    private readonly file: string,
    private readonly apply: (values: RouterSettings) => void,
  ) {
    this.values = defaults
    try {
      const overrides = validatePatch(JSON.parse(readFileSync(file, 'utf8')), defaults)
      this.values = { ...defaults, ...overrides }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        createLogger('settings').warn({ file, err }, 'Could not load router settings, using startup configuration')
      }
    }
    this.apply(this.values)
  }

  update(input: unknown): void {
    const next = { ...this.values, ...validatePatch(input, this.defaults) }
    const overrides = Object.fromEntries(
      Object.entries(next).filter(([key, value]) => value !== this.defaults[key as keyof RouterSettings]),
    )
    // Keep small, infrequent admin writes synchronous so concurrent edits merge in order.
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.${process.pid}.tmp`
    writeFileSync(tmp, JSON.stringify(overrides, null, 2) + '\n', { mode: 0o600 })
    renameSync(tmp, this.file)
    this.values = next
    this.apply(next)
  }
}
