import { describe, it, expect, afterEach, jest } from '@jest/globals'
import { DiscoveryManager } from '../src/discovery-manager.js'
import { NodeInfo, ModelInfo, ModelProfile } from '../src/models.js'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { loadMetrics, saveMetrics, type PersistedModelMetrics } from '../src/metrics-store.js'

describe('DiscoveryManager.buildModelProfile', () => {
  const dm = new DiscoveryManager({ ollamaNodes: [] })

  it('parses capabilities from /api/show response', () => {
    const profile = dm.buildModelProfile({
      capabilities: ['tools', 'vision'],
      model_info: { 'general.parameter_count': 26e9 },
    })
    expect(profile.supportsTools).toBe(true)
    expect(profile.supportsVision).toBe(true)
    expect(profile.parameters).toBeCloseTo(26, 0)
  })

  it('handles empty capabilities', () => {
    const profile = dm.buildModelProfile({ capabilities: [], model_info: {} })
    expect(profile.supportsTools).toBe(false)
    expect(profile.supportsVision).toBe(false)
    expect(profile.isEmbedding).toBe(false)
  })

  it('uses reported capabilities even when the model name suggests otherwise', () => {
    const profile = dm.buildModelProfile({
      model_info: { 'general.name': 'vision-thinking-tools', 'general.architecture': 'vision' },
      capabilities: ['decision'],
    })
    expect(profile).toMatchObject({
      supportsVision: false, supportsThinking: false, supportsTools: false, supportsDecision: true,
    })
  })

  it('detects embedding models', () => {
    const profile = dm.buildModelProfile({ capabilities: ['embedding'] })
    expect(profile.isEmbedding).toBe(true)
    const remote = dm.buildModelProfile({ capabilities: ['embedding'], remote_model: 'embeddinggemma-2:270m' })
    expect(remote.isRemote).toBe(true)
  })

  it('detects thinking models', () => {
    const profile = dm.buildModelProfile({ capabilities: ['thinking'] })
    expect(profile.supportsThinking).toBe(true)
  })

  it('extracts context length from model_info', () => {
    const profile = dm.buildModelProfile({
      capabilities: [],
      model_info: { 'llama.context_length': 131072 },
    })
    expect(profile.contextLength).toBe(131072)
  })

  it('defaults contextLength to 4096 when missing', () => {
    const profile = dm.buildModelProfile(null)
    expect(profile.contextLength).toBe(4096)
    expect(profile.parameters).toBe(0)
  })

  it('retains named thinking levels verbatim', () => {
    const thinking = { values: ['low', 'medium', 'high'], default: 'medium' }
    const profile = dm.buildModelProfile({ capabilities: ['thinking'], thinking })
    expect(profile.thinking).toBe(thinking)
  })

  it('retains boolean thinking values verbatim', () => {
    const thinking = { values: [true, false], default: false }
    const profile = dm.buildModelProfile({ thinking })
    expect(profile.thinking).toBe(thinking)
  })

  it('leaves thinking undefined when upstream omits it', () => {
    const profile = dm.buildModelProfile({ capabilities: ['thinking'] })
    expect(profile.thinking).toBeUndefined()
  })
})

describe('live discovery settings', () => {
  it('reschedules probes and starts and stops automatic scans', async () => {
    jest.useFakeTimers()
    const discovery = new DiscoveryManager()
    const probe = jest.spyOn(discovery, 'performProbe').mockResolvedValue(undefined)
    const scan = jest.spyOn(discovery, 'discoverNetworkNodes').mockResolvedValue(undefined)
    const settings = { autoDiscover: true, discoveryInterval: 1000, networkScanInterval: 2000, networkScanIntervalActive: 5000 }
    try {
      discovery.startPeriodicProbe()
      discovery.configureDiscovery(settings)
      await jest.advanceTimersByTimeAsync(2000)
      expect(probe).toHaveBeenCalledTimes(2)
      expect(scan).toHaveBeenCalledTimes(1)
      discovery.configureDiscovery({ ...settings, autoDiscover: false })
      await jest.advanceTimersByTimeAsync(2000)
      expect(probe).toHaveBeenCalledTimes(4)
      expect(scan).toHaveBeenCalledTimes(1)
    } finally {
      discovery.stopPeriodicProbe()
      jest.useRealTimers()
    }
  })
})

