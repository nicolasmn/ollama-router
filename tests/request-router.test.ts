import { makeDiscovery } from './fixtures.js'
import { describe, it, expect, beforeAll, beforeEach, jest, afterEach } from '@jest/globals'
import assert from 'node:assert/strict'
import { RequestRouter, VIRTUAL_MODELS } from '../src/request-router.js'
import { resolveModelName } from '../src/models.js'
import { LoadManager } from '../src/routing-state.js'

describe('RequestRouter', () => {
  let loadManager: LoadManager
  let router: RequestRouter

  beforeEach(() => {
    loadManager = new LoadManager({ maxConcurrentPerNode: 3 })
    const discovery = makeDiscovery({
      'http://node-a:11434': {
        'gemma4:e4b': {
          supportsTools: true, supportsVision: true, supportsAudio: true,
          supportsThinking: true, parameters: 4.5, contextLength: 128000,
        },
        'gemma4:26b': {
          supportsTools: true, supportsVision: true, supportsThinking: true,
          parameters: 26, contextLength: 128000,
        },
        'qwen2.5:1.5b': { supportsTools: false, parameters: 1.5, contextLength: 32000 },
      },
      'http://node-b:11434': {
        'nomic-embed-text:latest': { isEmbedding: true, parameters: 0.1, contextLength: 8192 },
        'gemma4:26b': { supportsTools: true, parameters: 26, contextLength: 128000 },
      },
    })
    router = new RequestRouter(discovery, loadManager)
  })

  describe('selectForChat', () => {
    it('filters ineligible hosts before computing their score', async () => {
      const discovery = makeDiscovery({
        'http://text': { 'text-only': {} },
        'http://vision': { 'multimodal': { supportsVision: true } },
      })
      const utilization = jest.spyOn(loadManager, 'getUtilization')
      const result = await new RequestRouter(discovery, loadManager).selectForChat({
        model: 'auto', images: ['image-data'], messages: [],
      })
      expect(result?.map(candidate => candidate.nodeHost)).toEqual(['http://vision'])
      expect(utilization).toHaveBeenCalledWith('http://vision')
      expect(utilization).not.toHaveBeenCalledWith('http://text')
    })

    it('returns candidates for simple request', async () => {
      const result = await router.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
      })
      expect(Array.isArray(result)).toBe(true)
      assert.ok(result?.length)
      expect(result[0]).toMatchObject({ nodeHost: expect.any(String), modelName: expect.any(String) })
      expect(result[0].rationale?.factors.length).toBeGreaterThan(0)
    })

    it('returns array even for streaming request', async () => {
      const result = await router.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
        stream: true,
      })
      assert.ok(result?.length)
      expect(Array.isArray(result)).toBe(true)
      expect(result[0]).toMatchObject({ nodeHost: expect.any(String), modelName: expect.any(String) })
    })

    it('filters to tool-capable models when tools present', async () => {
      const result = await router.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'use a tool' }],
        tools: [{ type: 'function', function: { name: 'get_time' } }],
      })
      assert.ok(result?.length)
      for (const c of result) expect(c.modelInfo.profile.supportsTools).toBe(true)
    })

    it('does not pick the largest model for a short day-to-day prompt', async () => {
      const result = await router.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'Erkläre bitte die Unterschiede zwischen Caching im Browser und im CDN und gib mir eine kurze Empfehlung.' }],
      })
      assert.ok(result?.length)
      expect(result[0].modelName).not.toBe('gemma4:26b')
    })

    it('still prefers larger thinking models for code-heavy reasoning', async () => {
      const result = await router.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'Please debug this function and explain the bug: function add(a, b) { return a - b }' }],
      })
      assert.ok(result?.length)
      expect(result[0].modelName).toBe('gemma4:26b')
    })

    it('returns null when no tool-capable model available', async () => {
      const discovery = makeDiscovery({
        'http://node-c:11434': {
          'small-model': { supportsTools: false, parameters: 1, contextLength: 4096 },
        },
      })
      const r = new RequestRouter(discovery, new LoadManager({ maxConcurrentPerNode: 3 }))
      const result = await r.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'use tool' }],
        tools: [{ type: 'function', function: { name: 'x' } }],
      })
      expect(result).toBeNull()
    })

    it('resolves concrete model name', async () => {
      const result = await router.selectForChat({
        model: 'qwen2.5:1.5b',
        messages: [{ role: 'user', content: 'hi' }],
      })
      assert.ok(result?.length)
      expect(result[0].modelName).toBe('qwen2.5:1.5b')
    })

    it('resolves a tagless model to the installed tag', async () => {
      const body = { model: 'qwen2.5', messages: [{ role: 'user', content: 'hi' }] }
      const result = await router.selectForChat(body)
      assert.ok(result?.length)
      expect(result[0].modelName).toBe('qwen2.5:1.5b')
      // Raw forwarding relies on the original body/model pair staying in sync.
      expect(body.model).toBe('qwen2.5')
    })

    it('throws 404 for unknown model', async () => {
      await expect(
        router.selectForChat({ model: 'does-not-exist', messages: [] }),
      ).rejects.toMatchObject({ statusCode: 404, code: 'MODEL_NOT_FOUND' })
    })

    it('classifies long conversations as a complex task profile', async () => {
      const messages = Array.from({ length: 12 }, (_, i) => ({
        role: i % 2 === 0 ? 'user' : 'assistant',
        content: 'hi',
      }))
      const result = await router.selectForChat({ model: 'auto', messages })
      assert.ok(result?.length)
      expect(result[0].rationale?.profile.kind).toBe('complex')
    })

    it('excludes embedding models from chat requests', async () => {
      const result = await router.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
      })
      assert.ok(result?.length)
      for (const c of result) expect(c.modelInfo.profile.isEmbedding).toBe(false)
    })

    it('routes native top-level-images chat requests to vision-capable models only', async () => {
      const result = await router.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'what is in this image?' }],
        images: ['iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='],
      })
      assert.ok(result?.length)
      for (const c of result) expect(c.modelInfo.profile.supportsVision).toBe(true)
    })

    it('routes native per-message image chat requests to vision-capable models', async () => {
      const result = await router.selectForChat({
        model: 'auto',
        messages: [
          { role: 'user', content: 'what is in this image?', images: ['iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='] },
        ],
      })
      assert.ok(result?.length)
      for (const c of result) expect(c.modelInfo.profile.supportsVision).toBe(true)
    })

    it('routes Responses API image input to vision-capable models', async () => {
      const result = await router.selectForResponses({
        model: 'auto',
        input: [
          {
            type: 'message',
            role: 'user',
            content: [
              { type: 'input_text', text: 'what is in this image?' },
              { type: 'input_image', image_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=' },
            ],
          },
        ],
      })
      assert.ok(result?.length)
      for (const c of result) expect(c.modelInfo.profile.supportsVision).toBe(true)
    })

    it('reuses cached routing decision for similar requests', async () => {
      const body = {
        model: 'auto',
        messages: [{ role: 'user', content: 'running thread turn one' }],
      }
      const first = await router.selectForChat(body)
      assert.ok(first?.length)
      const second = await router.selectForChat(body)
      assert.ok(second?.length)
      expect(second[0].modelName).toBe(first[0].modelName)
      expect(second[0].nodeHost).toBe(first[0].nodeHost)
    })

    it('does not collide cache entries across different models', async () => {
      const a = await router.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
      })
      assert.ok(a?.length)
      const b = await router.selectForChat({
        model: 'qwen2.5:1.5b',
        messages: [{ role: 'user', content: 'hi' }],
      })
      assert.ok(b?.length)
      expect(b).not.toBe(a)
      expect(b[0].modelName).toBe('qwen2.5:1.5b')
    })
  })

  describe('selectForEmbeddings', () => {
    it('routes to embedding model', async () => {
      const result = await router.selectForEmbeddings({ model: 'auto', input: 'hello' })
      assert.ok(result?.length)
      for (const c of result) expect(c.modelInfo.profile.isEmbedding).toBe(true)
    })

    it('resolves a tagless embedding model to :latest', async () => {
      const result = await router.selectForEmbeddings({ model: 'nomic-embed-text', input: 'hello' })
      assert.ok(result?.length)
      expect(result[0].modelName).toBe('nomic-embed-text:latest')
    })
  })

  describe('speech-synthesis models', () => {
    it('are never chat candidates for auto or auto-fast, even when they are the only fast model', async () => {
      const discovery = makeDiscovery({
        'http://node-s:11434': {
          'lfm3-audio:2b': {
            capabilities: new Set(['completion', 'tools', 'audio', 'speech']),
            supportsTools: true, supportsAudio: true, parameters: 2, contextLength: 128000,
          },
          'gemma4:26b': { supportsTools: true, parameters: 26, contextLength: 128000 },
        },
      })
      const r = new RequestRouter(discovery, new LoadManager({ maxConcurrentPerNode: 3 }))
      for (const model of ['auto', 'auto-fast']) {
        const result = await r.selectForChat({
          model,
          messages: [{ role: 'user', content: 'hi' }],
        })
        assert.ok(result?.length)
        expect(result.map((c) => c.modelName)).toEqual(['gemma4:26b'])
      }
    })
  })

  describe('auto-fast alias', () => {
    it('prefers small models for auto-fast', async () => {
      const result = await router.selectForChat({
        model: 'auto-fast',
        messages: [{ role: 'user', content: 'hi' }],
      })
      assert.ok(result?.length)
      expect(result[0].rationale?.profile.kind).toBe('fast')
      expect(result[0].modelName).not.toBe('gemma4:26b')
    })
  })

  describe('capacity handling', () => {
    it('excludes saturated nodes', async () => {
      loadManager.incrementLoad('http://node-a:11434')
      loadManager.incrementLoad('http://node-a:11434')
      loadManager.incrementLoad('http://node-a:11434')
      const result = await router.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
      })
      assert.ok(result?.length)
      for (const c of result) expect(c.nodeHost).not.toBe('http://node-a:11434')
    })
  })

  describe('getModelCatalog', () => {
    it('returns all models including virtual ones', () => {
      const catalog = router.getModelCatalog()
      const ids = catalog.map((m) => m.id)
      expect(ids).toContain('auto')
      expect(ids).toContain('auto-fast')
      expect(ids).toContain('auto-think')
      expect(ids).not.toContain('auto-local')
      expect(ids).not.toContain('auto-cloud')
      expect(ids).toContain('gemma4:e4b')
      expect(ids).toContain('gemma4:26b')
      expect(ids).toContain('qwen2.5:1.5b')
      expect(ids).toContain('nomic-embed-text:latest')
    })

    it('advertises auto-local when cloud is configured', () => {
      const discovery = makeDiscovery({}, [], {}, true)
      const catalogRouter = new RequestRouter(discovery, loadManager)
      expect(catalogRouter.getModelCatalog().map((m) => m.id)).toContain('auto-local')
    })

    it('lists decision models in the catalog (ollama api parity)', () => {
      const discovery = makeDiscovery({
        'http://node-a:11434': {
          'gemma4:e4b': { supportsTools: true, parameters: 4, contextLength: 8192 },
          'decision-base:2b': { supportsDecision: true, parameters: 2, contextLength: 8192 },
        },
      })
      const catalogRouter = new RequestRouter(discovery, loadManager)
      const ids = catalogRouter.getModelCatalog().map((m) => m.id)
      expect(ids).toContain('decision-base:2b')
      expect(ids).toContain('gemma4:e4b')
    })

    it('deduplicates models across nodes', () => {
      const catalog = router.getModelCatalog()
      const gemmaEntries = catalog.filter((m) => m.id === 'gemma4:26b')
      expect(gemmaEntries.length).toBe(1)
    })

    it('includes models hosted on offline (sleeping) nodes', () => {
      const discovery = makeDiscovery({
        'http://node-a:11434': {
          'gemma4:e4b': { supportsTools: true, parameters: 4, contextLength: 8192 },
        },
      })
      const node = discovery.getNodes().get('http://node-a:11434')!
      node.reachable = false
      const offlineRouter = new RequestRouter(discovery, loadManager)
      const catalog = offlineRouter.getModelCatalog()
      expect(catalog.map((m) => m.id)).toContain('gemma4:e4b')
    })

    it('computes virtual alias context from offline nodes too', () => {
      const discovery = makeDiscovery({
        'http://node-a:11434': {
          'small:3b': { parameters: 3, contextLength: 8192, supportsTools: true },
        },
      })
      const node = discovery.getNodes().get('http://node-a:11434')!
      node.reachable = false
      const offlineRouter = new RequestRouter(discovery, loadManager)
      const catalog = offlineRouter.getModelCatalog()
      const alias = catalog.find((m) => m.id === 'auto')!
      expect(alias.context_length).toBe(8192)
    })

    it('derives capabilities from profile flags in a fixed order', () => {
      const discovery = makeDiscovery({
        'http://node-a:11434': {
          'multi:8b': {
            capabilities: new Set(['completion']),
            supportsDecision: true,
            supportsTools: true,
            supportsVision: true,
            parameters: 8,
            contextLength: 8192,
          },
        },
      })
      const catalogRouter = new RequestRouter(discovery, loadManager)
      const entry = catalogRouter.getModelCatalog().find((m) => m.id === 'multi:8b')!
      expect(entry.capabilities).toEqual(['completion', 'vision', 'tools', 'decision'])
    })
  })

  describe('cloud routing', () => {
    it('auto includes cloud candidates', async () => {
      const discovery = makeDiscovery(
        {
          'http://local:11434': {
            'gemma4:e4b': {
              supportsTools: true,
              parameters: 4,
              contextLength: 8192,
            },
          },
          'http://cloud:11434': {
            'gemma4:27b': {
              supportsTools: true,
              parameters: 27,
              contextLength: 128000,
            },
          },
        },
        ['http://cloud:11434'],
      )
      const lm = new LoadManager({ maxConcurrentPerNode: 3 })
      lm.setUnlimited('http://cloud:11434')
      const r = new RequestRouter(discovery, lm)
      const result = await r.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
      })
      assert.ok(result?.length)
      const hosts = result.map((c) => c.nodeHost)
      expect(hosts).toContain('http://cloud:11434')
    })

    it('auto-local excludes cloud candidates', async () => {
      const discovery = makeDiscovery(
        {
          'http://local:11434': {
            'gemma4:e4b': {
              supportsTools: true,
              parameters: 4,
              contextLength: 8192,
            },
          },
          'http://cloud:11434': {
            'gemma4:27b': {
              supportsTools: true,
              parameters: 27,
              contextLength: 128000,
            },
          },
        },
        ['http://cloud:11434'],
      )
      const lm = new LoadManager({ maxConcurrentPerNode: 3 })
      lm.setUnlimited('http://cloud:11434')
      const r = new RequestRouter(discovery, lm)
      const result = await r.selectForChat({
        model: 'auto-local',
        messages: [{ role: 'user', content: 'hi' }],
      })
      assert.ok(result?.length)
      for (const c of result) expect(c.nodeHost).not.toBe('http://cloud:11434')
    })

    it('auto-local throws 404 when only cloud nodes are available', async () => {
      const discovery = makeDiscovery(
        {
          'http://cloud:11434': {
            'gemma4:27b': {
              supportsTools: true,
              parameters: 27,
              contextLength: 128000,
            },
          },
        },
        ['http://cloud:11434'],
      )
      const lm = new LoadManager({ maxConcurrentPerNode: 3 })
      lm.setUnlimited('http://cloud:11434')
      const r = new RequestRouter(discovery, lm)
      const result = await r.selectForChat({
        model: 'auto-local',
        messages: [{ role: 'user', content: 'hi' }],
      })
      expect(result).toBeNull()
    })

    it('cloud wins auto routing when measured latency and TPS is materially better', async () => {
      const discovery = makeDiscovery(
        {
          'http://local:11434': {
            'gemma4:e4b': {
              supportsTools: true,
              parameters: 4,
              contextLength: 8192,
            },
          },
          'http://cloud:11434': {
            'gemma4:e4b': {
              supportsTools: true,
              parameters: 4,
              contextLength: 8192,
            },
          },
        },
        ['http://cloud:11434'],
        {
          'http://local:11434': {
            'gemma4:e4b': { recentTtft: 5000, recentTps: 3, totalRequests: 20 },
          },
          'http://cloud:11434': {
            'gemma4:e4b': { recentTtft: 150, recentTps: 90, totalRequests: 20 },
          },
        },
      )
      const lm = new LoadManager({ maxConcurrentPerNode: 3 })
      lm.setUnlimited('http://cloud:11434')
      const r = new RequestRouter(discovery, lm)
      const result = await r.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
        stream: true,
      })
      assert.ok(result?.length)
      expect(result[0].nodeHost).toBe('http://cloud:11434')
    })

    it('local wins in near-tie due to cloud cost preference', async () => {
      const discovery = makeDiscovery(
        {
          'http://local:11434': {
            'gemma4:e4b': {
              supportsTools: true,
              parameters: 4,
              contextLength: 8192,
            },
          },
          'http://cloud:11434': {
            'gemma4:e4b': {
              supportsTools: true,
              parameters: 4,
              contextLength: 8192,
            },
          },
        },
        ['http://cloud:11434'],
        {
          'http://local:11434': {
            'gemma4:e4b': { recentLatency: 500, recentTps: 20 },
          },
          'http://cloud:11434': {
            'gemma4:e4b': { recentLatency: 300, recentTps: 25 },
          },
        },
      )
      const lm = new LoadManager({ maxConcurrentPerNode: 3 })
      lm.setUnlimited('http://cloud:11434')
      const r = new RequestRouter(discovery, lm)
      const result = await r.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
        stream: true,
      })
      assert.ok(result?.length)
      expect(result[0].nodeHost).toBe('http://local:11434')
    })

    it('auto-think includes cloud thinking-capable models', async () => {
      const discovery = makeDiscovery(
        {
          'http://local:11434': {
            'small:7b': {
              supportsTools: true,
              supportsThinking: false,
              parameters: 7,
              contextLength: 8192,
            },
          },
          'http://cloud:11434': {
            'think:32b': {
              supportsTools: true,
              supportsThinking: true,
              parameters: 32,
              contextLength: 128000,
            },
          },
        },
        ['http://cloud:11434'],
      )
      const lm = new LoadManager({ maxConcurrentPerNode: 3 })
      lm.setUnlimited('http://cloud:11434')
      const r = new RequestRouter(discovery, lm)
      const result = await r.selectForChat({
        model: 'auto-think',
        messages: [{ role: 'user', content: 'think hard' }],
      })
      assert.ok(result?.length)
      for (const c of result)
        expect(c.modelInfo.profile.supportsThinking).toBe(true)
    })
  })

  describe('load penalty', () => {
    it('busy node is penalized and idle node of equal quality is preferred', async () => {
      const discovery = makeDiscovery({
        'http://node-busy:11434': {
          'gemma4:e4b': {
            supportsTools: true,
            parameters: 4,
            contextLength: 8192,
          },
        },
        'http://node-idle:11434': {
          'gemma4:e4b': {
            supportsTools: true,
            parameters: 4,
            contextLength: 8192,
          },
        },
      })
      const lm = new LoadManager({ maxConcurrentPerNode: 3 })
      lm.incrementLoad('http://node-busy:11434')
      lm.incrementLoad('http://node-busy:11434') // utilisation = 2/3
      const r = new RequestRouter(discovery, lm)
      const result = await r.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
        stream: true,
      })
      assert.ok(result?.length)
      expect(result[0].nodeHost).toBe('http://node-idle:11434')
    })

    it('saturated node is excluded entirely regardless of model quality', async () => {
      const discovery = makeDiscovery({
        'http://node-full:11434': {
          'gemma4:27b': {
            supportsTools: true,
            parameters: 27,
            contextLength: 128000,
          },
        },
        'http://node-free:11434': {
          'gemma4:e4b': {
            supportsTools: true,
            parameters: 4,
            contextLength: 8192,
          },
        },
      })
      const lm = new LoadManager({ maxConcurrentPerNode: 3 })
      lm.incrementLoad('http://node-full:11434')
      lm.incrementLoad('http://node-full:11434')
      lm.incrementLoad('http://node-full:11434') // at hard cap
      const r = new RequestRouter(discovery, lm)
      const result = await r.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
      })
      assert.ok(result?.length)
      for (const c of result)
        expect(c.nodeHost).not.toBe('http://node-full:11434')
    })
  })

  describe('warm-model affinity', () => {
    it('recently routed model gets warm bonus over cold model on same node', async () => {
      const now = Date.now()
      const discovery = makeDiscovery(
        {
          'http://node-a:11434': {
            'model-warm': {
              supportsTools: true,
              parameters: 7,
              contextLength: 8192,
            },
            'model-cold': {
              supportsTools: true,
              parameters: 7,
              contextLength: 8192,
            },
          },
        },
        [],
        {
          'http://node-a:11434': {
            'model-warm': { lastRoutedAt: now - 60_000 }, // 1 min ago
            'model-cold': { lastRoutedAt: 0 },
          },
        },
      )
      const lm = new LoadManager({ maxConcurrentPerNode: 3 })
      const r = new RequestRouter(discovery, lm)
      const result = await r.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
        stream: true,
      })
      assert.ok(result?.length)
      expect(result[0].modelName).toBe('model-warm')
    })

    it('warm model on one node beats same model on cold node', async () => {
      const now = Date.now()
      const discovery = makeDiscovery(
        {
          'http://node-warm:11434': {
            'gemma4:e4b': {
              supportsTools: true,
              parameters: 4,
              contextLength: 8192,
            },
          },
          'http://node-cold:11434': {
            'gemma4:e4b': {
              supportsTools: true,
              parameters: 4,
              contextLength: 8192,
            },
          },
        },
        [],
        {
          'http://node-warm:11434': {
            'gemma4:e4b': { lastRoutedAt: now - 30_000 },
          }, // 30s ago
          'http://node-cold:11434': { 'gemma4:e4b': { lastRoutedAt: 0 } },
        },
      )
      const lm = new LoadManager({ maxConcurrentPerNode: 3 })
      const r = new RequestRouter(discovery, lm)
      const result = await r.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
        stream: true,
      })
      assert.ok(result?.length)
      expect(result[0].nodeHost).toBe('http://node-warm:11434')
    })

    it('switch penalty applies when a different model is warm on the same node', async () => {
      const now = Date.now()
      const discovery = makeDiscovery(
        {
          'http://node-a:11434': {
            'model-hot': {
              supportsTools: true,
              parameters: 7,
              contextLength: 8192,
            },
            'model-needs-load': {
              supportsTools: true,
              parameters: 7,
              contextLength: 8192,
            },
          },
          'http://node-b:11434': {
            'model-needs-load': {
              supportsTools: true,
              parameters: 7,
              contextLength: 8192,
            },
          },
        },
        [],
        {
          'http://node-a:11434': {
            'model-hot': { lastRoutedAt: now - 60_000 }, // warm on node-a
            'model-needs-load': { lastRoutedAt: 0 }, // cold — would need eviction
          },
          'http://node-b:11434': {
            'model-needs-load': { lastRoutedAt: 0 }, // cold but no eviction needed
          },
        },
      )
      const lm = new LoadManager({ maxConcurrentPerNode: 3 })
      const r = new RequestRouter(discovery, lm)
      // Requesting model-needs-load: node-b should win because node-a needs to evict model-hot first
      const result = await r.selectForChat({
        model: 'model-needs-load',
        messages: [{ role: 'user', content: 'hi' }],
      })
      assert.ok(result?.length)
      expect(result[0].nodeHost).toBe('http://node-b:11434')
    })
  })
})

