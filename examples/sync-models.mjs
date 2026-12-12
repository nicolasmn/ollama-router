#!/usr/bin/env node
// Install in HOOKS_DIR. Change destination to a location writable by the router user.
import { randomUUID } from 'node:crypto'
import { rename, rm, writeFile } from 'node:fs/promises'
import { json } from 'node:stream/consumers'

const destination = new URL('./model-catalog.json', import.meta.url)
const { trigger, inventory } = await json(process.stdin)
if (!Array.isArray(inventory?.nodes)) throw new Error('Missing model inventory')

// Replace the catalog in one step. Repeating a delivery produces the same file.
if (trigger !== 'test') {
  const temp = new URL('./.' + randomUUID() + '.tmp', destination)
  try {
    await writeFile(temp, JSON.stringify(inventory, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
    await rename(temp, destination)
  } finally {
    await rm(temp, { force: true })
  }
}