describe('DiscoveryManager - Network Connectivity', () => {
  it('detects localhost-only configuration', () => {
    const dm = new DiscoveryManager({
      ollamaNodes: ['localhost:11434'],
      networkScanInterval: 60000,
      networkScanIntervalActive: 1800000,
    })
    const localhostNode = new NodeInfo('http://localhost:11434')
    dm.inventory.set('http://localhost:11434', localhostNode)
    expect(dm.isConnectedToNetworkNodes()).toBe(false)
  })

  it('detects network node presence', () => {
    const dm = new DiscoveryManager({
      ollamaNodes: ['192.168.1.10:11434'],
      networkScanInterval: 60000,
      networkScanIntervalActive: 1800000,
    })
    const networkNode = new NodeInfo('http://192.168.1.10:11434')
    dm.inventory.set('http://192.168.1.10:11434', networkNode)
    expect(dm.isConnectedToNetworkNodes()).toBe(true)
  })

  it('determines correct scan interval for localhost-only', () => {
    const dm = new DiscoveryManager({
      ollamaNodes: ['localhost:11434'],
      networkScanInterval: 60000,
      networkScanIntervalActive: 1800000,
    })
    const localhostNode = new NodeInfo('http://localhost:11434')
    dm.inventory.set('http://localhost:11434', localhostNode)
    expect(dm._determineNextScanInterval()).toBe(60000)
  })

  it('determines correct scan interval for network nodes', () => {
    const dm = new DiscoveryManager({
      ollamaNodes: ['192.168.1.10:11434'],
      networkScanInterval: 60000,
      networkScanIntervalActive: 1800000,
    })
    const networkNode = new NodeInfo('http://192.168.1.10:11434')
    dm.inventory.set('http://192.168.1.10:11434', networkNode)
    expect(dm._determineNextScanInterval()).toBe(1800000)
  })

  it('tracks scan status correctly', () => {
    const dm = new DiscoveryManager({ ollamaNodes: [] })
    const status = dm.getScanStatus()
    expect(status.inProgress).toBe(false)
    expect(status.lastScanMs).toBe(0)
    expect(status.lastScanAgo).toBe(-1)
  })

  it('recognizes various localhost formats', () => {
    const dm = new DiscoveryManager({ ollamaNodes: [] })
    expect(dm._isLocalhost('http://localhost:11434')).toBe(true)
    expect(dm._isLocalhost('http://127.0.0.1:11434')).toBe(true)
    expect(dm._isLocalhost('http://[::1]:11434')).toBe(true)
    expect(dm._isLocalhost('http://192.168.1.1:11434')).toBe(false)
    expect(dm._isLocalhost('http://example.com:11434')).toBe(false)
  })
})

