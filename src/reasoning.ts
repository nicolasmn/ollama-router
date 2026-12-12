import { createHash } from 'node:crypto'
import { request } from 'undici'
import type { DiscoveryManager } from './discovery-manager.js'
import type { LoadedModel, ModelProfile } from './models.js'
import type { LoadManager } from './routing-state.js'

const criteria = {
  minimal: 'Direct lookup, extraction, formatting or casual conversation',
  low: 'Routine instructions or straightforward coding',
  medium: 'Analysis, debugging or a multi-step task',
  high: 'Difficult reasoning, proofs or complex design tradeoffs',
}
export type Effort = keyof typeof criteria
type Body = Record<string, unknown>
export interface Decision {
  model: string
  elapsedMs: number
  effort?: Effort
  fallback?: string
  cached?: boolean
}

export function hasReasoningControl(body: Body): boolean {
  return 'think' in body || 'reasoning_effort' in body || 'thinking' in body ||
    Object.hasOwn(body.reasoning ?? {}, 'effort') || Object.hasOwn(body.output_config ?? {}, 'effort')
}

export function requestsThinking(value?: string | boolean): value is string | true {
  return !!value && value !== 'disabled' && value !== 'none' && value !== 'off'
}

/** Keep exact client values on the wire and group them only for predictions. */
export function effortBucket(value?: string | boolean): Effort | undefined {
  if (value === undefined) return
  if (!requestsThinking(value) || value === 'minimal') return 'minimal'
  return value === 'low' || value === 'medium' ? value : 'high'
}

const efforts = Object.keys(criteria) as Effort[]
const prefix = 'task: classification | query: '
const descriptions = efforts.map(effort => prefix + criteria[effort])

// Reject malformed or zero vectors before using any part of a batch as a reference.
function validVector(vector: unknown): vector is number[] {
  return Array.isArray(vector) &&
    vector.every(Number.isFinite) && vector.some(value => value !== 0)
}

function cosine(a: number[], b: number[]): number {
  let dot = 0, aa = 0, bb = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    aa += a[i] * a[i]
    bb += b[i] * b[i]
  }
  return dot / Math.sqrt(aa * bb)
}

async function embed(host: string, model: string, input: string[], signal: AbortSignal): Promise<number[][] | undefined> {
  const response = await request(host + '/api/embed', {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, input }),
  })
  if (response.statusCode !== 200) {
    await response.body.dump()
    throw new Error(`Embedding request failed (HTTP ${response.statusCode})`)
  }
  const { embeddings } = await response.body.json() as { embeddings?: unknown }
  if (!Array.isArray(embeddings) || embeddings.length !== input.length || !embeddings.every(validVector)) return
  return embeddings
}

function sourceKey(host: string, model: LoadedModel): string {
  return JSON.stringify([host, model.name, model.digest])
}

// Keep just the four public descriptions for the active embedder. Only hashes
// and effort labels survive a request, never user text or its embedding.
export class EffortClassifier {
  private references?: { source: string; vectors: number[][] }
  private cache = new Map<string, { effort: Effort; expires: number }>()

  // The cold path never receives a user prompt. Confirm residency and the
  // revision before associating the four vectors with a model.
  async warm(host: string, model: string, discovery: DiscoveryManager, signal: AbortSignal): Promise<void> {
    const vectors = await embed(host, model, descriptions, signal)
    if (!vectors || vectors.some(v => v.length !== vectors[0].length)) throw new Error('Invalid reference embeddings')
    await discovery.refreshLoadedModels(host, signal)
    signal.throwIfAborted()
    const loaded = discovery.getNodes().get(host)?.loaded?.models.find(m => m.name === model && !m.pending)
    if (!loaded) throw new Error('Embedding model was not resident after loading')
    this.references = { source: sourceKey(host, loaded), vectors }
  }

