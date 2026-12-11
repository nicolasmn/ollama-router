import { describe, it, expect } from '@jest/globals'
import {
  TaskProfile,
  NEUTRAL_ANALYSIS,
  FOOTPRINT_DISK_FACTOR,
  fitsContext,
  annotateRanking,
  estimateFootprint,
  computeEvictionSignal,
  scoreCandidate,
  type ScoreBreakdown,
} from '../src/routing-score.js'
import {
  ModelInfo,
  ModelProfile,
  type LoadedState,
  DEFAULT_MAX_LOADED_MODELS,
  effectiveLoadedLimit,
  observeLoadedSnapshot,
  resolveNodeMemory,
  NodeInfo,
  type LoadedModel,
} from '../src/models.js'
import assert from 'node:assert/strict'
import { RequestRouter } from '../src/request-router.js'
import { LoadManager } from '../src/routing-state.js'
import { DiscoveryManager } from '../src/discovery-manager.js'
import { parseNodeMemoryGb, resolveNodeMemoryBytes } from '../src/config.js'

const POSITIVE_FACTORS = ['quality', 'latency', 'throughput', 'context', 'warm', 'thinking'] as const

describe('TaskProfile', () => {
  it('maps auto-fast to the fast profile', () => {
    expect(TaskProfile.from(NEUTRAL_ANALYSIS, 'auto-fast').kind).toBe('fast')
  })

  it('maps code content to complex and reasoning preference to reasoning', () => {
    expect(TaskProfile.from({ ...NEUTRAL_ANALYSIS, hasCodeSignals: true }, 'auto').kind).toBe('complex')
    expect(TaskProfile.from({ ...NEUTRAL_ANALYSIS, preferReasoning: true }, 'auto').kind).toBe('reasoning')
  })

  it('uses chat for neutral requests', () => {
    expect(TaskProfile.from(NEUTRAL_ANALYSIS, 'auto').kind).toBe('chat')
  })

  it('keeps positive weights at 100 for every profile', () => {
    const analyses = [
      TaskProfile.from(NEUTRAL_ANALYSIS, 'auto-fast'),
      TaskProfile.from(NEUTRAL_ANALYSIS, 'auto'),
      TaskProfile.from({ ...NEUTRAL_ANALYSIS, hasCodeSignals: true }, 'auto'),
      TaskProfile.from({ ...NEUTRAL_ANALYSIS, preferReasoning: true }, 'auto'),
    ]
    for (const p of analyses) {
      const w = p.weights as unknown as Record<string, number>
      const sum = POSITIVE_FACTORS.filter((f) => f !== 'thinking').reduce((s, f) => s + Math.abs(w[f] ?? 0), 0)
      expect(sum).toBe(100)
    }
  })

  it('zeroes the thinking weight for auto-think', () => {
    const p = TaskProfile.from(NEUTRAL_ANALYSIS, 'auto-think')
    expect((p.weights as unknown as Record<string, number>).thinking).toBe(0)
  })
})

describe('fitsContext', () => {
  it('rejects prompts larger than the context window', () => {
    expect(fitsContext(4096, { ...NEUTRAL_ANALYSIS, estimatedInputTokens: 8000 })).toBe(false)
    expect(fitsContext(8192, { ...NEUTRAL_ANALYSIS, estimatedInputTokens: 8000 })).toBe(true)
  })

  it('treats unknown context length as fitting', () => {
    expect(fitsContext(0, { ...NEUTRAL_ANALYSIS, estimatedInputTokens: 8000 })).toBe(true)
  })
})

describe('annotateRanking', () => {
  const breakdown = (total: number, latencyPts: number): ScoreBreakdown => ({
    profile: TaskProfile.from(NEUTRAL_ANALYSIS, 'auto').toSummary(),
    factors: [
      { id: 'latency', label: 'Latency', value: 0, weight: 30, points: latencyPts, source: 'measured', detail: '' },
      { id: 'quality', label: 'Quality', value: 0, weight: 35, points: total - latencyPts, source: 'estimated', detail: '' },
    ],
    total,
  })

  it('records rank, gap and the decisive factor', () => {
    const candidates = [
      { modelName: 'a', nodeHost: 'h1', score: 70, rationale: breakdown(70, 30) },
      { modelName: 'b', nodeHost: 'h1', score: 60, rationale: breakdown(60, 10) },
    ]
    annotateRanking(candidates)
    expect(candidates[0].rationale.ranking?.rank).toBe(1)
    expect(candidates[1].rationale.ranking?.rank).toBe(2)
    expect(Math.abs(candidates[1].rationale.ranking!.gap)).toBeCloseTo(10)
    expect(candidates[0].rationale.ranking?.decisive).toBe('latency')
  })
})