describe('DiscoveryManager._isLocalhost — self-address detection', () => {
  /**
   * Build a DiscoveryManager whose selfAddresses field is seeded with
   * a controlled set of IPs, bypassing the real networkInterfaces() call.
   * We reach into the private field directly (TypeScript cast) because
   * the logic is pure and testable without a full OS mock.
   *
   * IPs are stored without brackets — matching networkInterfaces() output.
   * URL.hostname returns '[fd00::1]' for IPv6 literals (RFC 3986 bracket
   * notation); _isLocalhost strips the brackets before the Set lookup.
   */
  function makeWithSelfAddresses(ips: string[]): DiscoveryManager {
    const dm = new DiscoveryManager({ ollamaNodes: [] })
    ;(dm as unknown as { selfAddresses: Set<string> }).selfAddresses = new Set(ips)
    return dm
  }

  it('returns true for own LAN IPv4 (the bug scenario)', () => {
    const dm = makeWithSelfAddresses(['192.168.178.23'])
    expect(dm._isLocalhost('http://192.168.178.23:11434')).toBe(true)
  })

  it('returns true for own LAN IPv4 without port', () => {
    const dm = makeWithSelfAddresses(['10.0.0.5'])
    expect(dm._isLocalhost('http://10.0.0.5')).toBe(true)
  })

  it('returns true for own IPv6 LAN address (brackets stripped from URL.hostname)', () => {
    // networkInterfaces() stores 'fd00::1'; URL.hostname returns '[fd00::1]'
    // _isLocalhost strips the brackets before the Set lookup
    const dm = makeWithSelfAddresses(['fd00::1'])
    expect(dm._isLocalhost('http://[fd00::1]:11434')).toBe(true)
  })

  it('returns false for a different machine on the same subnet', () => {
    const dm = makeWithSelfAddresses(['192.168.178.23'])
    expect(dm._isLocalhost('http://192.168.178.42:11434')).toBe(false)
  })

  it('returns false when selfAddresses is empty', () => {
    const dm = makeWithSelfAddresses([])
    expect(dm._isLocalhost('http://192.168.1.1:11434')).toBe(false)
  })

  it('handles malformed URL without throwing', () => {
    const dm = makeWithSelfAddresses(['192.168.1.1'])
    expect(() => dm._isLocalhost('not-a-url')).not.toThrow()
    expect(dm._isLocalhost('not-a-url')).toBe(false)
  })

  it('isConnectedToNetworkNodes returns false when only own LAN IP is in inventory', () => {
    const dm = makeWithSelfAddresses(['192.168.178.23'])
    dm.inventory.set('http://192.168.178.23:11434', new NodeInfo('http://192.168.178.23:11434'))
    expect(dm.isConnectedToNetworkNodes()).toBe(false)
  })

  it('isConnectedToNetworkNodes returns true when another machine is in inventory', () => {
    const dm = makeWithSelfAddresses(['192.168.178.23'])
    dm.inventory.set('http://192.168.178.23:11434', new NodeInfo('http://192.168.178.23:11434'))
    dm.inventory.set('http://192.168.178.42:11434', new NodeInfo('http://192.168.178.42:11434'))
    expect(dm.isConnectedToNetworkNodes()).toBe(true)
  })
})

describe('DiscoveryManager.removeNode', () => {
  function makeManager(...hosts: string[]) {
    const dm = new DiscoveryManager({ ollamaNodes: [] })
    for (const host of hosts) dm.inventory.set(host, new NodeInfo(host))
    return dm
  }

  it('returns false for unknown host', () => {
    const dm = makeManager('http://node-a:11434')
    expect(dm.removeNode('http://unknown:11434')).toBe(false)
    expect(dm.inventory.size).toBe(1)
  })

  it('removes the node and returns true', () => {
    const dm = makeManager('http://node-a:11434', 'http://node-b:11434')
    expect(dm.removeNode('http://node-a:11434')).toBe(true)
    expect(dm.inventory.has('http://node-a:11434')).toBe(false)
    expect(dm.inventory.size).toBe(1)
  })

  it('leaves other nodes intact', () => {
    const dm = makeManager('http://node-a:11434', 'http://node-b:11434')
    dm.removeNode('http://node-a:11434')
    expect(dm.inventory.has('http://node-b:11434')).toBe(true)
  })

  it('is idempotent — second call returns false', () => {
    const dm = makeManager('http://node-a:11434')
    expect(dm.removeNode('http://node-a:11434')).toBe(true)
    expect(dm.removeNode('http://node-a:11434')).toBe(false)
  })
})