  async classify(host: string, loaded: LoadedModel, text: string,
    load: LoadManager, timeout: number, signal?: AbortSignal): Promise<Decision> {
    const model = loaded.name
    const source = sourceKey(host, loaded)
    const key = createHash('sha256').update(source).update(text).digest('hex')
    const hit = this.cache.get(key)
    if (hit && hit.expires > Date.now()) {
      return { model, elapsedMs: 0, cached: true, effort: hit.effort }
    }

    const deadline = AbortSignal.timeout(timeout)
    const start = Date.now()
    const result = (fields: Partial<Decision>): Decision => ({ model, elapsedMs: Date.now() - start, ...fields })
    const known = this.references?.source === source ? this.references.vectors : undefined
    const query = prefix + text
    const input = known ? [query] : [...descriptions, query]
    load.incrementLoad(host)
    try {
      const embeddings = await embed(host, model, input, signal ? AbortSignal.any([signal, deadline]) : deadline)
      if (!embeddings) return result({ fallback: 'invalid embedding' })
      const vector = embeddings.at(-1)!
      const references = known ?? embeddings.slice(0, -1)
      if (references.some(ref => ref.length !== vector.length)) {
        if (known === this.references?.vectors) this.references = undefined
        return result({ fallback: 'invalid embedding' })
      }

      const scores = references.map(ref => cosine(ref, vector))
      const best = Math.max(...scores)
      if (!Number.isFinite(best)) return result({ fallback: 'invalid embedding' })
      if (!known) this.references = { source, vectors: references }
      const index = scores.indexOf(best)
      if (index !== scores.lastIndexOf(best)) return result({ fallback: 'ambiguous' })
      const effort = efforts[index]
      if (this.cache.size >= 128) this.cache.delete(this.cache.keys().next().value!)
      this.cache.set(key, { effort, expires: Date.now() + 60_000 })
      return result({ effort })
    } catch {
      return result({ fallback: deadline.aborted ? 'timeout' : 'unavailable' })
    } finally {
      load.decrementLoad(host)
    }
  }
}

const levels = ['none', 'off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']

export function thinkingValue(profile: ModelProfile, effort?: Effort): boolean | string | undefined {
  if (!effort) return
  const values = profile.thinking?.values
  if (!Array.isArray(values) || !values.length) {
    // Older thinking models accept the boolean switch. Ollama maps false
    // to the lowest effort for models that cannot disable thinking.
    return profile.supportsThinking ? effort !== 'minimal' : undefined
  }
  if (effort === 'minimal' && values.includes(false)) return false
  if (values.includes(effort) && effort !== 'minimal') return effort
  const names = values.filter((v): v is string => typeof v === 'string')
  if (!names.length) return values.includes(true)
  const ranked = levels.filter(name => names.includes(name))
  const ordered = ranked.length ? ranked : names
  if (effort === 'high') return ordered.at(-1)
  if (effort === 'medium') return ordered[Math.floor(ordered.length / 2)]
  return ordered[0]
}

/** Apply a candidate's own settings. Never mutate the client's body across attempts. */
export function applyControls(body: Body, endpoint: string, think?: string | boolean, numCtx?: number): Body {
  if (endpoint === '/api/chat' || endpoint === '/api/generate') {
    if (numCtx) body = { ...body, options: { ...body.options as Body, num_ctx: numCtx } }
    return think === undefined ? body : { ...body, think }
  }
  if (think === undefined) return body
  const effort = typeof think === 'string' ? think : think ? 'high' : 'none'
  if (endpoint === '/v1/chat/completions' || endpoint === '/v1/responses') {
    const next = { ...body }
    delete next.think
    delete next.reasoning_effort
    if (endpoint === '/v1/responses' || body.reasoning != null) {
      next.reasoning = { ...body.reasoning as Body, effort }
    } else next.reasoning_effort = effort
    return next
  }
  if (endpoint === '/v1/messages') {
    const next = { ...body }
    delete next.thinking
    const output = { ...body.output_config as Body }
    if (typeof think === 'string') output.effort = think
    else {
      delete output.effort
      next.thinking = { type: think ? 'enabled' : 'disabled' }
    }
    if (Object.keys(output).length) next.output_config = output
    else delete next.output_config
    return next
  }
  return body
}