const GB = 1024 ** 3
const NOW = 1_700_000_000_000

function model(name: string, diskGb: number, extra: Partial<ModelInfo> = {}): ModelInfo {
  const info = new ModelInfo(name, 'test', diskGb * GB, new ModelProfile({ parameters: 8, contextLength: 32_000 }))
  return Object.assign(info, extra)
}

function nodeWith(...models: ModelInfo[]): Map<string, ModelInfo> {
  return new Map(models.map((m) => [m.name, m]))
}

function loadedState(...entries: Array<[string, number, number?]>): LoadedState {
  return {
    updatedAt: NOW,
    models: entries.map(([name, sizeGb, expiresInMs]) => ({
      name,
      size: sizeGb * GB,
      sizeVram: sizeGb * GB,
      expiresAt: expiresInMs === undefined ? 0 : NOW + expiresInMs,
    })),
  }
}

describe('estimateFootprint', () => {
  it('uses disk size × 1.3 before the model has been seen loaded', () => {
    const fp = estimateFootprint(model('big:20b', 10))
    expect(fp.measured).toBe(false)
    expect(fp.bytes).toBeCloseTo(10 * GB * FOOTPRINT_DISK_FACTOR)
  })

  it('uses the measured /api/ps size once known', () => {
    const fp = estimateFootprint(model('gemma:e2b', 5.4, { measuredFootprint: 7.4 * GB }))
    expect(fp).toEqual({ bytes: 7.4 * GB, measured: true })
  })
})

