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
interface ModelCopy {
  node: string
  cloud: boolean
  digest?: string
}
export interface ModelEvent extends ModelCopy {
  type: EventType
  model: string
  previousDigest?: string
}
/** A cluster transition may involve several copies. Select the payload's copy per subscription. */
export interface ObservedEvent extends ModelEvent {
  copies?: ModelCopy[]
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
export function changes(before: Inventory, after: Inventory): ObservedEvent[] {
  const previous = copies(before)
  const current = copies(after)
  const events: ObservedEvent[] = []
  const oldNames = new Set(before.models)
  const newNames = new Set(after.models)
  const transitions = new Map<string, { type: EventType; copies: ModelCopy[] }>()
  function transition(type: 'model.available' | 'model.unavailable', model: string, copy: ModelCopy) {
    const group = transitions.get(model)
    if (group) group.copies.push(copy)
    else transitions.set(model, { type, copies: [copy] })
  }
  for (const [key, { node, cloud, name: model, enabled, digest }] of current) {
    const old = previous.get(key)
    const details = { node, cloud, model, digest }
    if (!old) {
      events.push({ type: 'model.added', ...details })
      if (!oldNames.has(model)) transition('model.available', model, { node, cloud, digest })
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
    if (!newNames.has(model)) transition('model.unavailable', model, { node, cloud, digest })
  }
  for (const [model, { type, copies }] of transitions) {
    copies.sort((a, b) => a.node.localeCompare(b.node))
    events.push({ type, model, ...copies[0], copies })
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

export function matchingEvent(hook: Subscription, event: ObservedEvent): ModelEvent | undefined {
  if (!hook.events.includes(event.type)) return
  if (hook.models.length && !hook.models.some(pattern => matchesPattern(event.model, pattern))) return
  const accepts = (copy: ModelCopy) =>
    (hook.source === 'all' || hook.source === (copy.cloud ? 'cloud' : 'local')) &&
    (!hook.nodes.length || hook.nodes.includes(copy.node))
  if (!event.copies) return accepts(event) ? event : undefined
  const copy = event.copies.find(accepts)
  if (copy) return { type: event.type, model: event.model, ...copy }
}

export function matches(hook: Subscription, event: ObservedEvent) {
  return matchingEvent(hook, event) !== undefined
}