describe('DiscoveryManager.persistMetrics', () => {
  it('is a no-op when no metricsFile is configured', () => {
    const dm = new DiscoveryManager({ ollamaNodes: [] })
    expect(() => dm.persistMetrics()).not.toThrow()
  })

  it('calls MetricsStore.persist with current inventory', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')
    const tmp = mkdtempSync(join(tmpdir(), 'dm-persist-test-'))
    const metricsFile = join(tmp, 'metrics.json')
    try {
      const dm = new DiscoveryManager({
        ollamaNodes: ['http://node-a:11434'],
        metricsFile,
      })
      expect(() => dm.persistMetrics()).not.toThrow()
      const { readFileSync } = await import('node:fs')
      const saved = JSON.parse(readFileSync(metricsFile, 'utf8'))
      expect(saved.knownNodes).toContain('http://node-a:11434')
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
})

function makePopulatedDm(...modelNames: string[]): DiscoveryManager {
  const dm = new DiscoveryManager({ ollamaNodes: [] })
  const node = new NodeInfo('http://node-a:11434')
  node.reachable = true
  for (const name of modelNames) {
    node.models.set(name, new ModelInfo(name, 'test', 1e9, new ModelProfile()))
  }
  dm.inventory.set('http://node-a:11434', node)
  return dm
}

describe('DiscoveryManager – markNodeUnreachable', () => {
  it('sets reachable=false and increments failures', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    dm.markNodeUnreachable('http://node-a:11434')
    const node = dm.inventory.get('http://node-a:11434')!
    expect(node.reachable).toBe(false)
    expect(node.failures).toBe(1)
    expect(node.lastFailure).toBeGreaterThan(0)
  })

  it('is a no-op when node already unreachable (single-fire design)', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    dm.markNodeUnreachable('http://node-a:11434')
    dm.markNodeUnreachable('http://node-a:11434')
    expect(dm.inventory.get('http://node-a:11434')!.failures).toBe(1)
  })

  it('is a no-op for unknown host', () => {
    const dm = makePopulatedDm()
    expect(() => dm.markNodeUnreachable('http://ghost:11434')).not.toThrow()
  })
})

describe('DiscoveryManager – updateModelMetrics', () => {
  it('records decode speed without persisting redundant response latency', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    dm.updateModelMetrics('http://node-a:11434', 'gemma4:e4b', 800, 12)
    const m = dm.inventory.get('http://node-a:11434')!.models.get('gemma4:e4b')!
    expect(m).not.toHaveProperty('recentLatency')
    expect(m.recentTps).toBe(15)
    expect(m.totalRequests).toBe(1)
  })

  it('blends subsequent samples via EMA (value moves, not equal)', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    dm.updateModelMetrics('http://node-a:11434', 'gemma4:e4b', 800, 12)
    dm.updateModelMetrics('http://node-a:11434', 'gemma4:e4b', 200, 40)
    const m = dm.inventory.get('http://node-a:11434')!.models.get('gemma4:e4b')!
    expect(m.recentTps).toBeGreaterThan(15)
    expect(m.recentTps).toBeLessThan(200)
    expect(m.totalRequests).toBe(2)
  })

  it('stores last routing endpoint', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    dm.updateModelMetrics('http://node-a:11434', 'gemma4:e4b', 500, 10, '/v1/chat/completions')
    const m = dm.inventory.get('http://node-a:11434')!.models.get('gemma4:e4b')!
    expect(m.lastRoutingEndpoint).toBe('/v1/chat/completions')
  })

  it('is a no-op for unknown host', () => {
    const dm = makePopulatedDm()
    expect(() => dm.updateModelMetrics('http://ghost:11434', 'x', 100, 5)).not.toThrow()
    expect(() => dm.updateModelMetrics('http://ghost:11434', 'x', 100, 5, '/api/chat', { ttftMs: 50, loadMs: 500, decodeMs: 100 })).not.toThrow()
  })

  it('measures TPS against the provided decode window, not wall clock', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    // 90 tokens, 40 s wall clock, but the upstream reports a 3 s eval window
    dm.updateModelMetrics('http://node-a:11434', 'gemma4:e4b', 40_000, 90, undefined, { decodeMs: 3_000 })
    const m = dm.inventory.get('http://node-a:11434')!.models.get('gemma4:e4b')!
    expect(m.recentTps).toBeCloseTo(30, 5)
  })

  it('subtracts model load from wall clock when no decode stats are available', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    dm.updateModelMetrics('http://node-a:11434', 'gemma4:e4b', 10_000, 200, undefined, { loadMs: 9_000 })
    const m = dm.inventory.get('http://node-a:11434')!.models.get('gemma4:e4b')!
    expect(m.recentTps).toBeCloseTo(200, 5) // 200 tokens over the 1 s decode window
  })

  it('records TTFT and load EMA from per-request telemetry', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    dm.updateModelMetrics('http://node-a:11434', 'gemma4:e4b', 8_800, 12, undefined, { ttftMs: 400, loadMs: 8_000 })
    const m = dm.inventory.get('http://node-a:11434')!.models.get('gemma4:e4b')!
    expect(m.recentTtft).toBe(400)
    expect(m.recentLoadMs).toBe(8_000)
    // Second request: warm load, faster TTFT → EMA blends toward the new values
    dm.updateModelMetrics('http://node-a:11434', 'gemma4:e4b', 2_800, 12, undefined, { ttftMs: 200, loadMs: 3_000 })
    expect(m.recentTtft).toBeGreaterThan(200)
    expect(m.recentTtft).toBeLessThan(400)
    expect(m.recentLoadMs).toBeGreaterThan(3_000)
    expect(m.recentLoadMs).toBeLessThan(8_000)
  })

  it('streaming without token counts leaves recentTps untouched', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    dm.updateModelMetrics('http://node-a:11434', 'gemma4:e4b', 500, 20)
    dm.updateModelMetrics('http://node-a:11434', 'gemma4:e4b', 1_500, 0, undefined, { ttftMs: 120 })
    const m = dm.inventory.get('http://node-a:11434')!.models.get('gemma4:e4b')!
    expect(m.recentTps).toBeGreaterThan(0)
    expect(m.recentTtft).toBe(120)
  })
})

