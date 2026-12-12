// request-helpers.ts - Shared request handling utilities
import { request } from 'undici'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import type { Request, Response } from 'express'
import type { RouterSettingsStore } from '../router-settings.js'
import { INFERENCE_TIMEOUT } from '../config.js'
import { createLogger } from '../logger.js'
import type { DiscoveryManager } from '../discovery-manager.js'
import type { LoadManager } from '../routing-state.js'
import type { RequestHistoryManager } from '../request-history.js'
import type { RoutingCandidate, RouterError } from '../request-router.js'
import { applyControls } from '../reasoning.js'
import type { PromptUsage } from '../inference-plan.js'
import { cloudUsageStore } from '../cloud-usage.js'

export type { RouterError } from '../request-router.js'

const logger = createLogger('request')

/** Rough tokens-per-character estimate for SSE streams without eval stats. */
const APPROX_CHARS_PER_TOKEN = 4

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export async function readRawBody(req: Request): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  return chunks.length === 1 ? chunks[0] : Buffer.concat(chunks)
}

export async function readJsonBody(req: Request): Promise<{ body: Record<string, unknown>; raw: Buffer | null }> {
  // Middleware may have already consumed the stream.
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return { body: req.body, raw: null }
  }
  const raw = await readRawBody(req)
  try {
    return { body: JSON.parse(raw.toString('utf8') || '{}') ?? {}, raw }
  } catch {
    return { body: {}, raw }
  }
}

export function makeRequestId(): string {
  return Math.random().toString(36).slice(2, 11)
}

function isLoadOnlyResponse(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object') return false
  const r = obj as Record<string, unknown>
  return r.done === true && r.done_reason === 'load'
}

function rewriteModelField(result: unknown, requestedModel: string): unknown {
  if (!result || typeof result !== 'object') return result
  return { ...(result as Record<string, unknown>), model: requestedModel }
}

/** Ollama reports load_duration in nanoseconds; returns milliseconds, or 0 when absent. */
function extractLoadDurationMs(result: unknown): number {
  if (!result || typeof result !== 'object') return 0
  const ns = (result as Record<string, unknown>).load_duration
  if (typeof ns !== 'number' || !Number.isFinite(ns) || ns <= 0) return 0
  return Math.round(ns / 1e6)
}

/** Ollama reports eval_duration in nanoseconds; returns milliseconds, or 0 when absent/zero. */
function extractEvalDurationMs(result: unknown): number {
  if (!result || typeof result !== 'object') return 0
  const ns = (result as Record<string, unknown>).eval_duration
  if (typeof ns !== 'number' || !Number.isFinite(ns) || ns <= 0) return 0
  return Math.round(ns / 1e6)
}

function promptUsage(result: unknown): PromptUsage | undefined {
  if (!result || typeof result !== 'object') return
  const body = result as Record<string, unknown>
  const usage = body.usage as Record<string, unknown> | undefined
  const count = body.prompt_eval_count ?? usage?.prompt_tokens ?? usage?.input_tokens
  if (typeof count !== 'number' || !Number.isFinite(count) || count <= 0) return
  const details = (usage?.prompt_tokens_details ?? usage?.input_tokens_details) as Record<string, unknown> | undefined
  const cached = body.prompt_eval_cached_count ?? details?.cached_tokens
  const duration = body.prompt_eval_duration
  return {
    count,
    cached: typeof cached === 'number' && cached >= 0 ? cached : undefined,
    durationMs: typeof duration === 'number' && duration > 0 ? duration / 1e6 : undefined,
  }
}

/**
 * Output text delta carried by a stream chunk, for token estimation when the
 * upstream does not send eval stats (OpenAI-format SSE). Handles native
 * Ollama NDJSON, OpenAI chat SSE, and the Responses API delta events.
 * Reasoning text counts too — Ollama's eval_count includes it.
 */
function streamDeltaText(parsed: Record<string, unknown>): string {
  const msg = parsed.message as Record<string, unknown> | undefined
  if (msg && typeof msg.content === 'string' && msg.content) return msg.content
  if (msg && typeof (msg as Record<string, unknown>).thinking === 'string') {
    const thinking = (msg as Record<string, unknown>).thinking as string
    if (thinking) return thinking
  }
  if (typeof parsed.response === 'string' && parsed.response) return parsed.response
  if (typeof parsed.thinking === 'string') return parsed.thinking
  const choices = parsed.choices as Array<{ delta?: { content?: unknown; reasoning?: unknown; reasoning_content?: unknown } | null; text?: unknown }> | undefined
  const delta = choices?.[0]?.delta
  if (delta && typeof delta.content === 'string' && delta.content) return delta.content
  const reasoning = delta?.reasoning ?? delta?.reasoning_content
  if (typeof reasoning === 'string') return reasoning
  if (choices?.[0] && typeof choices[0].text === 'string' && choices[0].text) return choices[0].text
  if (parsed.type === 'content_block_delta') {
    const change = parsed.delta as { text?: string; thinking?: string }
    return change?.text ?? change?.thinking ?? ''
  }
  if ((parsed.type === 'response.output_text.delta' || parsed.type === 'response.reasoning_summary_text.delta') &&
      typeof parsed.delta === 'string') {
    return parsed.delta
  }
  return ''
}