describe('computeEvictionSignal', () => {
  const incoming = model('gpt-oss:20b', 10) // ≈13 GB estimated
  const hot = model('nimble-v3:9b', 9, { lastRoutedAt: NOW - 30_000 })
  const cold = model('old:7b', 9, { lastRoutedAt: NOW - 30 * 60_000 })

  it('is 0 when the node is cloud', () => {
    expect(computeEvictionSignal(incoming, nodeWith(hot), loadedState(['nimble-v3:9b', 9]), 16 * GB, true, NOW).value).toBe(0)
  })

  it('is 0 when capacity is not configured', () => {
    expect(computeEvictionSignal(incoming, nodeWith(hot), loadedState(['nimble-v3:9b', 9]), null, false, NOW).value).toBe(0)
  })

  it('is 0 when the loaded state is unknown', () => {
    expect(computeEvictionSignal(incoming, nodeWith(hot), null, 16 * GB, false, NOW).value).toBe(0)
  })

  it('is 0 when the model is already loaded', () => {
    const state = loadedState(['gpt-oss:20b', 13], ['nimble-v3:9b', 9])
    expect(computeEvictionSignal(incoming, nodeWith(hot), state, 24 * GB, false, NOW).value).toBe(0)
  })

  it('is 0 when the footprint fits in the free memory', () => {
    const small = model('gemma4:e2b', 4) // ≈5.2 GB
    const signal = computeEvictionSignal(small, nodeWith(hot), loadedState(['nimble-v3:9b', 9.3]), 32 * GB, false, NOW)
    expect(signal.value).toBe(0)
    expect(signal.detail).toContain('fits')
  })

  it('is close to −1 when loading would evict a model that served traffic recently', () => {
    const signal = computeEvictionSignal(incoming, nodeWith(hot), loadedState(['nimble-v3:9b', 9.3]), 16 * GB, false, NOW)
    expect(signal.value).toBe(-1)
    expect(signal.detail).toContain('nimble-v3:9b')
  })

  it('is near 0 when the only victim has been idle past the inactivity window', () => {
    const signal = computeEvictionSignal(incoming, nodeWith(cold), loadedState(['old:7b', 9.3]), 16 * GB, false, NOW)
    expect(signal.value).toBeGreaterThan(-0.05)
    expect(signal.value).toBeLessThanOrEqual(0)
  })

  it('ramps between the recent and inactive windows', () => {
    const mid = model('mid:7b', 9, { lastRoutedAt: NOW - 6 * 60_000 })
    const signal = computeEvictionSignal(incoming, nodeWith(mid), loadedState(['mid:7b', 9.3]), 16 * GB, false, NOW)
    expect(signal.value).toBeLessThan(-0.3)
    expect(signal.value).toBeGreaterThan(-0.7)
  })

  it('stays protective when a hot and a cold model are loaded, even if only the cold one\'s room is needed', () => {
    const idleSmall = model('idle:1b', 2, { lastRoutedAt: NOW - 60 * 60_000 })
    const hotBig = model('hot:9b', 9, { lastRoutedAt: NOW - 10_000 })
    const state = loadedState(['hot:9b', 9], ['idle:1b', 2])
    // 12 GB capacity leaves 1 GB free; a ≈2.6 GB model would fit once idle:1b goes,
    // but Ollama may just as well unload hot:9b, so the hot model drives the penalty.
    const needsLittle = model('fits-after-idle:2b', 2)
    const signal = computeEvictionSignal(needsLittle, nodeWith(idleSmall, hotBig), state, 12 * GB, false, NOW)
    expect(signal.value).toBe(-1)
    expect(signal.detail).toContain('Ollama may unload any idle model')
    expect(signal.detail).toContain('hot:9b')
  })

  it('is ≈ 0 when every loaded model has been idle past the window', () => {
    const a = model('a:7b', 9, { lastRoutedAt: NOW - 20 * 60_000 })
    const b = model('b:7b', 2, { lastRoutedAt: NOW - 60 * 60_000 })
    const state = loadedState(['a:7b', 9], ['b:7b', 2])
    const signal = computeEvictionSignal(incoming, nodeWith(a, b), state, 14 * GB, false, NOW)
    expect(signal.value).toBeGreaterThan(-0.05)
    expect(signal.value).toBeLessThanOrEqual(0)
  })

  it('falls back to /api/ps expiry when the router has no history', () => {
    const a = model('a:7b', 9)
    const b = model('b:7b', 9)
    // a expires soon (idle), b has a full keep_alive left (just used) → b is the at-risk hot model.
    const state = loadedState(['a:7b', 9, 10_000], ['b:7b', 9, 5 * 60_000])
    const signal = computeEvictionSignal(incoming, nodeWith(a, b), state, 22 * GB, false, NOW)
    expect(signal.value).toBe(-1)
    expect(signal.detail).toContain('b:7b')
  })

  it('gives the maximum penalty to a model larger than the whole node', () => {
    const huge = model('huge:70b', 40)
    const signal = computeEvictionSignal(huge, nodeWith(), loadedState(), 32 * GB, false, NOW)
    expect(signal.value).toBe(-1)
    expect(signal.detail).toContain('more than')
  })

  it('uses the measured footprint instead of the disk estimate', () => {
    const measured = model('gemma4:e2b', 5.4, { measuredFootprint: 7.4 * GB })
    const state = loadedState(['nimble-v3:9b', 9.3])
    // 16.5 GB leaves 7.2 GB free: the disk estimate (7.0 GB) fits, the measured 7.4 GB does not.
    expect(computeEvictionSignal(measured, nodeWith(hot), state, 16.5 * GB, false, NOW).value).toBe(-1)
    const unmeasured = model('gemma4:e2b', 5.4)
    expect(computeEvictionSignal(unmeasured, nodeWith(hot), state, 16.5 * GB, false, NOW).value).toBe(0)
  })
})