describe('DiscoveryManager – recordModelFailure', () => {
  it('increments model failure count', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    dm.recordModelFailure('http://node-a:11434', 'gemma4:e4b', new Error('oops') as NodeJS.ErrnoException)
    const m = dm.inventory.get('http://node-a:11434')!.models.get('gemma4:e4b')!
    expect(m.failures).toBe(1)
  })

  it('marks node unreachable on ECONNREFUSED', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    const err = Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }) as NodeJS.ErrnoException
    dm.recordModelFailure('http://node-a:11434', 'gemma4:e4b', err)
    expect(dm.inventory.get('http://node-a:11434')!.reachable).toBe(false)
  })

  it('marks node unreachable on ECONNRESET', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    const err = Object.assign(new Error('reset'), { code: 'ECONNRESET' }) as NodeJS.ErrnoException
    dm.recordModelFailure('http://node-a:11434', 'gemma4:e4b', err)
    expect(dm.inventory.get('http://node-a:11434')!.reachable).toBe(false)
  })

  it('does NOT mark node unreachable for HTTP 503 (model busy, node fine)', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    const err = Object.assign(new Error('HTTP 503'), { statusCode: 503 }) as NodeJS.ErrnoException
    dm.recordModelFailure('http://node-a:11434', 'gemma4:e4b', err)
    expect(dm.inventory.get('http://node-a:11434')!.reachable).toBe(true)
  })
})

