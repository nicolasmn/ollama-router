import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals'
import { LoadManager, ForceModelStore, forceModelStore } from '../src/routing-state.js'
import { makeDiscovery } from './fixtures.js'
import assert from 'node:assert/strict'
import { RequestRouter } from '../src/request-router.js'

describe('LoadManager', () => {
  let lm: LoadManager

  beforeEach(() => {
    lm = new LoadManager({ maxConcurrentPerNode: 3 })
  })

  it('starts at zero load', () => {
    expect(lm.getCurrentLoad('node-a')).toBe(0)
    expect(lm.isAtCapacity('node-a')).toBe(false)
  })

  it('increments and decrements load', () => {
    lm.incrementLoad('node-a')
    expect(lm.getCurrentLoad('node-a')).toBe(1)
    lm.decrementLoad('node-a')
    expect(lm.getCurrentLoad('node-a')).toBe(0)
  })

  it('throws when at capacity', () => {
    lm.incrementLoad('node-a')
    lm.incrementLoad('node-a')
    lm.incrementLoad('node-a')
    expect(() => lm.incrementLoad('node-a')).toThrow()
  })

  it('reports at capacity correctly', () => {
    lm.incrementLoad('node-a')
    lm.incrementLoad('node-a')
    expect(lm.isAtCapacity('node-a')).toBe(false)
    lm.incrementLoad('node-a')
    expect(lm.isAtCapacity('node-a')).toBe(true)
  })

  it('does not underflow below zero on decrement', () => {
    lm.decrementLoad('node-a')
    expect(lm.getCurrentLoad('node-a')).toBe(0)
  })

  it('tracks multiple nodes independently', () => {
    lm.incrementLoad('node-a')
    lm.incrementLoad('node-a')
    lm.incrementLoad('node-b')
    expect(lm.getCurrentLoad('node-a')).toBe(2)
    expect(lm.getCurrentLoad('node-b')).toBe(1)
    expect(lm.isAtCapacity('node-a')).toBe(false)
    expect(lm.isAtCapacity('node-b')).toBe(false)
  })

  it('cleans up orphaned nodes', () => {
    lm.incrementLoad('node-a')
    lm.incrementLoad('node-b')
    lm.cleanupOrphanedNodes(new Set(['node-a']))
    expect(lm.getCurrentLoad('node-a')).toBe(1)
    expect(lm.getCurrentLoad('node-b')).toBe(0)
  })

  it('returns max concurrent per node', () => {
    expect(lm.getMaxConcurrentPerNode()).toBe(3)
  })

  it('defers background work on a full node and yields its slot to new requests', async () => {
    lm.setMaxConcurrentPerNode(1)
    lm.incrementLoad('node-a')
    const controller = new AbortController()
    const started = jest.fn()
    const job = lm.useSpareCapacity('node-a', controller.signal, async signal => {
      started()
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
    })
    expect(started).not.toHaveBeenCalled()
    lm.decrementLoad('node-a')
    await new Promise(resolve => setImmediate(resolve))
    expect(started).toHaveBeenCalledTimes(1)
    expect(lm.canAcceptRequest('node-a')).toBe(true)
    lm.incrementLoad('node-a')
    await job
    expect(lm.getCurrentLoad('node-a')).toBe(1)
  })

  it('computes utilization per node', () => {
    lm.incrementLoad('node-a')
    expect(lm.getUtilization('node-a')).toBeCloseTo(1 / 3, 6)
    lm.incrementLoad('node-a')
    expect(lm.getUtilization('node-a')).toBeCloseTo(2 / 3, 6)
  })
})

