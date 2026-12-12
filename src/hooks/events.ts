import type { NodeInfo } from '../models.js'
import { VIRTUAL_MODELS } from '../request-router.js'
import { disabledModelsStore } from '../routing-state.js'

export interface HookPayload<Event, Inventory> {
  deliveryId: string
  timestamp: string
  trigger: 'change' | 'startup' | 'test' | 'manual'
  events: Event[]
  inventory: Inventory
}

export const eventTypes = [
  'model.added', 'model.removed', 'model.updated', 'model.available',
  'model.unavailable', 'model.enabled', 'model.disabled',
] as const
export type EventType = typeof eventTypes[number]
export interface ModelEvent {
  type: EventType
  node: string
  model: string
  cloud: boolean
  digest?: string
  previousDigest?: string
}
export interface Inventory {
  models: string[]
  nodes: {
    node: string
    cloud: boolean
    models: { name: string; enabled: boolean; capabilities: string[]; digest?: string }[]
  }[]
}
export type Payload = HookPayload<ModelEvent, Inventory>

export function snapshot(nodes: Map<string, NodeInfo>): Inventory {
  const names = new Set<string>()
  const entries = Array.from(nodes, ([host, info]) => {
    const models = []
    for (const [name, model] of info.models) {
      if (VIRTUAL_MODELS.has(name)) continue
      names.add(name)
      models.push({
        name, digest: model.digest, enabled: !disabledModelsStore.isDisabled(host, name),
        capabilities: model.profile.capabilityList,
      })
    }
    return { node: host, cloud: info.cloud, models }
  })
  return { nodes: entries, models: [...names].sort() }
}

function copies(inventory: Inventory) {
  return new Map(inventory.nodes.flatMap(({ node, cloud, models }) =>
    models.map(model => [JSON.stringify([node, model.name]), { node, cloud, ...model }] as const)))
}

/** Compare complete probe cycles. Moving a copy between nodes does not change cluster membership. */
export function changes(before: Inventory, after: Inventory): ModelEvent[] {
  const previous = copies(before)
  const current = copies(after)
  const events: ModelEvent[] = []
  const added = new Set(after.models)
  const removed = new Set(before.models)
  for (const name of before.models) added.delete(name)
  for (const name of after.models) removed.delete(name)
  for (const [key, { node, cloud, name: model, enabled, digest }] of current) {
    const old = previous.get(key)
    const details = { node, cloud, model, digest }
    if (!old) {
      events.push({ type: 'model.added', ...details })
      if (added.delete(model)) events.push({ type: 'model.available', ...details })
    } else {
      if (digest && old.digest && digest !== old.digest) {
        events.push({ type: 'model.updated', ...details, previousDigest: old.digest })
      }
      if (enabled !== old.enabled) events.push({ type: enabled ? 'model.enabled' : 'model.disabled', ...details })
    }
  }
  for (const [key, { node, cloud, name: model, digest }] of previous) {
    if (current.has(key)) continue
    events.push({ type: 'model.removed', node, cloud, model, digest })
    if (removed.delete(model)) events.push({ type: 'model.unavailable', node, cloud, model, digest })
  }
  return events
}

// Only '*' has special meaning. Use substring searches to avoid regex backtracking.
function matchesPattern(value: string, pattern: string) {
  const parts = pattern.split('*')
  if (parts.length === 1) return value === pattern
  const prefix = parts.shift()!
  const suffix = parts.pop()!
  if (!value.startsWith(prefix) || !value.endsWith(suffix)) return false
  let offset = prefix.length
  for (const part of parts) {
    const index = value.indexOf(part, offset)
    if (index < 0) return false
    offset = index + part.length
  }
  return offset <= value.length - suffix.length
}

export interface Subscription {
  events: EventType[]
  models: string[]
  nodes: string[]
  source: 'all' | 'local' | 'cloud'
}

export function matches(hook: Subscription, event: ModelEvent) {
  return hook.events.includes(event.type) &&
    (hook.source === 'all' || hook.source === (event.cloud ? 'cloud' : 'local')) &&
    (!hook.nodes.length || hook.nodes.includes(event.node)) &&
    (!hook.models.length || hook.models.some(pattern => matchesPattern(event.model, pattern)))
}
