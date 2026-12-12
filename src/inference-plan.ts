import type { LoadedModel, ModelInfo } from './models.js'
import type { AnalysisResult } from './request-analyzer.js'
import { effortBucket, thinkingValue, type Effort } from './reasoning.js'

type Size = 'short' | 'medium' | 'long'
interface Workload {
  promptTps?: number
  inputScale?: number
  cachedFraction?: number
  output: Partial<Record<Effort, number>>
}
export type Workloads = Partial<Record<Size, Workload>>

export interface InferencePlan {
  size: Size
  effort: Effort
  estimatedInput: number
  input: number
  output: number
  required: number
  loaded?: number
  numCtx?: number
  think?: string | boolean
  cold: boolean
}

export interface PromptUsage {
  count: number
  cached?: number
  durationMs?: number
}

export function ema(previous: number | undefined, sample: number): number {
  return previous === undefined ? sample : previous * 0.8 + sample * 0.2
}

// Three prompt sizes × four output budgets. Prompt speed is shared across
// efforts, decode speed and cold load cost across the entire node/model pair.
export function observeWorkload(model: ModelInfo, plan: InferencePlan, tokens: number, usage?: PromptUsage): void {
  if (!(tokens > 0) || !Number.isFinite(tokens)) return
  const workloads = model.workloads ??= {}
  const stats: Workload = workloads[plan.size] ??= { output: {} }
  stats.output[plan.effort] = ema(stats.output[plan.effort], tokens)
  if (!usage || !(usage.count > 0)) return
  const { count, cached, durationMs } = usage
  if (plan.estimatedInput >= 128) {
    // Truncated inputs must never teach us to use a smaller window.
    const ratio = Math.min(3, Math.max(1, count / plan.estimatedInput))
    stats.inputScale = ema(stats.inputScale, ratio)
  }
  if (!plan.cold && cached !== undefined && cached <= count) {
    stats.cachedFraction = ema(stats.cachedFraction, cached / count)
  }
  const uncached = count - (cached ?? 0)
  if (durationMs && durationMs > 0 && uncached > 0) {
    stats.promptTps = ema(stats.promptTps, uncached * 1000 / durationMs)
  }
}

export function planInference(
  model: ModelInfo, analysis: AnalysisResult, loaded: LoadedModel | undefined,
  cold: boolean, allocate: boolean,
): InferencePlan {
  const estimatedInput = analysis.estimatedInputTokens
  const size = estimatedInput < 2048 ? 'short' : estimatedInput < 16384 ? 'medium' : 'long'
  const stats = model.workloads?.[size]
  const effort = effortBucket(analysis.clientThinking) ?? analysis.effort ??
    (analysis.preferReasoning ? 'high' : analysis.preferFast ? 'minimal' : 'medium')
  // The learned character-to-token correction applies only to new text.
  const prior = analysis.contextTokens ?? 0
  const input = prior + Math.ceil((estimatedInput - prior) * (stats?.inputScale ?? 1))
  const typical = stats?.output[effort] ?? { minimal: 128, low: 256, medium: 512, high: 1024 }[effort]
  const output = Math.min(analysis.maxOutputTokens || Infinity, Math.ceil(typical))
  const reserve = analysis.maxOutputTokens || Math.max(1024, output)
  const max = model.profile.contextLength
  const target = Math.ceil(input * 1.25) + reserve
  // Give up the safety margin before giving up an otherwise usable window.
  const required = input + analysis.maxOutputTokens <= max ? Math.min(target, max) : target
  const plan: InferencePlan = {
    size, effort, estimatedInput, input, output, required, cold,
    think: thinkingValue(model.profile, analysis.effort),
    loaded: loaded?.contextLength,
  }
  // Only Ollama knows how a custom template expands or how many tokens
  // multimodal input takes. Preserve its window in either case.
  if (allocate && analysis.native && !analysis.customTemplate && analysis.explicitContext === undefined &&
      !analysis.needsVision && !analysis.needsAudio && input && max >= required && (!loaded || plan.loaded)) {
    const rounded = Math.min(max, 2 ** Math.ceil(Math.log2(Math.max(4096, required))))
    plan.numCtx = plan.loaded && plan.loaded >= required ? plan.loaded : rounded
  }
  // An explicit native window can also require a runner reload. Keep the
  // client's setting on the wire even when automatic sizing is disabled.
  const window = analysis.native && (analysis.explicitContext ?? plan.numCtx)
  if (window && window > 0 && plan.loaded && window !== plan.loaded) plan.cold = true
  return plan
}

export function predictDuration(model: ModelInfo, plan: InferencePlan, utilization: number, cloud: boolean) {
  const stats = model.workloads?.[plan.size]
  const params = model.profile.parameters || 8
  const load = plan.cold ? model.recentLoadMs || 1000 : 0
  const uncached = plan.input * (plan.cold ? 1 : 1 - (stats?.cachedFraction ?? 0))
  const prompt = stats?.promptTps
    ? uncached * 1000 / stats.promptTps
    : model.recentTtft ? Math.max(0, model.recentTtft - load) : (cloud ? 900 : 400 + 70 * params)
  const speed = model.recentTps || (cloud ? 60 : 150 / Math.sqrt(params))
  const execution = prompt + plan.output * 1000 / speed
  // Utilization approximates contention. The router has no upstream queue clock.
  return Math.round(load + execution * (1 + utilization))
}