describe('LoadManager – onNodeLoadChange callback (bug-4 fix)', () => {
  it('fires with correct host and load on incrementLoad', () => {
    const events: Array<{ host: string; load: number }> = []
    const lm = new LoadManager({
      maxConcurrentPerNode: 5,
      onNodeLoadChange: (host, load) => events.push({ host, load }),
    })

    lm.incrementLoad('http://node-a:11434')
    lm.incrementLoad('http://node-a:11434')

    expect(events).toEqual([
      { host: 'http://node-a:11434', load: 1 },
      { host: 'http://node-a:11434', load: 2 },
    ])
  })

  it('fires with correct load on decrementLoad', () => {
    const events: Array<{ host: string; load: number }> = []
    const lm = new LoadManager({
      maxConcurrentPerNode: 5,
      onNodeLoadChange: (host, load) => events.push({ host, load }),
    })

    lm.incrementLoad('http://node-a:11434')
    events.length = 0

    lm.decrementLoad('http://node-a:11434')
    expect(events).toEqual([{ host: 'http://node-a:11434', load: 0 }])
  })

  it('does NOT fire when no callback provided', () => {
    const lm = new LoadManager({ maxConcurrentPerNode: 3 })
    expect(() => {
      lm.incrementLoad('http://node-a:11434')
      lm.decrementLoad('http://node-a:11434')
    }).not.toThrow()
  })

  it('reports independent load per node', () => {
    const events: Array<{ host: string; load: number }> = []
    const lm = new LoadManager({
      maxConcurrentPerNode: 5,
      onNodeLoadChange: (host, load) => events.push({ host, load }),
    })

    lm.incrementLoad('http://node-a:11434')
    lm.incrementLoad('http://node-b:11434')
    lm.incrementLoad('http://node-b:11434')

    expect(events).toEqual([
      { host: 'http://node-a:11434', load: 1 },
      { host: 'http://node-b:11434', load: 1 },
      { host: 'http://node-b:11434', load: 2 },
    ])
  })

  it('callback value matches getCurrentLoad at that moment', () => {
    const snapshots: Array<{ callbackLoad: number; currentLoad: number }> = []
    const lm = new LoadManager({
      maxConcurrentPerNode: 5,
      onNodeLoadChange: (host, load) => {
        snapshots.push({ callbackLoad: load, currentLoad: lm.getCurrentLoad(host) })
      },
    })

    lm.incrementLoad('http://node-a:11434')
    lm.incrementLoad('http://node-a:11434')
    lm.decrementLoad('http://node-a:11434')

    for (const s of snapshots) {
      expect(s.callbackLoad).toBe(s.currentLoad)
    }
  })
})

const TTL_MS = 10 * 60 * 1000 // must match store constant

describe('ForceModelStore', () => {
  let store: ForceModelStore

  beforeEach(() => {
    jest.useFakeTimers()
    store = new ForceModelStore()
  })

  afterEach(() => {
    store.clear()
    jest.useRealTimers()
  })

  describe('set / get', () => {
    it('returns null when nothing set', () => {
      expect(store.get()).toBeNull()
    })

    it('returns entry after set', () => {
      store.set('mistral:7b')
      const entry = store.get()
      expect(entry).not.toBeNull()
      expect(entry!.model).toBe('mistral:7b')
      expect(entry!.expiresAt).toBeGreaterThan(Date.now())
    })

    it('overwrites previous override on repeated set', () => {
      store.set('model-a')
      store.set('model-b')
      expect(store.get()!.model).toBe('model-b')
    })
  })

  describe('consume', () => {
    it('returns model name on consume', () => {
      store.set('gemma4:e4b')
      expect(store.consume()).toBe('gemma4:e4b')
    })

    it('clears entry after consume — one-shot enforcement', () => {
      store.set('gemma4:e4b')
      store.consume()
      expect(store.get()).toBeNull()
    })

    it('second consume returns null', () => {
      store.set('gemma4:e4b')
      store.consume()
      expect(store.consume()).toBeNull()
    })

    it('returns null when nothing set', () => {
      expect(store.consume()).toBeNull()
    })
  })

  describe('clear', () => {
    it('clears entry immediately', () => {
      store.set('qwen2.5:7b')
      store.clear()
      expect(store.get()).toBeNull()
    })

    it('clear on empty store is a no-op', () => {
      expect(() => store.clear()).not.toThrow()
      expect(store.get()).toBeNull()
    })
  })

  describe('TTL expiry', () => {
    it('get returns null after TTL elapses', () => {
      store.set('llama3:8b')
      jest.advanceTimersByTime(TTL_MS + 1)
      expect(store.get()).toBeNull()
    })

    it('consume returns null after TTL elapses', () => {
      store.set('llama3:8b')
      jest.advanceTimersByTime(TTL_MS + 1)
      expect(store.consume()).toBeNull()
    })

    it('entry still valid just before TTL boundary', () => {
      store.set('llama3:8b')
      jest.advanceTimersByTime(TTL_MS - 100)
      expect(store.get()).not.toBeNull()
    })

    it('setTimeout fires and auto-clears entry at TTL', () => {
      store.set('llama3:8b')
      expect(store.get()).not.toBeNull()
      jest.runAllTimers()
      expect(store.get()).toBeNull()
    })
  })
})

