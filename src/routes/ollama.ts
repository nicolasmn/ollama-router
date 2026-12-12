// ollama.ts - Ollama-native discovery and metadata endpoints
// /api/tags, /api/show, /api/embed: required by Letta's OllamaProvider for model discovery/inference.
// /api/ps: aggregates running models from all reachable nodes.
// /api/version: proxied from the first reachable node.
// /api/pull, /api/delete, /api/copy, /api/create, /api/push: proxied to a single reachable node.
import { request, type Dispatcher } from 'undici'
import { Transform, type Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import pino from 'pino'
import type { Application, Request, Response } from 'express'
import { VIRTUAL_MODELS, type RequestRouter } from '../request-router.js'
import type { DiscoveryManager } from '../discovery-manager.js'
import { resolveModelName, type ModelInfo } from '../models.js'
import { inferenceTimeout, readJsonBody } from './request-helpers.js'

const logger = pino()

function aggregateModels(
  discoveryManager: DiscoveryManager,
): Map<string, { modelInfo: ModelInfo; nodeHost: string }> {
  const deduped = new Map<string, { modelInfo: ModelInfo; nodeHost: string }>()
  for (const [nodeHost, node] of discoveryManager.getNodes()) {
    // Include offline (sleeping) nodes — their known models are still
    // theoretically available and get woken via WoL before routing.
    for (const [name, modelInfo] of node.models) {
      const existing = deduped.get(name)
      if (!existing || modelInfo.lastSeen > existing.modelInfo.lastSeen) {
        deduped.set(name, { modelInfo, nodeHost })
      }
    }
  }
  return deduped
}

export function setupOllamaRoutes(
  app: Application,
  discoveryManager: DiscoveryManager,
  requestRouter?: RequestRouter,
): void {
  app.get('/api/tags', (_req, res) => {
    const models: unknown[] = []
    const now = new Date().toISOString()

    for (const [name, { modelInfo }] of aggregateModels(discoveryManager)) {
      const modifiedAt = modelInfo.lastSeen
        ? new Date(modelInfo.lastSeen).toISOString()
        : now

      models.push({
        name,
        model: name,
        modified_at: modifiedAt,
        size: modelInfo.size ?? 0,
        digest: '',
        details: {
          family: modelInfo.family ?? '',
          families: modelInfo.family ? [modelInfo.family] : [],
          parameter_size: modelInfo.profile?.parameters
            ? `${modelInfo.profile.parameters.toFixed(1)}B`
            : '',
          quantization_level: '',
          format: 'gguf',
          capabilities: modelInfo.profile.capabilityList,
        },
      })
    }

    const cloudConfigured = discoveryManager.getCloudInfo().configured
    for (const name of VIRTUAL_MODELS) {
      if (name === 'auto-local' && !cloudConfigured) continue
      models.push({
        name,
        model: name,
        modified_at: now,
        size: 0,
        digest: '',
        details: {
          family: 'virtual',
          families: ['virtual'],
          parameter_size: '',
          quantization_level: '',
          format: 'virtual',
          capabilities: virtualCapabilities(name),
        },
      })
    }

    logger.debug({ count: models.length }, 'GET /api/tags')
    res.json({ models })
  })

  app.post('/api/show', async (req, res) => {
    const { body } = await readJsonBody(req)
    // Ollama's current native API names the model field `model` (the `name`
    // field is only a deprecated alias) — accept both so OpenCode, which sends
    // `{ model: ... }`, and legacy clients, which send `{ name: ... }`, resolve
    // the same way.
    const raw = body as { name?: string; model?: string }
    const name =
      typeof raw.model === 'string' && raw.model
        ? raw.model
        : typeof raw.name === 'string' && raw.name
          ? raw.name
          : ''
    if (!name) {
      return res.status(400).json({ error: 'model is required' })
    }

    if (VIRTUAL_MODELS.has(name)) {
      logger.debug({ name }, 'POST /api/show (virtual)')
      return res.json({
        modelfile: '',
        parameters: '',
        template: '',
        details: {
          parent_model: '',
          format: 'virtual',
          family: 'virtual',
          families: ['virtual'],
          parameter_size: '',
          quantization_level: '',
        },
        capabilities: virtualCapabilities(name),
        model_info: {},
      })
    }

    const allModels = aggregateModels(discoveryManager)
    const resolvedName = resolveModelName(name, allModels.keys())
    const entry = allModels.get(resolvedName)
    if (!entry) {
      return res.status(404).json({ error: `model '${name}' not found` })
    }

    const { profile, family } = entry.modelInfo

    // Build capabilities: Ollama convention is "completion" for all non-embedding models
    const capSet = new Set(profile.capabilities)
    if (!profile.isEmbedding && !capSet.has('completion')) {
      capSet.add('completion')
    }
    const capabilities = [...capSet]

    const modelInfo: Record<string, unknown> = {}
    if (profile.architecture) {
      modelInfo['general.architecture'] = profile.architecture
      if (profile.embeddingDim > 0) {
        modelInfo[`${profile.architecture}.embedding_length`] =
          profile.embeddingDim
      }
      if (profile.contextLength > 0) {
        modelInfo[`${profile.architecture}.context_length`] =
          profile.contextLength
      }
    }
    if (profile.parameters > 0) {
      modelInfo['general.parameter_count'] = Math.round(
        profile.parameters * 1e9,
      )
    }

    const parameterSize =
      profile.parameters > 0 ? `${profile.parameters.toFixed(1)}B` : ''

    logger.debug({ name, capabilities }, 'POST /api/show')
    return res.json({
      modelfile: '',
      parameters: '',
      template: '',
      details: {
        parent_model: '',
        format: 'gguf',
        family: family ?? '',
        families: family ? [family] : [],
        parameter_size: parameterSize,
        quantization_level: '',
      },
      capabilities,
      model_info: modelInfo,
      ...(profile.thinking ? { thinking: profile.thinking } : {}),
    })
  })

  app.get('/api/ps', async (_req, res) => {
    const reachableNodes = [...discoveryManager.getNodes().entries()]
      .filter(([, node]) => node.reachable)
      .map(([nodeHost]) => nodeHost)

    const results = await Promise.allSettled(
      reachableNodes.map(async (nodeHost) => {
        const resp = await request(`${nodeHost}/api/ps`, {
          headersTimeout: 5000,
          bodyTimeout: 5000,
        })
        if (resp.statusCode !== 200) return []
        const data = (await resp.body.json()) as { models?: unknown[] }
        return data.models ?? []
      }),
    )

    const modelsMap = new Map<string, Record<string, unknown>>()
    for (const result of results) {
      if (result.status !== 'fulfilled') continue
      for (const model of result.value as Array<Record<string, unknown>>) {
        const existing = modelsMap.get(model.name as string)
        if (
          !existing ||
          (model.expires_at as string) > (existing.expires_at as string)
        ) {
          modelsMap.set(model.name as string, model)
        }
      }
    }

    logger.debug({ count: modelsMap.size }, 'GET /api/ps')
    res.json({ models: [...modelsMap.values()] })
  })

  app.get('/api/version', async (_req, res) => {
    for (const [nodeHost, node] of discoveryManager.getNodes()) {
      if (!node.reachable) continue
      try {
        const resp = await request(`${nodeHost}/api/version`, {
          headersTimeout: 3000,
          bodyTimeout: 3000,
        })
        if (resp.statusCode === 200) {
          const data = await resp.body.json()
          return res.json(data)
        }
      } catch {
        /* try next node */
      }
    }
    logger.debug('GET /api/version — no reachable node, returning stub')
    return res.json({ version: '0.0.0' })
  })

  for (const endpoint of ['/api/embed', '/api/embeddings']) {
    app.post(endpoint, async (req, res) => {
      const { body } = await readJsonBody(req)
      const modelName = body.model as string | undefined
      if (!modelName) {
        return res.status(400).json({ error: 'model is required' })
      }

      const abortController = new AbortController()
      const onClientClose = () => abortController.abort()
      res.once('close', onClientClose)

      try {
        const target = findNodeForModel(discoveryManager, modelName)
        let nodeHost = target?.nodeHost ?? null
        if (target) body.model = target.resolvedName

        if (!nodeHost) {
          if (requestRouter?.fallbackToAuto) {
            const candidates = await requestRouter.selectForEmbeddings(
              body,
              abortController.signal,
            )
            const best = candidates?.[0]
            if (best) {
              nodeHost = best.nodeHost
              body.model = best.modelName
              logger.warn(
                { requestedModel: modelName, fallbackModel: best.modelName, nodeHost },
                `${endpoint} model not found — using fallback`,
              )
            }
          }
          if (!nodeHost) {
            return res.status(404).json({ error: `model '${modelName}' not found` })
          }
        }

        if (abortController.signal.aborted) {
          return res.status(499).json({ error: 'Request cancelled' })
        }

        const resp = await request(`${nodeHost}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          headersTimeout: inferenceTimeout(res),
          bodyTimeout: inferenceTimeout(res),
          signal: abortController.signal,
        })
        res.status(resp.statusCode)
        const data = await resp.body.json()
        return res.json(data)
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.name === 'AbortError' || abortController.signal.aborted) {
          return res.headersSent ? undefined : res.status(499).json({ error: 'Request cancelled' })
        }
        logger.error({ err }, `POST ${endpoint} upstream error`)
        return res.headersSent ? undefined : res.status(503).json({ error: 'Upstream error' })
      } finally {
        res.off('close', onClientClose)
      }
    })
  }

  for (const endpoint of ['/api/pull', '/api/push', '/api/create']) {
    app.post(endpoint, (req, res) => proxyModelRequest(req, res, discoveryManager, endpoint, inferenceTimeout(res)))
  }
  app.post('/api/copy', (req, res) => proxyModelRequest(req, res, discoveryManager, '/api/copy', 30_000))
  app.delete('/api/delete', (req, res) => proxyModelRequest(req, res, discoveryManager, '/api/delete', 30_000))

  app.head('/api/blobs/:digest', async (req, res) => {
    const nodeHost = firstReachableNode(discoveryManager)
    if (!nodeHost) return res.sendStatus(503)
    try {
      const resp = await request(`${nodeHost}/api/blobs/${req.params.digest}`, {
        method: 'HEAD',
        headersTimeout: 5000,
        bodyTimeout: 5000,
      })
      return res.sendStatus(resp.statusCode)
    } catch {
      return res.sendStatus(503)
    }
  })

  app.post('/api/blobs/:digest', async (req, res) => {
    const nodeHost = firstReachableNode(discoveryManager)
    if (!nodeHost) return res.sendStatus(503)
    try {
      const resp = await request(`${nodeHost}/api/blobs/${req.params.digest}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: req,
        headersTimeout: 120_000,
        bodyTimeout: 120_000,
      })
      return res.sendStatus(resp.statusCode)
    } catch {
      return res.sendStatus(503)
    }
  })
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Fixed capabilities of a virtual alias; shared by /api/tags and /api/show. */
function virtualCapabilities(name: string): string[] {
  return name === 'auto-think'
    ? ['completion', 'tools', 'thinking']
    : ['completion', 'tools']
}

function firstReachableNode(discoveryManager: DiscoveryManager): string | null {
  for (const [nodeHost, node] of discoveryManager.getNodes()) {
    if (node.reachable) return nodeHost
  }
  return null
}

function findNodeForModel(
  discoveryManager: DiscoveryManager,
  modelName: string,
): { nodeHost: string; resolvedName: string } | null {
  const knownNames = new Set<string>()
  for (const [, node] of discoveryManager.getNodes()) {
    for (const name of node.models.keys()) knownNames.add(name)
  }
  const resolvedName = resolveModelName(modelName, knownNames)
  for (const [nodeHost, node] of discoveryManager.getNodes()) {
    if (!node.reachable) continue
    if (node.models.has(resolvedName)) return { nodeHost, resolvedName }
  }
  return null
}

// A progress stream can end with an error after the HTTP 200 has been sent.
// Forward the bytes unchanged and retain only a bounded tail for the final status.
async function forwardModelProgress(body: Readable, res: Response): Promise<boolean> {
  const limit = 8192
  let tail = ''
  await pipeline(body, new Transform({
    transform(chunk: Buffer, _encoding, done) {
      tail = (tail + chunk.subarray(-limit).toString('utf8')).slice(-limit)
      done(null, chunk)
    },
  }), res)
  const last = tail.trimEnd()
  try {
    const result = JSON.parse(last.slice(last.lastIndexOf('\n') + 1))
    return result?.status === 'success' && !result.error
  } catch {
    return false
  }
}

async function proxyModelRequest(
  req: Request,
  res: Response,
  discoveryManager: DiscoveryManager,
  endpoint: string,
  timeout: number,
): Promise<void> {
  const { body } = await readJsonBody(req)
  const host = firstReachableNode(discoveryManager)
  if (!host) {
    res.status(503).json({ error: 'No reachable nodes' })
    return
  }
  try {
    const upstream = await request(`${host}${endpoint}`, {
      method: req.method as Dispatcher.HttpMethod,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      headersTimeout: timeout,
      bodyTimeout: timeout,
    })
    res.status(upstream.statusCode)
    const contentType = upstream.headers['content-type']
    if (contentType) res.setHeader('content-type', contentType)
    const ok = upstream.statusCode >= 200 && upstream.statusCode < 300
    if (ok && endpoint !== '/api/copy' && endpoint !== '/api/delete') {
      if (await forwardModelProgress(upstream.body, res)) discoveryManager.refreshAfterMutation()
    } else {
      await pipeline(upstream.body, res)
      if (ok) discoveryManager.refreshAfterMutation()
    }
  } catch (err) {
    logger.error({ err }, `${req.method} ${endpoint} upstream error`)
    if (!res.headersSent) res.status(503).json({ error: 'Upstream error' })
  }
}
