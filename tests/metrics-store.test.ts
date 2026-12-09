import { describe, it, expect, afterEach } from '@jest/globals'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { loadMetrics, saveMetrics } from '../src/metrics-store.js'
import { ModelInfo, ModelProfile, NodeInfo } from '../src/models.js'
import type { PersistedModelMetrics } from '../src/metrics-store.js'

const TMP = join(tmpdir(), `metrics-store-test-${process.pid}`)

function makeTmpPath(name = 'metrics.json'): string {
  return join(TMP, name)
}

function makeNodes(
  entries: Record<string, Record<string, Partial<PersistedModelMetrics>>>,
): Map<string, NodeInfo> {
  const nodes = new Map<string, NodeInfo>()
  for (const [host, models] of Object.entries(entries)) {
    const node = new NodeInfo(host)
    for (const [name, metrics] of Object.entries(models)) {
      const model = new ModelInfo(name, 'test', 0, new ModelProfile())
      node.models.set(name, Object.assign(model, metrics))
    }
    nodes.set(host, node)
  }
  return nodes
}

afterEach(() => {
  try { rmSync(TMP, { recursive: true, force: true }) } catch { /* ignore */ }
})

describe('metrics-store', () => {
  describe('loadMetrics', () => {
    it('returns empty metrics Map when file does not exist', () => {
      const result = loadMetrics(makeTmpPath('nonexistent.json'))
      expect(result.metrics).toBeInstanceOf(Map)
      expect(result.metrics.size).toBe(0)
      expect(result.knownNodes).toEqual([])
    })

    it('returns empty metrics Map for corrupt JSON', () => {
      mkdirSync(TMP, { recursive: true })
      const path = makeTmpPath('corrupt.json')
      writeFileSync(path, '{not valid json}', 'utf8')
      const result = loadMetrics(path)
      expect(result.metrics).toBeInstanceOf(Map)
      expect(result.metrics.size).toBe(0)
    })

    it('returns empty metrics Map for valid JSON with wrong shape', () => {
      mkdirSync(TMP, { recursive: true })
      const path = makeTmpPath('wrong.json')
      writeFileSync(path, JSON.stringify([1, 2, 3]), 'utf8')
      const result = loadMetrics(path)
      expect(result.metrics).toBeInstanceOf(Map)
      expect(result.metrics.size).toBe(0)
    })
  })

  describe('saveMetrics + loadMetrics round-trip', () => {
    it('persists and restores model metrics', () => {
      const path = makeTmpPath()
      const nodes = makeNodes({
        'http://node-a:11434': {
          'gemma4:e4b': { recentLatency: 250, recentTps: 18.5, recentTtft: 210, recentLoadMs: 8_000, failures: 0 },
          'gemma4:26b': { recentLatency: 800, recentTps: 6.2, recentTtft: 1_500, recentLoadMs: 12_000, systemoneMaxCriteria: 64, failures: 1 },
        },
        'http://node-b:11434': {
          'nomic-embed-text:latest': { recentLatency: 50, recentTps: 0, recentTtft: 0, recentLoadMs: 0, failures: 0 },
        },
      })

      saveMetrics(path, nodes)
      const { metrics, knownNodes } = loadMetrics(path)

      expect(metrics.size).toBe(2)
      const nodeA = metrics.get('http://node-a:11434')!
      expect(nodeA).toBeInstanceOf(Map)
      expect(nodeA.get('gemma4:e4b')).toEqual({
        recentLatency: 250,
        recentTps: 18.5,
        recentTtft: 210,
        recentLoadMs: 8_000,
        systemoneMaxCriteria: 0,
        failures: 0,
        totalRequests: 0,
        lastRoutedAt: 0,
        lastRoutingEndpoint: null,
        measuredFootprint: 0,
      })
      expect(nodeA.get('gemma4:26b')).toMatchObject({ recentLatency: 800, failures: 1, systemoneMaxCriteria: 64 })
      expect(knownNodes).toContain('http://node-a:11434')
      expect(knownNodes).toContain('http://node-b:11434')
    })

    it('persists measured footprints and learned node memory, even for models without other stats', () => {
      const path = makeTmpPath()
      const host = 'http://node-a:11434'
      const nodes = makeNodes({ [host]: { 'gemma4:e4b': { measuredFootprint: 7_400_000_000 } } })
      nodes.get(host)!.memory = { fitBytes: 10, noFitBytes: 22, maxLoaded: 2, maxSeenLoaded: 3, lastSnapshot: [] }
      saveMetrics(path, nodes)
      const { metrics, nodeMemory } = loadMetrics(path)
      expect(metrics.get('http://node-a:11434')!.get('gemma4:e4b')!.measuredFootprint).toBe(7_400_000_000)
      expect(nodeMemory.get('http://node-a:11434')).toEqual({ fitBytes: 10, noFitBytes: 22, maxLoaded: 2, maxSeenLoaded: 3 })
    })

    it('skips models with all-zero metrics', () => {
      const path = makeTmpPath()
      const nodes = makeNodes({
        'http://node-a:11434': {
          'cold-model': { recentLatency: 0, recentTps: 0, failures: 0 },
          'warm-model': { recentLatency: 300, recentTps: 10, failures: 0 },
        },
      })
      saveMetrics(path, nodes)
      const { metrics } = loadMetrics(path)
      const nodeA = metrics.get('http://node-a:11434')!
      expect(nodeA.has('cold-model')).toBe(false)
      expect(nodeA.has('warm-model')).toBe(true)
    })

    it('persists a nonzero request count even without timing samples', () => {
      const path = makeTmpPath()
      saveMetrics(path, makeNodes({ 'http://node-a': { 'counted': { totalRequests: 3 } } }))
      expect(loadMetrics(path).metrics.get('http://node-a')?.get('counted')?.totalRequests).toBe(3)
    })

    it('skips nodes with all-zero-metric models', () => {
      const path = makeTmpPath()
      const nodes = makeNodes({
        'http://node-cold:11434': {
          'model-a': { recentLatency: 0, recentTps: 0, failures: 0 },
        },
      })
      saveMetrics(path, nodes)
      const { metrics } = loadMetrics(path)
      expect(metrics.size).toBe(0)
    })

    it('creates directory if it does not exist', () => {
      const path = join(TMP, 'subdir', 'deep', 'metrics.json')
      const nodes = makeNodes({
        'http://node-a:11434': {
          'gemma4:e4b': { recentLatency: 100, recentTps: 5, failures: 0 },
        },
      })
      expect(() => saveMetrics(path, nodes)).not.toThrow()
      const { metrics } = loadMetrics(path)
      expect(metrics.size).toBe(1)
    })

    it('overwrites existing file correctly', () => {
      const path = makeTmpPath()
      const nodes1 = makeNodes({
        'http://node-a:11434': {
          'gemma4:e4b': { recentLatency: 100, recentTps: 5, failures: 0 },
        },
      })
      saveMetrics(path, nodes1)

      const nodes2 = makeNodes({
        'http://node-b:11434': {
          'gemma4:26b': { recentLatency: 700, recentTps: 7, failures: 2 },
        },
      })
      saveMetrics(path, nodes2)

      const { metrics } = loadMetrics(path)
      expect(metrics.has('http://node-a:11434')).toBe(false)
      expect(metrics.has('http://node-b:11434')).toBe(true)
    })

    it('persists knownNodes including zero-metric hosts', () => {
      const path = makeTmpPath()
      const nodes = makeNodes({
        'http://node-a:11434': {
          'gemma4:e4b': { recentLatency: 100, recentTps: 5, failures: 0 },
        },
        'http://node-cold:11434': {
          'cold-model': { recentLatency: 0, recentTps: 0, failures: 0 },
        },
      })
      saveMetrics(path, nodes)
      const { knownNodes } = loadMetrics(path)
      expect(knownNodes).toContain('http://node-a:11434')
      expect(knownNodes).toContain('http://node-cold:11434')
    })
  })
})