describe('scoreCandidate — eviction factor', () => {
  const profile = TaskProfile.from(NEUTRAL_ANALYSIS, 'auto')
  const score = (modelInfo: ModelInfo, eviction: { value: number; detail: string }) =>
    scoreCandidate({
      modelInfo,
      profile,
      analysis: NEUTRAL_ANALYSIS,
      isCloud: false,
      utilization: 0,
      warm: { value: 0, detail: '' },
      eviction,
      cloudUsagePressure: 0,
    })

  const hot = model('nimble-v3:9b', 9.3, { lastRoutedAt: NOW - 20_000 })
  const state = loadedState(['nimble-v3:9b', 9.3])

  it('prefers the node with room for a big cold model when a hot model occupies the other node', () => {
    const big = model('gpt-oss:20b', 13.8)
    const crowded = score(big, computeEvictionSignal(big, nodeWith(hot), state, 20 * GB, false, NOW))
    const roomy = score(big, computeEvictionSignal(big, nodeWith(), loadedState(), 32 * GB, false, NOW))
    expect(roomy.total).toBeGreaterThan(crowded.total)
    expect(roomy.total - crowded.total).toBeCloseTo(profile.weights.eviction, 0)
  })

  it('leaves a small cold model that fits alongside unaffected', () => {
    const small = model('gemma4:e2b', 3)
    const withHot = score(small, computeEvictionSignal(small, nodeWith(hot), state, 32 * GB, false, NOW))
    const empty = score(small, computeEvictionSignal(small, nodeWith(), loadedState(), 32 * GB, false, NOW))
    expect(withHot.total).toBe(empty.total)
  })

  it('reports the eviction factor as a live signal with its detail', () => {
    const big = model('gpt-oss:20b', 13.8)
    const breakdown = score(big, computeEvictionSignal(big, nodeWith(hot), state, 20 * GB, false, NOW))
    const factor = breakdown.factors.find((f) => f.id === 'eviction')
    expect(factor?.source).toBe('live')
    expect(factor?.points).toBeLessThan(0)
    expect(factor?.detail).toContain('nimble-v3:9b')
  })

  it('contributes zero points when nothing is configured', () => {
    const big = model('gpt-oss:20b', 13.8)
    const breakdown = score(big, computeEvictionSignal(big, nodeWith(hot), null, null, false, NOW))
    expect(breakdown.factors.find((f) => f.id === 'eviction')?.points).toBe(0)
  })
})

function loaded(name: string, sizeGb: number, expiresInMs = 4 * 60_000, vramGb = sizeGb): LoadedModel {
  return { name, size: sizeGb * GB, sizeVram: vramGb * GB, expiresAt: NOW + expiresInMs }
}

function freshMemory() {
  return new NodeInfo('http://node:11434').memory
}