/** Fire-and-forget cloud usage refresh; only triggers when the node is a cloud node. */
function maybeRefreshCloudUsage(apiKey: string): void {
  if (!apiKey) return
  cloudUsageStore.refresh().catch(() => { /* ignore — background refresh */ })
}

export function handleSelectionError(
  err: RouterError,
  res: Response,
  requestId: string,
  contextMessage: string,
  routeLogger: ReturnType<typeof createLogger>,
): boolean {
  if (err?.statusCode === 404 || err?.code === 'MODEL_NOT_FOUND') {
    routeLogger.warn({ requestId, err: err.message }, contextMessage)
    res.status(404).json({ error: err.message })
    return true
  }
  if (err?.code === 'MODEL_NOT_DECISION' || err?.code === 'CRITERIA_LIMIT') {
    routeLogger.warn({ requestId, err: err.message }, contextMessage)
    res.status(400).json({ error: err.message })
    return true
  }
  if (err?.code === 'MODEL_UNAVAILABLE') {
    routeLogger.warn({ requestId, err: err.message }, contextMessage)
    res.status(503).json({ error: err.message })
    return true
  }
  return false
}

function hasNoCandidates(
  candidates: RoutingCandidate[] | null,
): boolean {
  return !candidates || candidates.length === 0
}

function respondNoCandidates(
  requestId: string,
  taskType: string,
  res: Response,
  routeLogger: ReturnType<typeof createLogger>,
): void {
  routeLogger.warn({ requestId, taskType }, 'No suitable models available')
  res.status(503).json({ error: 'No suitable models available' })
}

export interface SelectCandidatesOptions {
  requestId: string
  reqBody: Record<string, unknown>
  taskType: string
  res: Response
  requestHistoryManager: RequestHistoryManager
  selectFn: (reqBody: Record<string, unknown>) => Promise<RoutingCandidate[] | null>
  selectionErrorMessage: string
  logger: ReturnType<typeof createLogger>
}

export async function selectCandidatesOrHandleError(
  opts: SelectCandidatesOptions,
): Promise<RoutingCandidate[] | null> {
  const { requestId, reqBody, taskType, res, requestHistoryManager, selectFn, selectionErrorMessage, logger: routeLogger } = opts
  try {
    const candidates = await selectFn(reqBody)
    if (hasNoCandidates(candidates)) {
      requestHistoryManager.finishRequest(requestId, {
        status: 'failed',
        responseStatus: 503,
        error: 'No suitable models available',
      })
      respondNoCandidates(requestId, taskType, res, routeLogger)
      return null
    }
    return candidates
  } catch (err) {
    const routerErr = err as RouterError
    const handled = handleSelectionError(routerErr, res, requestId, selectionErrorMessage, routeLogger)
    if (handled) {
      const isDecisionError = routerErr.code === 'MODEL_NOT_DECISION'
      const isUnavailable = routerErr.code === 'MODEL_UNAVAILABLE'
      const isCriteriaLimit = routerErr.code === 'CRITERIA_LIMIT'
      requestHistoryManager.finishRequest(requestId, {
        status: 'failed',
        responseStatus: isUnavailable ? 503 : isDecisionError || isCriteriaLimit ? 400 : 404,
        error: routerErr.message,
        failureCategory: isUnavailable ? 'capacity' : isCriteriaLimit ? 'invalid_request' : isDecisionError ? 'wrong_model_type' : 'model_not_found',
        retryHint: isUnavailable ? 'retry_later' : 'no_retry',
      })
      return null
    }
    throw err
  }
}

export function createAbortError(): Error {
  const err = new Error('Request aborted')
  err.name = 'AbortError'
  return err
}

export function isAbortError(err: RouterError | null | undefined): boolean {
  return (
    err?.name === 'AbortError' ||
    err?.code === 'ABORT_ERR' ||
    err?.code === 'ERR_ABORTED' ||
    err?.code === 'ECONNRESET' ||
    err?.code === 'ECONNABORTED'
  )
}

function bindAbortSignal(signal: AbortSignal | undefined, controller: AbortController): () => void {
  if (!signal) return () => {}
  if (signal.aborted) { controller.abort(); return () => {} }
  const onAbort = () => controller.abort()
  signal.addEventListener('abort', onAbort, { once: true })
  return () => signal.removeEventListener('abort', onAbort)
}

/** Upstream decision models reject oversized questions with a 400 that states
 *  their own cap, e.g. `question "next": criteria must contain 2–26 candidates`. */
export function parseCriteriaCap(message: string): number | null {
  const m = /criteria must contain 2[–—-]\s*(\d+)/.exec(message || '')
  return m ? Number(m[1]) : null
}