const BASE_NODES = {
  'http://node-a:11434': {
    'gemma4:e4b': { supportsTools: true, parameters: 4.5, contextLength: 128000 },
  },
  'http://node-b:11434': {
    'nomic-embed-text:latest': { isEmbedding: true, parameters: 0.1, contextLength: 8192 },
  },
}

describe('Unknown model — cancel and fallback', () => {
  let loadManager: LoadManager

  beforeEach(() => {
    loadManager = new LoadManager({ maxConcurrentPerNode: 3 })
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  // ── Abort signal ──────────────────────────────────────────────────────────

  describe('abort signal', () => {
    it('returns null when signal already aborted — selectForChat', async () => {
      const router = new RequestRouter(makeDiscovery(BASE_NODES), loadManager)
      const ctrl = new AbortController()
      ctrl.abort()
      expect(await router.selectForChat({ model: 'auto', messages: [] }, ctrl.signal)).toBeNull()
    })

    it('returns null when signal already aborted — selectForEmbeddings', async () => {
      const router = new RequestRouter(makeDiscovery(BASE_NODES), loadManager)
      const ctrl = new AbortController()
      ctrl.abort()
      expect(await router.selectForEmbeddings({ model: 'auto', input: 'hi' }, ctrl.signal)).toBeNull()
    })

    it('returns null when signal already aborted — selectForResponses', async () => {
      const router = new RequestRouter(makeDiscovery(BASE_NODES), loadManager)
      const ctrl = new AbortController()
      ctrl.abort()
      expect(await router.selectForResponses({ model: 'auto', input: 'hi' }, ctrl.signal)).toBeNull()
    })

    it('resolves normally when signal is live', async () => {
      const router = new RequestRouter(makeDiscovery(BASE_NODES), loadManager)
      const result = await router.selectForChat(
        { model: 'auto', messages: [{ role: 'user', content: 'hi' }] },
        new AbortController().signal,
      )
      expect(result).not.toBeNull()
    })
  })

  // ── MODEL_NOT_FOUND — fallback disabled ───────────────────────────────────

  describe('MODEL_NOT_FOUND — fallback disabled (default)', () => {
    it('throws 404 for unknown chat model', async () => {
      const router = new RequestRouter(makeDiscovery(BASE_NODES), loadManager)
      await expect(
        router.selectForChat({ model: 'ghost-model:7b', messages: [] }),
      ).rejects.toMatchObject({ statusCode: 404, code: 'MODEL_NOT_FOUND' })
    })

    it('throws 404 for unknown embedding model', async () => {
      const router = new RequestRouter(makeDiscovery(BASE_NODES), loadManager)
      await expect(
        router.selectForEmbeddings({ model: 'ghost-embed:latest', input: 'x' }),
      ).rejects.toMatchObject({ statusCode: 404, code: 'MODEL_NOT_FOUND' })
    })
  })

  // ── MODEL_NOT_FOUND — fallback enabled ────────────────────────────────────

  describe('MODEL_NOT_FOUND — fallback enabled', () => {
    let FallbackRouter: typeof RequestRouter
    beforeAll(async () => {
      const previous = process.env.ROUTER_FALLBACK_TO_AUTO
      process.env.ROUTER_FALLBACK_TO_AUTO = 'true'
      try {
        await jest.isolateModulesAsync(async () => {
          FallbackRouter = (await import('../src/request-router.js')).RequestRouter
        })
      } finally {
        if (previous === undefined) delete process.env.ROUTER_FALLBACK_TO_AUTO
        else process.env.ROUTER_FALLBACK_TO_AUTO = previous
      }
    })

    it('returns auto candidate instead of throwing for unknown chat model', async () => {
      const router = new FallbackRouter(makeDiscovery(BASE_NODES), loadManager)

      const result = await router.selectForChat(
        { model: 'ghost-model:7b', messages: [{ role: 'user', content: 'hi' }] },
      )
      expect(result).not.toBeNull()
      const candidates = result ?? []
      expect(candidates.length).toBeGreaterThan(0)
      for (const c of candidates) expect(c.modelName).not.toBe('ghost-model:7b')

      router.setFallbackToAuto(false)
      await expect(router.selectForChat({ model: 'ghost-model:7b', messages: [{ role: 'user', content: 'hi' }] }))
        .rejects.toMatchObject({ statusCode: 404 })
    })

    it('returns embedding candidate for unknown embed model', async () => {
      const router = new FallbackRouter(makeDiscovery(BASE_NODES), loadManager)

      const result = await router.selectForEmbeddings(
        { model: 'ghost-embed:latest', input: 'hello' },
      )
      expect(result).not.toBeNull()
      const candidates = result ?? []
      expect(candidates.length).toBeGreaterThan(0)
      for (const c of candidates) {
        expect(c.modelName).not.toBe('ghost-embed:latest')
        expect(c.modelInfo.profile.isEmbedding).toBe(true)
      }
    })

    it('returns null (not throw) when fallback pool is empty', async () => {
      const router = new FallbackRouter(makeDiscovery({ 'http://empty:11434': {} }), loadManager)

      const result = await router.selectForChat(
        { model: 'ghost-model:7b', messages: [{ role: 'user', content: 'hi' }] },
      )
      expect(result).toBeNull()
    })
  })
})

describe('Virtual model catalog context_length', () => {
  /**
   * Fixture: three non-embedding chat models across two nodes.
   *
   *   small:3b      — contextLength 8 192   (both nodes)
   *   large:27b     — contextLength 32 768  (node-a only)
   *   think:32b     — contextLength 128 000, supportsThinking (node-b only)
   *
   * Expected min-context per alias:
   *   auto        → 8 192   (min of all non-embedding models)
   *   auto-fast   → 8 192   (same pool; size scoring differs but filter is the same)
   *   auto-think  → 128 000 (only think:32b qualifies after supportsThinking filter)
   *   auto-local  → 8 192   (cloud node excluded, so same as auto pool on local node)
   */
  let router: RequestRouter

  beforeEach(() => {
    const discovery = makeDiscovery(
      {
        'http://local:11434': {
          'small:3b':  { parameters: 3,  contextLength: 8_192,   supportsTools: true },
          'large:27b': { parameters: 27, contextLength: 32_768,  supportsTools: true },
        },
        'http://cloud:11434': {
          'small:3b':  { parameters: 3,  contextLength: 8_192,   supportsTools: true },
          'think:32b': { parameters: 32, contextLength: 128_000, supportsTools: true, supportsThinking: true },
        },
      },
      ['http://cloud:11434'],
      {},
      true,
    )
    const lm = new LoadManager({ maxConcurrentPerNode: 3 })
    lm.setUnlimited('http://cloud:11434')
    router = new RequestRouter(discovery, lm)
  })

  it('auto reports min context across all non-embedding models', () => {
    const catalog = router.getModelCatalog()
    const entry = catalog.find((m) => m.id === 'auto')!
    expect(entry.context_length).toBe(8_192)
  })

  it('auto-fast reports min context (same pool as auto)', () => {
    const catalog = router.getModelCatalog()
    const entry = catalog.find((m) => m.id === 'auto-fast')!
    expect(entry.context_length).toBe(8_192)
  })

  it('auto-think reports min context of thinking-capable models only', () => {
    const catalog = router.getModelCatalog()
    const entry = catalog.find((m) => m.id === 'auto-think')!
    // Only think:32b (128 000) passes the supportsThinking filter
    expect(entry.context_length).toBe(128_000)
  })

  it('auto-local excludes cloud models from context calculation', () => {
    const catalog = router.getModelCatalog()
    const entry = catalog.find((m) => m.id === 'auto-local')!
    // Cloud node (which has think:32b with 128k) is excluded; local min is 8 192
    expect(entry.context_length).toBe(8_192)
  })

  it('all virtual models have a non-zero context_length when nodes are available', () => {
    const catalog = router.getModelCatalog()
    for (const alias of VIRTUAL_MODELS) {
      const entry = catalog.find((m) => m.id === alias)!
      expect(entry.context_length).toBeGreaterThan(0)
    }
  })

  it('returns 0 context_length for virtual models when no eligible models exist', () => {
    // auto-think with zero thinking-capable models
    const discovery = makeDiscovery({
      'http://local:11434': {
        'plain:7b': { parameters: 7, contextLength: 8_192, supportsThinking: false },
      },
    })
    const lm = new LoadManager({ maxConcurrentPerNode: 3 })
    const r = new RequestRouter(discovery, lm)
    const catalog = r.getModelCatalog()
    const entry = catalog.find((m) => m.id === 'auto-think')!
    expect(entry.context_length).toBe(0)
  })

  it('real model entries also carry context_length', () => {
    const catalog = router.getModelCatalog()
    const small = catalog.find((m) => m.id === 'small:3b')!
    const large = catalog.find((m) => m.id === 'large:27b')!
    expect(small.context_length).toBe(8_192)
    expect(large.context_length).toBe(32_768)
  })
})

describe('resolveModelName', () => {
  it('returns an exact known name unchanged', () => {
    expect(resolveModelName('inkling-2-mini:latest', ['inkling-2-mini:latest'])).toBe('inkling-2-mini:latest')
  })

  it('prefers :latest for a tagless name', () => {
    expect(resolveModelName('inkling-2-mini', ['inkling-2-mini:7b', 'inkling-2-mini:latest'])).toBe('inkling-2-mini:latest')
  })

  it('matches another installed tag when :latest is absent', () => {
    expect(resolveModelName('nimble-v3', ['other:latest', 'nimble-v3:7b'])).toBe('nimble-v3:7b')
  })

  it('does not fuzzy-match explicit tags or digests', () => {
    expect(resolveModelName('nimble-v3:9b', ['nimble-v3:7b', 'nimble-v3:latest'])).toBe('nimble-v3:9b')
    expect(resolveModelName('nimble-v3@sha256:abc', ['nimble-v3:7b'])).toBe('nimble-v3@sha256:abc')
  })

  it('returns unknown tagless names unchanged', () => {
    expect(resolveModelName('unknown', ['other:latest'])).toBe('unknown')
  })
})