describe('observeLoadedSnapshot', () => {
  it('tracks the largest total and count seen loaded together', () => {
    const mem = freshMemory()
    observeLoadedSnapshot(mem, [loaded('a', 8), loaded('b', 4)], NOW)
    observeLoadedSnapshot(mem, [loaded('a', 8)], NOW + 15_000)
    expect(mem.fitBytes).toBe(12 * GB)
    expect(mem.maxSeenLoaded).toBe(2)
    expect(mem.noFitBytes).toBe(0)
  })

  it('learns noFitBytes when a load evicts a still-live model and the total exceeds anything seen', () => {
    const mem = freshMemory()
    observeLoadedSnapshot(mem, [loaded('a', 8), loaded('b', 4)], NOW)
    // c (10 GB) arrived, a vanished although it had 4 min left: 8 + 4 + 10 = 22 GB did not fit.
    observeLoadedSnapshot(mem, [loaded('b', 4), loaded('c', 10)], NOW + 15_000)
    expect(mem.noFitBytes).toBe(22 * GB)
    expect(mem.maxLoaded).toBe(0)
    expect(mem.fitBytes).toBe(14 * GB)
  })

  it('keeps the smallest noFitBytes across events', () => {
    const mem = freshMemory()
    observeLoadedSnapshot(mem, [loaded('a', 8)], NOW)
    observeLoadedSnapshot(mem, [loaded('c', 20)], NOW + 15_000) // 28 did not fit
    observeLoadedSnapshot(mem, [loaded('d', 12)], NOW + 30_000) // 20 + 12 = 32, larger → no change
    expect(mem.noFitBytes).toBe(28 * GB)
  })

  it('learns maxLoaded when an eviction happened although that much had fitted before', () => {
    const mem = freshMemory()
    observeLoadedSnapshot(mem, [loaded('big', 9, 10_000)], NOW) // expires on its own; 9 GB demonstrably fitted
    observeLoadedSnapshot(mem, [loaded('a', 2), loaded('b', 2), loaded('c', 2)], NOW + 15_000)
    // d arrived, a vanished early: 6 + 2 = 8 GB ≤ 9 GB seen → not memory, the 3-model limit.
    observeLoadedSnapshot(mem, [loaded('b', 2), loaded('c', 2), loaded('d', 2)], NOW + 30_000)
    expect(mem.maxLoaded).toBe(3)
    expect(mem.noFitBytes).toBe(0)
  })

  it('ignores a vanished model without a new one (ollama stop / keep_alive 0)', () => {
    const mem = freshMemory()
    observeLoadedSnapshot(mem, [loaded('a', 8), loaded('b', 4)], NOW)
    observeLoadedSnapshot(mem, [loaded('b', 4)], NOW + 15_000)
    expect(mem.noFitBytes).toBe(0)
    expect(mem.maxLoaded).toBe(0)
  })

  it('ignores a model that vanished because its keep-alive expired', () => {
    const mem = freshMemory()
    observeLoadedSnapshot(mem, [loaded('a', 8, 10_000)], NOW)
    observeLoadedSnapshot(mem, [loaded('c', 20)], NOW + 15_000)
    expect(mem.noFitBytes).toBe(0)
    expect(mem.maxLoaded).toBe(0)
  })

  it('does not compare across a failed probe', () => {
    const mem = freshMemory()
    observeLoadedSnapshot(mem, [loaded('a', 8)], NOW)
    mem.lastSnapshot = null // what a failed probe does
    observeLoadedSnapshot(mem, [loaded('c', 20)], NOW + 15_000)
    expect(mem.noFitBytes).toBe(0)
    expect(mem.fitBytes).toBe(20 * GB)
  })

  it('learns noFitBytes from partial GPU offload as Σ sizeVram of the snapshot', () => {
    const mem = freshMemory()
    observeLoadedSnapshot(mem, [loaded('a', 8), loaded('b', 10, 60_000, 6)], NOW)
    expect(mem.noFitBytes).toBe(14 * GB)
    // Σ size includes the CPU-resident part, so it is no evidence of what fits.
    expect(mem.fitBytes).toBe(0)
  })

  it('learns nothing from an eviction while the node is at its loaded-model limit', () => {
    const mem = freshMemory()
    observeLoadedSnapshot(mem, [loaded('a', 2), loaded('b', 2), loaded('c', 2)], NOW)
    // d pushed out a with 3 of 3 loaded: 8 GB exceeds anything seen, but the limit alone explains it.
    observeLoadedSnapshot(mem, [loaded('b', 2), loaded('c', 2), loaded('d', 2)], NOW + 15_000)
    expect(mem.noFitBytes).toBe(0)
    expect(mem.maxLoaded).toBe(0)
  })

  it('forgets noFitBytes once a total that large is seen loaded together', () => {
    const mem = freshMemory()
    observeLoadedSnapshot(mem, [loaded('a', 8), loaded('b', 4)], NOW)
    observeLoadedSnapshot(mem, [loaded('b', 4), loaded('c', 10)], NOW + 15_000) // 22 GB did not fit
    expect(mem.noFitBytes).toBe(22 * GB)
    observeLoadedSnapshot(mem, [loaded('b', 4), loaded('c', 10), loaded('e', 9)], NOW + 30_000) // 23 GB fits
    expect(mem.noFitBytes).toBe(0)
    expect(mem.fitBytes).toBe(23 * GB)
  })
})

describe('resolveNodeMemory', () => {
  it('prefers configured memory over learned', () => {
    const mem = freshMemory()
    mem.noFitBytes = 22 * GB
    expect(resolveNodeMemory(mem, 64 * GB)).toEqual({ bytes: 64 * GB, source: 'config' })
  })

  it('falls back to learned noFitBytes, then to unknown', () => {
    const mem = freshMemory()
    expect(resolveNodeMemory(mem, null)).toEqual({ bytes: null, source: null })
    mem.noFitBytes = 22 * GB
    expect(resolveNodeMemory(mem, null)).toEqual({ bytes: 22 * GB, source: 'learned' })
  })
})