function upstreamErrorMessage(err: RouterError): string {
  const detail = err.upstreamDetail || err.message
  try {
    const body: unknown = JSON.parse(detail)
    if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') return body.error
  } catch { /* Upstream may return plain text. */ }
  return detail
}

function categorizeFailure(err: RouterError): { failureCategory: string; retryHint: string } {  const statusCode = typeof err?.statusCode === 'number' ? Number(err.statusCode) : 0
  if (isAbortError(err)) return { failureCategory: 'client_abort', retryHint: 'no_retry' }
  if (statusCode === 429 || statusCode === 503 || err?.message === 'Node busy')
    return { failureCategory: 'capacity', retryHint: 'retry_later' }
  if (err?.code === 'UND_ERR_HEADERS_TIMEOUT' || err?.code === 'UND_ERR_BODY_TIMEOUT' || err?.code === 'ETIMEDOUT')
    return { failureCategory: 'timeout', retryHint: 'switch_model' }
  if (err?.code === 'ECONNREFUSED' || err?.code === 'EAI_AGAIN' || err?.code === 'ENOTFOUND' || err?.code === 'ECONNRESET')
    return { failureCategory: 'network', retryHint: 'retry_later' }
  if (statusCode >= 500) return { failureCategory: 'upstream_error', retryHint: 'switch_model' }
  return { failureCategory: 'upstream_error', retryHint: 'retry_now' }
}

type FetchedImage = { base64: string; mediaType: string }

/** Fetches an http(s) image and returns its bytes as base64 — null on failure. */
async function fetchImageAsBase64(url: string): Promise<FetchedImage | null> {
  try {
    const { fetch } = await import('undici')
    const resp = await fetch(url, { headers: { 'User-Agent': 'ollama-router/1.0' } })
    if (!resp.ok) {
      logger.warn({ url, status: resp.status }, 'Image URL fetch returned non-2xx, passing through')
      return null
    }
    const contentType = resp.headers.get('content-type') ?? 'image/jpeg'
    const mediaType = contentType.split(';')[0].trim()
    const base64 = Buffer.from(await resp.arrayBuffer()).toString('base64')
    logger.debug({ url, bytes: base64.length, mediaType }, 'Resolved image URL to base64')
    return { base64, mediaType }
  } catch (err) {
    logger.warn({ url, err: (err as Error).message }, 'Failed to fetch image URL, passing through')
    return null
  }
}

/** Reads the image URL from a content part in either accepted form:
 *  OpenAI-standard `image_url: { url }` or the bare-string shorthand. */
function imageUrlOfPart(part: Record<string, unknown>): string | null {
  const raw = part.image_url
  if (typeof raw === 'string') return raw
  const url = (raw as { url?: unknown } | undefined)?.url
  return typeof url === 'string' ? url : null
}

async function resolveImageUrls(content: unknown[]): Promise<unknown[]> {
  return Promise.all(
    content.map(async (part) => {
      if (!part || typeof part !== 'object') return part
      const p = part as Record<string, unknown>
      if (p.type !== 'image_url' && p.type !== 'input_image') return part
      const url = imageUrlOfPart(p)
      if (!url) return part
      if (!url.startsWith('http://') && !url.startsWith('https://')) return part
      const fetched = await fetchImageAsBase64(url)
      if (!fetched) return part
      const dataUrl = `data:${fetched.mediaType};base64,${fetched.base64}`
      // Preserve the shape the client used — objects stay objects, strings stay strings.
      if (typeof p.image_url === 'string') return { ...p, image_url: dataUrl }
      return { ...p, image_url: { ...(p.image_url as Record<string, unknown>), url: dataUrl } }
    }),
  )
}

/** True when native image entries are not already raw base64 (data: prefix or
 *  http(s) URL) and thus need a payload rewrite before forwarding. */
function nativeImageEntriesNeedRewrite(entries: unknown[]): boolean {
  return entries.some(
    (entry) =>
      typeof entry === 'string' &&
      (entry.startsWith('data:') || /^https?:\/\//iu.test(entry)),
  )
}

/** Ollama native image arrays carry raw base64. Rewrite tolerated entry shapes
 *  into what Ollama actually accepts: strip `data:` prefixes, inline http(s)
 *  URLs. Non-string entries pass through untouched. */
async function normalizeNativeImages(images: unknown[]): Promise<unknown[]> {
  return Promise.all(
    images.map(async (entry) => {
      if (typeof entry !== 'string' || !entry) return entry
      if (/^https?:\/\//iu.test(entry)) {
        const fetched = await fetchImageAsBase64(entry)
        return fetched ? fetched.base64 : entry
      }
      if (entry.startsWith('data:')) {
        const marker = ';base64,'
        const idx = entry.indexOf(marker)
        return idx !== -1 ? entry.slice(idx + marker.length) : entry
      }
      return entry
    }),
  )
}

/** Native Ollama /api/chat only reads per-message images — a top-level
 *  `images` array is an unknown field and would be silently dropped upstream.
 *  Merges it into the last user message (never mutates the caller's messages). */
function mergeTopLevelImages(body: Record<string, unknown>): void {
  const images = body.images
  if (!Array.isArray(images) || images.length === 0) return
  const messages = Array.isArray(body.messages)
    ? [...(body.messages as Array<Record<string, unknown>>)]
    : []
  if (messages.length > 0) {
    let targetIndex = -1
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === 'user') {
        targetIndex = i
        break
      }
    }
    if (targetIndex === -1) targetIndex = Math.max(0, messages.length - 1)
    const target = messages[targetIndex] ?? {}
    messages[targetIndex] = {
      ...target,
      images: Array.isArray(target.images)
        ? [...(target.images as unknown[]), ...images]
        : [...images],
    }
    body.messages = messages
  }
  delete body.images
}