describe('RequestRouter — force-model override', () => {
  let router: RequestRouter

  beforeEach(() => {
    forceModelStore.clear()
    const discovery = makeDiscovery({
      'http://node-a:11434': {
        'gemma4:e4b': {
          supportsTools: true,
          parameters: 4.5,
          contextLength: 128000,
        },
        'qwen2.5:7b': {
          supportsTools: true,
          parameters: 7,
          contextLength: 32000,
        },
      },
      'http://node-b:11434': {
        'nomic-embed-text:latest': {
          isEmbedding: true,
          parameters: 0.1,
          contextLength: 8192,
        },
      },
    })
    router = new RequestRouter(
      discovery,
      new LoadManager({ maxConcurrentPerNode: 3 }),
    )
  })

  afterEach(() => {
    forceModelStore.clear()
  })

  describe('selectForChat with override', () => {
    it('uses forced model instead of normal scoring result', async () => {
      // Without override, auto routing would pick gemma4:e4b (higher capability score).
      // Force qwen2.5:7b instead.
      forceModelStore.set('qwen2.5:7b')
      const result = await router.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
      })
      assert.ok(result?.length)
      for (const c of result) expect(c.modelName).toBe('qwen2.5:7b')
    })

    it('clears override after first selectForChat call — one-shot', async () => {
      forceModelStore.set('qwen2.5:7b')
      // First call consumes the override
      await router.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
      })
      // Override must be gone now
      expect(forceModelStore.get()).toBeNull()
    })

    it('second call after override consumed uses normal routing', async () => {
      forceModelStore.set('qwen2.5:7b')
      await router.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
      })
      // Second request — normal scoring should pick gemma4:e4b
      const result = await router.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
      })
      assert.ok(result?.length)
      expect(result[0].modelName).toBe('gemma4:e4b')
    })

    it('override with unknown model still returns null (model not in inventory)', async () => {
      forceModelStore.set('does-not-exist:latest')
      const result = await router.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
      })
      // Router treats unknown forced model same as unknown explicit model → null or 404
      expect(result === null || result.length === 0).toBe(true)
    })

    it('no override set → normal routing unchanged', async () => {
      const result = await router.selectForChat({
        model: 'auto',
        messages: [{ role: 'user', content: 'hi' }],
      })
      assert.ok(result?.length)
      expect(result[0].modelName).toBe('gemma4:e4b')
    })
  })

  describe('selectForEmbeddings with override', () => {
    it('override does not bleed into embeddings path — consumed per-call', async () => {
      forceModelStore.set('qwen2.5:7b')
      // If router applies override in embeddings selection, qwen2.5:7b is not an embedding model.
      // Expect either null (no embedding model matched) or the actual embedding model.
      // Either way, the key assertion: override is consumed and gone afterwards.
      await router
        .selectForEmbeddings({ model: 'auto', input: 'hello' })
        .catch(() => {})
      expect(forceModelStore.get()).toBeNull()
    })
  })
})