describe('effectiveLoadedLimit', () => {
  it('defaults to Ollama\'s 3 and rises with the most models ever seen together', () => {
    const mem = freshMemory()
    expect(effectiveLoadedLimit(mem)).toBe(DEFAULT_MAX_LOADED_MODELS)
    observeLoadedSnapshot(mem, [loaded('a', 1), loaded('b', 1), loaded('c', 1), loaded('d', 1)], NOW)
    expect(effectiveLoadedLimit(mem)).toBe(4)
  })

  it('uses the learned limit when known', () => {
    const mem = freshMemory()
    mem.maxLoaded = 2
    expect(effectiveLoadedLimit(mem)).toBe(2)
  })
})

describe('computeEvictionSignal — loaded-model limit', () => {
  const model = (name: string, diskGb: number, lastRoutedAt = 0) => {
    const info = new ModelInfo(name, 'test', diskGb * GB, new ModelProfile())
    info.lastRoutedAt = lastRoutedAt
    return info
  }
  const hot = model('hot:7b', 4, NOW - 10_000)
  const nodeModels = new Map([[hot.name, hot]])
  const state = {
    updatedAt: NOW,
    models: [loaded('hot:7b', 4), loaded('b', 1), loaded('c', 1)],
  }

  it('penalizes a cold model that fits in memory when the node is at its limit', () => {
    const small = model('small:1b', 1)
    const signal = computeEvictionSignal(small, nodeModels, state, 64 * GB, false, NOW, 3)
    expect(signal.value).toBe(-1)
    expect(signal.detail).toContain('already holds 3 of max 3 models')
    expect(signal.detail).toContain('hot:7b')
  })

  it('penalizes at the limit even when no memory is known', () => {
    expect(computeEvictionSignal(model('small:1b', 1), nodeModels, state, null, false, NOW, 3).value).toBe(-1)
  })

  it('is 0 below the limit, or once the limit has been raised', () => {
    const small = model('small:1b', 1)
    expect(computeEvictionSignal(small, nodeModels, state, 64 * GB, false, NOW, 4).value).toBe(0)
    expect(computeEvictionSignal(small, nodeModels, state, null, false, NOW, 4).value).toBe(0)
  })

  it('does not penalize a model that is already loaded', () => {
    expect(computeEvictionSignal(hot, nodeModels, state, null, false, NOW, 3).value).toBe(0)
  })
})

// Memory-aware co-location: scoring must not route a cold model onto a node
// where loading it would evict a hot one, and must be a no-op when no node
// memory is configured.

const MAC = 'http://192.168.1.20:11434'
const BOX = 'http://192.168.1.30:11434'

function makeRouter(nodeMemory: string | undefined) {
  const dm = new DiscoveryManager({ ollamaNodes: [], nodeMemory: parseNodeMemoryGb(nodeMemory) })
  for (const host of [MAC, BOX]) {
    const node = new NodeInfo(host)
    node.reachable = true
    for (const [name, diskGb] of [['gpt-oss:20b', 13.8], ['gemma4:e2b', 3], ['nimble-v3:9b', 9.3]] as const) {
      node.models.set(name, new ModelInfo(name, 'test', diskGb * GB, new ModelProfile({ parameters: 8, contextLength: 32_000 })))
    }
    dm.inventory.set(host, node)
  }
  // nimble is hot on the Mac: loaded and served traffic seconds ago.
  const mac = dm.inventory.get(MAC)!
  mac.models.get('nimble-v3:9b')!.lastRoutedAt = Date.now() - 10_000
  mac.loaded = {
    updatedAt: Date.now(),
    models: [{ name: 'nimble-v3:9b', size: 9.3 * GB, sizeVram: 9.3 * GB, expiresAt: Date.now() + 290_000 }],
  }
  dm.inventory.get(BOX)!.loaded = { updatedAt: Date.now(), models: [] }
  return new RequestRouter(dm, new LoadManager({ maxConcurrentPerNode: 3 }))
}

