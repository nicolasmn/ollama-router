import { randomUUID } from 'node:crypto'
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/** Replace the whole snapshot, including on first creation, with owner-only permissions. */
export function writePrivateJson(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const temp = file + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(temp, JSON.stringify(value) + '\n', { mode: 0o600, flag: 'wx', flush: true })
    renameSync(temp, file)
  } finally {
    rmSync(temp, { force: true })
  }
}