describe('DiscoveryManager – mergeInventory', () => {
  it('preserves activeRequests and telemetry across re-probe', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    const node = dm.inventory.get('http://node-a:11434')!
    node.activeRequests = 3
    dm.updateModelMetrics('http://node-a:11434', 'gemma4:e4b', 600, 15)

    const freshNode = new NodeInfo('http://node-a:11434')
    freshNode.reachable = true
    freshNode.models.set('gemma4:e4b', new ModelInfo('gemma4:e4b', 'test', 1e9, new ModelProfile()))
    dm.mergeInventory(new Map([['http://node-a:11434', freshNode]]))

    const merged = dm.inventory.get('http://node-a:11434')!
    expect(merged.activeRequests).toBe(3)
    expect(merged.models.get('gemma4:e4b')!.recentTps).toBe(25)
    expect(merged.models.get('gemma4:e4b')!.totalRequests).toBe(1)

    dm.updateModelMetrics('http://node-a:11434', 'gemma4:e4b', 600, 15, undefined, { ttftMs: 300, loadMs: 7_000 })
    dm.mergeInventory(new Map([['http://node-a:11434', freshNode]]))
    const remodeled = dm.inventory.get('http://node-a:11434')!.models.get('gemma4:e4b')!
    expect(remodeled.recentTtft).toBe(300)
    expect(remodeled.recentLoadMs).toBe(7_000)
  })

  it('adds newly discovered nodes', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    const newNode = new NodeInfo('http://node-b:11434')
    newNode.reachable = true
    dm.mergeInventory(new Map([['http://node-b:11434', newNode]]))
    expect(dm.inventory.has('http://node-b:11434')).toBe(true)
  })

  it('drops nodes absent from the fresh scan (not included = not probed)', () => {
    const dm = makePopulatedDm('gemma4:e4b')
    dm.mergeInventory(new Map())
    expect(dm.inventory.has('http://node-a:11434')).toBe(false)
  })
})

describe('DiscoveryManager – scan concurrency guard', () => {
  it('getScanStatus.inProgress is false by default', () => {
    const dm = new DiscoveryManager({ ollamaNodes: [] })
    expect(dm.getScanStatus().inProgress).toBe(false)
  })

  it('discoverNetworkNodes returns immediately when _scanInProgress is true', async () => {
    const dm = new DiscoveryManager({ ollamaNodes: [] })
    dm._scanInProgress = true
    const before = dm._lastScanMs
    await dm.discoverNetworkNodes()
    expect(dm._lastScanMs).toBe(before)
    dm._scanInProgress = false
  })
})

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

describe('metrics-store', () => {
  afterEach(() => {
    rmSync(TMP, { recursive: true, force: true })
  })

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
          'gemma4:e4b': {
            recentTps: 18.5, recentTtft: 210, recentLoadMs: 8_000, failures: 0,
            workloads: { long: { promptTps: 520, output: { high: 260 } } },
          },
          'gemma4:26b': { recentTps: 6.2, recentTtft: 1_500, recentLoadMs: 12_000, systemoneMaxCriteria: 64, failures: 1 },
        },
        'http://node-b:11434': {
          'nomic-embed-text:latest': { totalRequests: 1, recentTps: 0, recentTtft: 0, recentLoadMs: 0, failures: 0 },
        },
      })

      saveMetrics(path, nodes)
      const { metrics, knownNodes } = loadMetrics(path)

      expect(metrics.size).toBe(2)
      const nodeA = metrics.get('http://node-a:11434')!
      expect(nodeA).toBeInstanceOf(Map)
      expect(nodeA.get('gemma4:e4b')).toEqual({
        workloads: { long: { promptTps: 520, output: { high: 260 } } },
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
      expect(nodeA.get('gemma4:26b')).toMatchObject({ recentTtft: 1500, failures: 1, systemoneMaxCriteria: 64 })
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
          'cold-model': { recentTtft: 0, recentTps: 0, failures: 0 },
          'warm-model': { recentTtft: 300, recentTps: 10, failures: 0 },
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
          'model-a': { recentTtft: 0, recentTps: 0, failures: 0 },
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
          'gemma4:e4b': { recentTtft: 100, recentTps: 5, failures: 0 },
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
          'gemma4:e4b': { recentTtft: 100, recentTps: 5, failures: 0 },
        },
      })
      saveMetrics(path, nodes1)

      const nodes2 = makeNodes({
        'http://node-b:11434': {
          'gemma4:26b': { recentTtft: 700, recentTps: 7, failures: 2 },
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
          'gemma4:e4b': { recentTtft: 100, recentTps: 5, failures: 0 },
        },
        'http://node-cold:11434': {
          'cold-model': { recentTtft: 0, recentTps: 0, failures: 0 },
        },
      })
      saveMetrics(path, nodes)
      const { knownNodes } = loadMetrics(path)
      expect(knownNodes).toContain('http://node-a:11434')
      expect(knownNodes).toContain('http://node-cold:11434')
    })
  })
})