const chat = (model: string) => ({ model, messages: [{ role: 'user', content: 'hi' }] })

describe('RequestRouter — memory-aware co-location', () => {
  it('routes a big cold model to the node with room instead of evicting the hot one', async () => {
    const router = makeRouter(`${MAC}=24,${BOX}=64`)
    const result = await router.selectForChat(chat('gpt-oss:20b'))
    assert.ok(result?.length)
    expect(result[0].nodeHost).toBe(BOX)
    const onMac = result.find((c) => c.nodeHost === MAC)
    expect(onMac?.rationale?.factors.find((f) => f.id === 'eviction')?.points).toBeLessThan(0)
    expect(onMac?.rationale?.factors.find((f) => f.id === 'eviction')?.detail).toContain('nimble-v3:9b')
  })

  it('does not penalize a small model that fits alongside the hot one', async () => {
    const router = makeRouter(`${MAC}=24,${BOX}=64`)
    const result = await router.selectForChat(chat('gemma4:e2b'))
    assert.ok(result?.length)
    for (const c of result) {
      expect(c.rationale?.factors.find((f) => f.id === 'eviction')?.points).toBe(0)
    }
  })

  it('applies no penalty anywhere when no node memory is configured', async () => {
    const router = makeRouter(undefined)
    const result = await router.selectForChat(chat('gpt-oss:20b'))
    assert.ok(result?.length)
    for (const c of result) {
      expect(c.rationale?.factors.find((f) => f.id === 'eviction')?.points).toBe(0)
    }
  })
})

describe('parseNodeMemoryGb', () => {
  it('returns no entries when unset or empty', () => {
    expect(parseNodeMemoryGb(undefined)).toEqual([])
    expect(parseNodeMemoryGb('')).toEqual([])
  })

  it('parses comma-separated host=GB pairs', () => {
    const entries = parseNodeMemoryGb('192.168.1.20=64, mac-studio.local=32')
    expect(entries).toEqual([
      { hostname: '192.168.1.20', port: '', bytes: 64 * GB },
      { hostname: 'mac-studio.local', port: '', bytes: 32 * GB },
    ])
  })

  it('accepts keys with scheme and port, and fractional GB', () => {
    const [entry] = parseNodeMemoryGb('http://Mac.Local:11434=7.5')
    expect(entry).toEqual({ hostname: 'mac.local', port: '11434', bytes: 7.5 * GB })
  })

  it('ignores malformed, non-numeric and non-positive entries', () => {
    expect(parseNodeMemoryGb('nohost,a=abc,b=0,c=-4,=16,d=')).toEqual([])
  })
})

describe('resolveNodeMemoryBytes', () => {
  const entries = parseNodeMemoryGb('192.168.1.20=64,mac-studio.local=32,10.0.0.5:11435=8,10.0.0.5=16')

  it('matches a node URL by bare IP', () => {
    expect(resolveNodeMemoryBytes(entries, 'http://192.168.1.20:11434')).toBe(64 * GB)
  })

  it('matches by hostname case-insensitively', () => {
    expect(resolveNodeMemoryBytes(entries, 'http://Mac-Studio.local:11434')).toBe(32 * GB)
  })

  it('prefers a port-specific entry over a host-only one', () => {
    expect(resolveNodeMemoryBytes(entries, 'http://10.0.0.5:11435')).toBe(8 * GB)
    expect(resolveNodeMemoryBytes(entries, 'http://10.0.0.5:11434')).toBe(16 * GB)
  })

  it('does not match a port-restricted entry on another port', () => {
    const only = parseNodeMemoryGb('10.0.0.5:11435=8')
    expect(resolveNodeMemoryBytes(only, 'http://10.0.0.5:11434')).toBeNull()
  })

  it('returns null for unknown hosts and unparseable URLs', () => {
    expect(resolveNodeMemoryBytes(entries, 'http://10.9.9.9:11434')).toBeNull()
    expect(resolveNodeMemoryBytes(entries, '')).toBeNull()
  })
})