async function sanitizeMessages(
  body: Record<string, unknown>,
  endpoint: string,
): Promise<Record<string, unknown>> {
  // Native shapes: /api/chat ignores unknown top-level fields, so images must
  // ride inside a message; /api/generate takes top-level images but only as
  // raw base64. Other endpoints are forwarded untouched.
  if (endpoint === '/api/chat') {
    mergeTopLevelImages(body)
  } else if (endpoint === '/api/generate' && Array.isArray(body.images)) {
    body = { ...body, images: await normalizeNativeImages(body.images as unknown[]) }
  }
  if (!Array.isArray(body.messages)) return body
  const messages = await Promise.all(
    body.messages.map(async (msg: unknown) => {
      if (!msg || typeof msg !== 'object') return msg
      const m = msg as Record<string, unknown>
      let out = m
      if (m.content === null) out = { ...m, content: '' }
      if (Array.isArray(m.content)) out = { ...out, content: await resolveImageUrls(m.content) }
      if (endpoint === '/api/chat' && Array.isArray(m.images)) {
        out = { ...out, images: await normalizeNativeImages(m.images as unknown[]) }
      }
      return out
    }),
  )
  return { ...body, messages }
}

/** Returns true when the request body can be forwarded to the upstream node as
 *  raw bytes without re-serialization. Unsafe when the model field is changing,
 *  message content needs modification (null content or http(s) image parts that
 *  need fetching + base64 encoding), or native Ollama image fields need
 *  normalizing or merging into messages. */
function canForwardRaw(
  reqBody: Record<string, unknown>,
  modelName: string,
  endpoint: string,
): boolean {
  const model = reqBody.model
  if (model !== modelName) return false

  if (endpoint === '/api/chat' && Array.isArray(reqBody.images)) return false
  if (
    endpoint === '/api/generate' &&
    Array.isArray(reqBody.images) &&
    nativeImageEntriesNeedRewrite(reqBody.images as unknown[])
  ) {
    return false
  }

  const messages = reqBody.messages
  if (!Array.isArray(messages)) return true

  for (const msg of messages) {
    if (!msg || typeof msg !== 'object') continue
    const m = msg as Record<string, unknown>
    if (m.content === null) return false
    if (
      endpoint === '/api/chat' &&
      Array.isArray(m.images) &&
      nativeImageEntriesNeedRewrite(m.images as unknown[])
    ) {
      return false
    }
    if (!Array.isArray(m.content)) continue
    for (const part of m.content) {
      if (!part || typeof part !== 'object') continue
      const p = part as Record<string, unknown>
      if (p.type !== 'image_url' && p.type !== 'input_image') continue
      const url = imageUrlOfPart(p)
      if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
        return false
      }
    }
  }
  return true
}

function buildHeaders(apiKey: string): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`
  return headers
}

export function inferenceTimeout(res: Response): number {
  const settings: RouterSettingsStore | undefined = res.app?.locals.routerSettings
  return settings?.values.inferenceTimeout ?? INFERENCE_TIMEOUT
}

export async function forwardRequest(
  baseUrl: string,
  modelName: string,
  reqBody: Record<string, unknown>,
  endpoint: string,
  options: { signal?: AbortSignal; apiKey?: string; rawBody?: Buffer | null; timeout?: number } = {},
): Promise<unknown> {
  const useRaw = options.rawBody != null && canForwardRaw(reqBody, modelName, endpoint)
  const bodyPayload = useRaw
    ? options.rawBody!
    : JSON.stringify(await sanitizeMessages({ ...reqBody, model: modelName }, endpoint))

  const resp = await request(`${baseUrl}${endpoint}`, {
    method: 'POST',
    headers: buildHeaders(options.apiKey ?? ''),
    body: bodyPayload,
    headersTimeout: options.timeout ?? INFERENCE_TIMEOUT,
    bodyTimeout: options.timeout ?? INFERENCE_TIMEOUT,
    signal: options.signal,
  })
  if (resp.statusCode === 503) {
    await resp.body.dump()
    throw new Error('Node busy')
  }
  if (resp.statusCode < 200 || resp.statusCode >= 300) {
    let detail = ''
    try { detail = await resp.body.text() } catch { /* ignore */ }
    throw Object.assign(new Error(`HTTP ${resp.statusCode}${detail ? ': ' + detail : ''}`), { statusCode: resp.statusCode, upstreamDetail: detail }) as RouterError
  }
  return resp.body.json()
}

// Account for the exact native window we send, including a client's explicit
// num_ctx. Streaming and retry attempts must reserve the same projected size.
function prepareDispatch(
  discovery: DiscoveryManager, candidate: RoutingCandidate, body: Record<string, unknown>, endpoint: string,
) {
  const { nodeHost, modelName, plan } = candidate
  const outgoing = applyControls(body, endpoint, plan?.think, plan?.numCtx)
  const context = endpoint === '/api/chat' || endpoint === '/api/generate'
    ? (outgoing.options as { num_ctx?: unknown } | undefined)?.num_ctx : undefined
  discovery.noteModelDispatched(nodeHost, modelName, Date.now(), typeof context === 'number' ? context : undefined)
  return outgoing
}

export interface StreamingRequestOptions {
  requestId: string
  reqBody: Record<string, unknown>
  candidate: RoutingCandidate
  endpoint: string
  forwardContentType?: boolean
  sseTerminator?: boolean
  res: Response
  discoveryManager: DiscoveryManager
  loadManager: LoadManager
  requestHistoryManager: RequestHistoryManager
  signal?: AbortSignal
  /** Raw body bytes for forwarding without re-serialization. */
  rawBody?: Buffer | null
}

// OpenAI-compatible upstreams frame stream events as `data: {...}` (SSE);
// native Ollama streams are bare NDJSON lines. Strip the framing so the
// capture path can parse both wire formats.
function parseStreamLine(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const payload = trimmed.startsWith('data:') ? trimmed.slice(5).trim() : trimmed
  if (!payload || payload === '[DONE]') return null
  try {
    return JSON.parse(payload) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function handleStreamingRequest(
  opts: StreamingRequestOptions,
): Promise<void> {
  const {
    requestId,
    reqBody,
    candidate,
    endpoint,
    forwardContentType = false,
    sseTerminator = false,
    res,
    discoveryManager,
    loadManager,
    requestHistoryManager,
    signal,
  } = opts

  const { nodeHost, modelName } = candidate

  if (!nodeHost || !modelName) {
    logger.error({ requestId, endpoint }, 'Missing streaming candidate')
    requestHistoryManager.finishRequest(requestId, {
      status: 'failed',
      responseStatus: 503,
      error: 'No suitable models available',
    })
    res.status(503).json({ error: 'No suitable models available' })
    return
  }

  if (signal?.aborted) {
    requestHistoryManager.finishRequest(requestId, {
      status: 'aborted',
      responseStatus: 0,
      abortReason: 'client_disconnect',
      failureCategory: 'client_abort',
      retryHint: 'no_retry',
    })
    return
  }

  const abortController = new AbortController()
  const onClientClose = () => abortController.abort()
  const removeExternalAbortListener = bindAbortSignal(signal, abortController)
  res.once('close', onClientClose)

  try {
    if (signal?.aborted) {
      requestHistoryManager.finishRequest(requestId, {
        status: 'aborted',
        responseStatus: 0,
        abortReason: 'client_disconnect',
        failureCategory: 'client_abort',
        retryHint: 'no_retry',
        nodeHost,
        modelName,
      })
      return
    }

    try {
      loadManager.incrementLoad(nodeHost)
    } catch {
      logger.warn({ requestId, nodeHost }, 'Node capacity exceeded')
      requestHistoryManager.recordAttempt(requestId, { nodeHost, modelName, status: 'capacity' })
      requestHistoryManager.finishRequest(requestId, {
        status: 'failed',
        responseStatus: 429,
        error: 'Node at capacity',
        nodeHost,
        modelName,
      })
      res.status(429).json({ error: 'Node at capacity' })
      return
    }
    const outgoing = prepareDispatch(discoveryManager, candidate, reqBody, endpoint)
    const apiKey = discoveryManager.getCloudApiKey(nodeHost)
    const useRaw = outgoing === reqBody && opts.rawBody != null && canForwardRaw(reqBody, modelName, endpoint)
    const bodyPayload = useRaw
      ? opts.rawBody!
      : JSON.stringify(await sanitizeMessages({ ...outgoing, model: modelName }, endpoint))
    const startTime = Date.now()
    let modelLoadMs = 0
    // Streaming telemetry, from either wire format:
    // - native Ollama streams carry eval stats on the final NDJSON chunk
    // - Prefer SSE usage when present, otherwise estimate from text deltas
    let firstChunkMs = 0      // elapsed ms until first content-bearing chunk (TTFT)
    let prompt: PromptUsage | undefined
    let streamError: Error | undefined
    let streamEvalCount = 0
    let streamEvalDurMs = 0
    let contentChars = 0

    // Parse one raw line: forward it as-is, record timings/eval stats for
    // metrics, and rewrite the model field when the upstream renames it.
    const processStreamLine = (raw: string): { line: string; parsed: Record<string, unknown> | null } => {
      const trimmed = raw.trim()
      if (!trimmed) return { line: raw, parsed: null }
      try {
        let parsed = parseStreamLine(trimmed)
        if (!parsed) return { line: raw, parsed: null }
        if (parsed.error || parsed.type === 'error' || parsed.type === 'response.failed') {
          const error = parsed.error ?? (parsed.response as Record<string, unknown>)?.error
          const message = typeof error === 'string' ? error : (error as Record<string, unknown>)?.message
          streamError = new Error(typeof message === 'string' ? message : 'Upstream stream failed')
        }
        const deltaText = streamDeltaText(parsed)
        if (deltaText) {
          if (!firstChunkMs) firstChunkMs = Math.max(1, Date.now() - startTime)
          contentChars += deltaText.length
        }
        // Only inspect usage-bearing events, not every streamed token.
        if (parsed.done || parsed.usage || parsed.type === 'response.completed') {
          const stats = parsed.type === 'response.completed' ? parsed.response as Record<string, unknown> : parsed
          const usage = stats?.usage as Record<string, unknown> | undefined
          const tokens = stats?.eval_count ?? usage?.completion_tokens ?? usage?.output_tokens
          if (typeof tokens === 'number' && tokens > 0) streamEvalCount = tokens
          prompt = promptUsage(stats) ?? prompt
          modelLoadMs = extractLoadDurationMs(stats) || modelLoadMs
          streamEvalDurMs = extractEvalDurationMs(stats) || streamEvalDurMs
        }
        let line = raw
        if (modelName && parsed.model !== modelName) {
          parsed = { ...parsed, model: modelName }
          const encoded = JSON.stringify(parsed)
          line = trimmed.startsWith('data:') ? `data: ${encoded}` : encoded
        }
        return { line, parsed }
      } catch {
        return { line: raw, parsed: null }
      }
    }

    try {
      requestHistoryManager.recordAttempt(requestId, {
        nodeHost,
        modelName,
        status: 'waiting',
        attemptReason: 'first_try',
      })

      const resp = await request(`${nodeHost}${endpoint}`, {
        method: 'POST',
        headers: buildHeaders(apiKey),
        body: bodyPayload,
        headersTimeout: inferenceTimeout(res),
        bodyTimeout: inferenceTimeout(res),
        signal: abortController.signal,
      })

      if (resp.statusCode === 503) {
        await resp.body.dump()
        throw new Error('Node busy')
      }
      if (resp.statusCode < 200 || resp.statusCode >= 300) {
        let detail = ''
        try {
          detail = await resp.body.text()
        } catch {
          /* ignore */
        }
        throw Object.assign(
          new Error(`HTTP ${resp.statusCode}${detail ? ': ' + detail : ''}`),
          { statusCode: resp.statusCode },
        )
      }

      if (forwardContentType) {
        const ct = resp.headers['content-type']
        if (ct) res.setHeader('Content-Type', ct as string)
      } else {
        res.setHeader('Content-Type', 'application/x-ndjson')
      }
      res.setHeader('Cache-Control', 'no-cache')
      res.setHeader('X-Accel-Buffering', 'no')

      let lineBuffer = ''
      const captureTransform = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          lineBuffer += chunk.toString('utf-8')
          let nl = lineBuffer.indexOf('\n')
          const outputLines: string[] = []
          while (nl !== -1) {
            const line = lineBuffer.slice(0, nl)
            lineBuffer = lineBuffer.slice(nl + 1)
            const { line: processed, parsed } = processStreamLine(line)
            if (parsed) {
              requestHistoryManager.applyStreamingEvent(requestId, parsed)
            }
            outputLines.push(processed + '\n')
            nl = lineBuffer.indexOf('\n')
          }
          callback(null, outputLines.join(''))
        },
        flush(callback) {
          const trimmed = lineBuffer.trim()
          if (trimmed) {
            const { line: processed, parsed } = processStreamLine(lineBuffer)
            if (parsed) {
              requestHistoryManager.applyStreamingEvent(requestId, parsed)
            }
            callback(null, processed)
            return
          }
          callback(null, lineBuffer)
        },
      })
      await pipeline(resp.body, captureTransform, res)
      // An upstream may report a failure after it has sent HTTP 200. Forward
      // the entire stream but never learn throughput from a partial response.
      if (streamError) throw streamError

      const latency = Date.now() - startTime
      const ttftMs = firstChunkMs > 0 ? firstChunkMs : 0
      const tokensGenerated =
        streamEvalCount > 0
          ? streamEvalCount
          : contentChars > 0
            ? Math.round(contentChars / APPROX_CHARS_PER_TOKEN)
            : 0
      const decodeMs =
        streamEvalDurMs > 0
          ? streamEvalDurMs
          : tokensGenerated > 0 && ttftMs > 0
            ? Math.max(1, latency - ttftMs)
            : 0
      discoveryManager.updateModelMetrics(nodeHost, modelName, latency, tokensGenerated, endpoint, {
        ttftMs, plan: candidate.plan, prompt,
        loadMs: modelLoadMs,
        decodeMs,
      })
      requestHistoryManager.recordAttempt(requestId, { nodeHost, modelName, status: 'success', latency })
      requestHistoryManager.finishRequest(requestId, { status: 'success', responseStatus: 200, latency, nodeHost, modelName, tokensGenerated, tokensPrompt: prompt?.count, modelLoadMs })
      requestHistoryManager.finalizeStreamingResponse(requestId)
      maybeRefreshCloudUsage(apiKey)
      logger.info({ requestId, nodeHost, modelName, endpoint, latency }, 'Streaming request successful')
    } catch (err) {
      const typedErr = err as RouterError
      const clientDisconnected =
        isAbortError(typedErr) ||
        typedErr?.code === 'ERR_STREAM_DESTROYED' ||
        (res.destroyed && !res.writableFinished)
      const latency = Date.now() - startTime

      if (clientDisconnected) {
        const abortReason = signal?.aborted || res.destroyed ? 'client_disconnect' : 'upstream_abort'
        logger.info({ requestId, nodeHost, modelName, latency }, 'Client disconnected during streaming')
        requestHistoryManager.recordAttempt(requestId, { nodeHost, modelName, status: 'aborted', latency })
        requestHistoryManager.finishRequest(requestId, { status: 'aborted', responseStatus: 0, latency, abortReason, failureCategory: 'client_abort', retryHint: 'no_retry', nodeHost, modelName, modelLoadMs })
        return
      }

      discoveryManager.recordModelFailure(nodeHost, modelName, typedErr as NodeJS.ErrnoException)
      requestHistoryManager.recordAttempt(requestId, { nodeHost, modelName, status: 'failed', latency, error: typedErr.message })

      const { failureCategory, retryHint } = categorizeFailure(typedErr)
      const responseStatus = res.headersSent ? res.statusCode : 503
      logger.error({ requestId, nodeHost, modelName, endpoint, err: typedErr.message }, 'Streaming request failed')
      requestHistoryManager.finishRequest(requestId, { status: 'failed', responseStatus, latency, failureCategory, retryHint, nodeHost, modelName, error: typedErr.message, modelLoadMs })
      if (!res.headersSent) {
        res.status(503).json({ error: typedErr.message })
      } else if (!res.writableEnded) {
        if (sseTerminator) res.write('data: [DONE]\n\n')
        res.end()
      }
    } finally {
      loadManager.decrementLoad(nodeHost)
    }
  } finally {
    removeExternalAbortListener()
    res.off('close', onClientClose)
  }
}

export interface TryCandidatesOptions {
  requestId: string
  candidates: RoutingCandidate[]
  reqBody: Record<string, unknown>
  endpoint: string
  tokensFromResult: (result: unknown) => number
  responseContentFrom?: ((result: unknown) => unknown) | null
  successLog?: string
  failureLog?: string
  res: Response
  discoveryManager: DiscoveryManager
  loadManager: LoadManager
  requestHistoryManager: RequestHistoryManager
  signal?: AbortSignal
  /** Raw body bytes for forwarding without re-serialization. */
  rawBody?: Buffer | null
}

export async function tryCandidatesWithRetry(opts: TryCandidatesOptions): Promise<boolean> {
  const {
    requestId, candidates, reqBody, endpoint,
    tokensFromResult, responseContentFrom,
    successLog, failureLog,
    res, discoveryManager, loadManager, requestHistoryManager, signal, rawBody,
  } = opts

  let lastFailure: {
    responseStatus: number; error: string; failureCategory: string
    retryHint: string; nodeHost: string; modelName: string
    criteriaError?: string
  } | null = null

  if (signal?.aborted) {
    requestHistoryManager.finishRequest(requestId, { status: 'aborted', responseStatus: 0, abortReason: 'client_disconnect', failureCategory: 'client_abort', retryHint: 'no_retry' })
    return true
  }

  for (let index = 0; index < candidates.length; index += 1) {
    if (signal?.aborted) {
      requestHistoryManager.finishRequest(requestId, { status: 'aborted', responseStatus: 0, abortReason: 'client_disconnect', failureCategory: 'client_abort', retryHint: 'no_retry' })
      return true
    }
    const { nodeHost, modelName, plan } = candidates[index]

    try {
      loadManager.incrementLoad(nodeHost)
    } catch {
      requestHistoryManager.recordAttempt(requestId, { nodeHost, modelName, status: 'capacity', attemptReason: index === 0 ? 'first_try' : 'fallback_capacity' })
      lastFailure = { responseStatus: 429, error: 'Node at capacity', failureCategory: 'capacity', retryHint: 'retry_later', nodeHost, modelName }
      logger.debug({ requestId, nodeHost }, 'Node capacity exceeded, trying next')
      continue
    }
    const apiKey = discoveryManager.getCloudApiKey(nodeHost)
    const startTime = Date.now()

    try {
      requestHistoryManager.recordAttempt(requestId, { nodeHost, modelName, status: 'waiting', attemptReason: index === 0 ? 'first_try' : 'fallback_error' })

      const outgoing = prepareDispatch(discoveryManager, candidates[index], reqBody, endpoint)
      const options = { signal, apiKey, rawBody: outgoing === reqBody ? rawBody : null, timeout: inferenceTimeout(res) }
      let result = await forwardRequest(nodeHost, modelName, outgoing, endpoint, options)
      let modelLoadMs = extractLoadDurationMs(result)

      if (isLoadOnlyResponse(result)) {
        logger.info({ requestId, nodeHost, modelName }, 'Load-only response, retrying')
        requestHistoryManager.recordAttempt(requestId, { nodeHost, modelName, status: 'waiting', attemptReason: 'load_retry' })
        result = await forwardRequest(nodeHost, modelName, outgoing, endpoint, options)
        modelLoadMs = extractLoadDurationMs(result) || modelLoadMs
      }

      // Always rewrite to the actual routed model name, not the originally requested model
      result = rewriteModelField(result, modelName)

      const latency = Date.now() - startTime
      if (responseContentFrom) requestHistoryManager.updateResponseContent(requestId, responseContentFrom(result))
      const tokensGenerated = tokensFromResult(result)
      const prompt = promptUsage(result)
      discoveryManager.updateModelMetrics(nodeHost, modelName, latency, tokensGenerated, endpoint, {
        plan, prompt, loadMs: modelLoadMs,
        decodeMs: extractEvalDurationMs(result),
      })
      requestHistoryManager.recordAttempt(requestId, { nodeHost, modelName, status: 'success', latency })
      requestHistoryManager.finishRequest(requestId, { status: 'success', responseStatus: 200, latency, nodeHost, modelName, tokensGenerated, tokensPrompt: prompt?.count, modelLoadMs })
      maybeRefreshCloudUsage(apiKey)
      logger.info({ requestId, nodeHost, modelName, latency }, successLog ?? `${endpoint} successful`)
      res.json(result)
      return true
    } catch (err) {
      const typedErr = err as RouterError
      if (isAbortError(typedErr) || signal?.aborted) {
        const latency = Date.now() - startTime
        requestHistoryManager.recordAttempt(requestId, { nodeHost, modelName, status: 'aborted', latency, attemptReason: index === 0 ? 'first_try' : 'fallback_error' })
        requestHistoryManager.finishRequest(requestId, { status: 'aborted', responseStatus: 0, latency, abortReason: 'client_disconnect', failureCategory: 'client_abort', retryHint: 'no_retry', nodeHost, modelName })
        return true
      }
      const { failureCategory, retryHint } = categorizeFailure(typedErr)
      const responseStatus = typeof typedErr?.statusCode === 'number' ? typedErr.statusCode : 503
      const latency = Date.now() - startTime
      logger.warn({ requestId, nodeHost, modelName, err: typedErr.message }, failureLog ?? `${endpoint} failed, trying next`)
      discoveryManager.recordModelFailure(nodeHost, modelName, typedErr as NodeJS.ErrnoException)
      // The cap error is deterministic per (body, model) — recording it here
      // means the NEXT request of this size routes correctly on first try.
      const detail = endpoint === '/v1/systemone' ? upstreamErrorMessage(typedErr) : ''
      const learnedCap = endpoint === '/v1/systemone' ? parseCriteriaCap(typedErr.message) ?? parseCriteriaCap(detail) : null
      if (learnedCap) discoveryManager.setSystemoneCriteriaCap(nodeHost, modelName, learnedCap)
      requestHistoryManager.recordAttempt(requestId, { nodeHost, modelName, status: 'failed', latency, error: typedErr.message, attemptReason: index === 0 ? 'first_try' : 'fallback_error' })
      const criteriaError = responseStatus === 400 && learnedCap ? detail : undefined
      // Too many criteria is deterministic for this body — classify it like the router-side CRITERIA_LIMIT.
      lastFailure = criteriaError
        ? { responseStatus, error: typedErr.message, failureCategory: 'invalid_request', retryHint: 'no_retry', nodeHost, modelName, criteriaError }
        : { responseStatus, error: typedErr.message, failureCategory, retryHint, nodeHost, modelName }
    } finally {
      loadManager.decrementLoad(nodeHost)
    }
  }

  if (lastFailure) {
    requestHistoryManager.finishRequest(requestId, { status: 'failed', responseStatus: lastFailure.responseStatus, error: lastFailure.error, failureCategory: lastFailure.failureCategory, retryHint: lastFailure.retryHint, modelName: lastFailure.modelName, nodeHost: lastFailure.nodeHost })
    if (lastFailure.criteriaError && !res.headersSent) {
      res.status(400).json({ error: lastFailure.criteriaError })
      return true
    }
  }
  return false
}
