import { LitElement, html } from 'lit'

import {
  MAX_VISIBLE_REQUESTS,
  endpointLabel,
  fmt,
  formatAbortReason,
  formatFailureCategory,
  formatRetryHint,
  isCloudRequest,
  renderConversationThread,
  renderDecisionSummary,
  renderFlagBadges,
  renderRoutingRationale,
  renderScoreMatrix,
  requestInlineError,
  requestMetaItems,
  requestPreviewText,
  routeTarget,
  statusClass,
} from './dashboard-utils.js'

async function terminateRequest(requestId) {
  try {
    await fetch(`/admin/requests/${encodeURIComponent(requestId)}`, { method: 'DELETE' })
  } catch {
    // The next inventory broadcast supplies the authoritative request state.
  }
}

function requestSummaryBadges(requests = []) {
  const running = requests.filter((r) => r.status === 'running').length
  const waiting = requests.filter((r) => r.status === 'waiting').length
  const failed = requests.filter(
    (r) => r.status === 'failed' || r.status === 'rejected',
  ).length

  return html`
    <span class="badge b-blue">${requests.length} tracked</span>
    <span class="badge ${running > 0 ? 'b-yellow' : ''}">${running} running</span>
    <span class="badge ${waiting > 0 ? 'b-yellow' : ''}">${waiting} waiting</span>
    <span class="badge ${failed > 0 ? 'b-red' : ''}">${failed} failed</span>
  `
}

export class RequestPanel extends LitElement {
  static properties = {
    requests: { attribute: false },
    selectedRequestId: { attribute: false },
    drawerOpen: { type: Boolean },
    collapsed: { state: true },
    page: { state: true },
    pageSize: { type: Number },
    showPreviews: { type: Boolean },
  }

  constructor() {
    super()
    this.pageSize = MAX_VISIBLE_REQUESTS
    this.showPreviews = true
    this.requests = []
    this.selectedRequestId = null
    this.drawerOpen = false
    this.collapsed = false
    this.page = 0
  }

  createRenderRoot() {
    return this
  }

  handleSelect(requestId) {
    this.dispatchEvent(
      new CustomEvent('request-selected', {
        detail: { requestId },
        bubbles: true,
        composed: true,
      }),
    )
  }

  async handleTerminate(requestId, event) {
    event.stopPropagation()
    await terminateRequest(requestId)
  }

  toggleCollapsed() {
    this.collapsed = !this.collapsed
    if (!this.collapsed) this.page = 0
  }

  prevPage() { this.page = Math.max(0, this.page - 1) }
  nextPage(totalPages) { this.page = Math.min(totalPages - 1, this.page + 1) }

  renderRequestRow(request) {
    const isRunningOrWaiting = request.status === 'running' || request.status === 'waiting'
    const statusBadgeClass =
      request.status === 'success' ? 'b-green'
      : request.status === 'waiting' ? 'b-yellow'
      : request.status === 'running' ? 'b-blue'
      : 'b-red'
    const metaItems = requestMetaItems(request)
    const liveWaitMs =
      request.status === 'waiting'
        ? Math.max(0, Date.now() - (request.createdAt || Date.now()))
        : 0
    const isActive = this.drawerOpen && this.selectedRequestId === request.requestId
    const cloud = isCloudRequest(request)
    const inlineError = requestInlineError(request)

    return html`
      <div class="request-row ${isActive ? 'active' : ''}">
        <button
          class="request-row-main"
          type="button"
          @click=${() => this.handleSelect(request.requestId)}
        >
          <!-- Status dot -->
          <span class="request-status ${statusClass(request.status)}"></span>

          <!-- Main content -->
          <span class="request-main">
            <span class="request-topline">
              <span class="badge">${endpointLabel(request.endpointType)}</span>
              ${cloud ? html`<span class="badge b-blue" title="Routed to ollama.com cloud">☁ cloud</span>` : ''}
              <span class="request-route">${request.requestedModel || 'auto'}</span>
              <span class="mono request-target">→ ${routeTarget(request)}</span>
            </span>
            ${inlineError
              ? html`<span class="request-inline-error" title=${inlineError}>${
                  inlineError.length > 80 ? inlineError.slice(0, 79) + '…' : inlineError
                }</span>`
              : this.showPreviews ? html`<span class="request-preview">${requestPreviewText(request)}</span>` : ''}
            <span class="request-meta">
              ${metaItems.map((item, i) => html`
                ${i > 0 ? html`<span class="request-meta-dot"></span>` : ''}
                <span class="request-meta-item">${item}</span>
              `)}
            </span>
          </span>

          <!-- Side: badge + timing -->
          <span class="request-side">
            <span class="request-side-top">
              <span class="badge ${statusBadgeClass}">${fmt.status(request.status)}</span>
            </span>
            <span class="request-side-bottom">
              ${liveWaitMs > 0
                ? html`<span class="mono muted">waiting ${fmt.duration(liveWaitMs)}</span>`
                : ''}
              ${request.queueWaitMs > 0 && request.status !== 'waiting'
                ? html`<span class="mono muted">queue ${fmt.duration(request.queueWaitMs)}</span>`
                : ''}
              ${request.latency > 0
                ? html`<span class="mono muted">took ${fmt.duration(request.latency)}</span>`
                : ''}
              <span class="mono muted">${fmt.ago(request.finishedAt || request.createdAt)}</span>
            </span>
          </span>
        </button>

        ${isRunningOrWaiting
          ? html`
              <button
                class="request-terminate-btn"
                type="button"
                title="Terminate request"
                @click=${(e) => this.handleTerminate(request.requestId, e)}
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" stroke-width="2.5"
                  stroke-linecap="round" stroke-linejoin="round"
                  aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18"/>
                  <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            `
          : ''}
      </div>
    `
  }

  render() {
    const totalPages = Math.max(1, Math.ceil(this.requests.length / this.pageSize))
    if (this.page >= totalPages) this.page = totalPages - 1
    const start = this.page * this.pageSize
    const visibleRequests = this.requests.slice(start, start + this.pageSize)

    return html`
      <section class="requests-shell panel">
        <!--
          Panel head mirrors node-card header layout:
            row 1: [title .................. chevron]
            row 2: [badges                         ]
        -->
        <button
          class="panel-head panel-head--btn"
          type="button"
          @click=${this.toggleCollapsed}
        >
          <div class="panel-head-inner">
            <div class="panel-head-top">
              <span class="panel-title">Recent Requests</span>
              <span
                class="panel-collapse-icon"
                style="transform:rotate(${this.collapsed ? '-90deg' : '0deg'})"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" stroke-width="2"
                  stroke-linecap="round" stroke-linejoin="round"
                  aria-hidden="true">
                  <polyline points="6 9 12 15 18 9"/>
                </svg>
              </span>
            </div>
            <div class="panel-head-badges">
              ${requestSummaryBadges(this.requests)}
            </div>
          </div>
        </button>

        ${this.collapsed ? '' : html`
          <div class="request-list">
            ${visibleRequests.length
              ? visibleRequests.map((r) => this.renderRequestRow(r))
              : html`<div class="empty">No requests received yet.</div>`}
          </div>
          ${totalPages > 1 ? html`
            <div class="request-pager">
              <button class="pager-btn" type="button"
                ?disabled=${this.page === 0}
                @click=${() => this.prevPage()}>&#8249;</button>
              <span class="pager-label">${this.page + 1} / ${totalPages}</span>
              <button class="pager-btn" type="button"
                ?disabled=${this.page === totalPages - 1}
                @click=${() => this.nextPage(totalPages)}>&#8250;</button>
            </div>
          ` : ''}
        `}
      </section>
    `
  }
}

globalThis.customElements.define('request-panel', RequestPanel)

/** Virtual model aliases that are never real model names and should not be
 * shown as "not found" in the routing section even when the selected model
 * differs from the requested one. */
const VIRTUAL_MODEL_ALIASES = new Set(['auto', 'auto-fast', 'auto-think', 'auto-local'])

export class UnifiedRequestDrawer extends LitElement {
  static properties = {
    open: { type: Boolean },
    request: { attribute: false },
    expandedCandidates: { state: true },
  }

  constructor() {
    super()
    this.open = false
    this.request = null
    this.expandedCandidates = new Set()
  }

  // Re-run microlighter syntax highlighting after lit re-renders the
  // conversation thread (CSS Custom Highlights don't survive DOM updates).
  updated() {
    if (this.open && this.request) {
      this.dispatchEvent(
        new Event('syntax-highlight', { bubbles: true, composed: true }),
      )
    }
  }

  createRenderRoot() {
    return this
  }

  emitClose() {
    this.dispatchEvent(
      new CustomEvent('drawer-close', {
        bubbles: true,
        composed: true,
      }),
    )
  }

  async handleTerminate() {
    if (!this.request) return
    await terminateRequest(this.request.requestId)
  }

  candidateKey(modelName, nodeHost) {
    return `${modelName}@${nodeHost}`
  }

  toggleCandidate(key) {
    const next = new Set(this.expandedCandidates)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    this.expandedCandidates = next
  }

  selectedModelLabel() {
    if (!this.request) return '—'
    return (
      this.request.selectedModel ||
      this.request.candidates?.[0]?.modelName ||
      routeTarget(this.request)
    )
  }

  buildRoutingPath(candidates, attempts) {
    const usedAttempts = new Set()
    const rows = candidates.map((candidate) => {
      const idx = attempts.findIndex(
        (a, i) =>
          !usedAttempts.has(i) &&
          a.modelName === candidate.modelName &&
          a.nodeHost === candidate.nodeHost,
      )
      const attempt = idx !== -1 ? attempts[idx] : null
      if (idx !== -1) usedAttempts.add(idx)
      return { candidate, attempt }
    })
    const orphans = attempts
      .filter((_, i) => !usedAttempts.has(i))
      .map((attempt) => ({ candidate: null, attempt }))
    return [...rows, ...orphans]
  }

  selectedCandidate() {
    if (!this.request) return null
    const candidates = this.request.candidates || []
    const selectedModel = this.request.selectedModel
    const selectedNode = this.request.selectedNode
    if (!selectedModel) return candidates[0] ?? null
    return (
      candidates.find(
        (c) =>
          c.modelName === selectedModel &&
          (!selectedNode || c.nodeHost === selectedNode),
      ) ?? candidates[0] ?? null
    )
  }

  // ─── Candidate card ──────────────────────────────────────────────

  renderCandidateCard({ candidate, attempt }, isWinner) {
    const modelName     = candidate?.modelName ?? attempt?.modelName ?? '—'
    const nodeHost      = candidate?.nodeHost  ?? attempt?.nodeHost  ?? ''
    const score         = candidate?.score ?? null
    const requestStatus = this.request?.status
    const inProgress    = requestStatus === 'waiting' || requestStatus === 'running'

    // For the winner card while the request is still in-progress, always use
    // request.status so the badge stays in sync with the panel list. The
    // attempt status can lag behind (e.g. still 'waiting' when the request is
    // already 'running') because attempts are only updated on discrete events.
    // Once the request reaches a terminal state, fall back to attempt.status
    // for the precise per-attempt outcome.
    const status = isWinner && inProgress
      ? requestStatus
      : attempt?.status ?? (isWinner ? requestStatus ?? null : null)

    const key = this.candidateKey(modelName, nodeHost)

    const isOpen = this.expandedCandidates.has(key) ||
      (isWinner && !this.expandedCandidates.has(`__collapsed_${key}`))

    let badgeClass = 'b-muted'
    let badgeLabel = 'Skipped'
    if (isWinner) {
      if (status === 'success')        { badgeClass = 'b-green';  badgeLabel = 'Success' }
      else if (status === 'running')   { badgeClass = 'b-blue';   badgeLabel = 'Running' }
      else if (status === 'waiting')   { badgeClass = 'b-yellow'; badgeLabel = 'Waiting' }
      else if (status)                 { badgeClass = 'b-red';    badgeLabel = fmt.status(status) }
      else                             { badgeClass = 'b-blue';   badgeLabel = 'Selected' }
    } else if (status) {
      if (status === 'success')        { badgeClass = 'b-green';  badgeLabel = 'Success' }
      else if (status === 'capacity')  { badgeClass = 'b-yellow'; badgeLabel = 'Capacity' }
      else                             { badgeClass = 'b-red';    badgeLabel = fmt.status(status) }
    }

    const scoreDetail = candidate?.rationale
      ? renderRoutingRationale(candidate, this.request?.candidates?.[0])
      : score !== null
        ? html`<div class="cand-score-only">${score.toFixed(1)}</div>`
        : ''
    const gap = candidate?.rationale?.ranking
    const trailing = gap && gap.rank > 1 && gap.gap < 0
      ? html`<span class="rd-neg cand-gap" title="Deficit to the top-ranked candidate">−${Math.abs(gap.gap).toFixed(1)}</span>`
      : ''

    return html`
      <div class="cand-card ${isWinner ? 'winner' : ''} ${isOpen ? 'open' : ''}">
        <div class="cand-header"
          @click=${() => {
            if (isWinner && !this.expandedCandidates.has(key)) {
              this.expandedCandidates = new Set([...this.expandedCandidates, `__collapsed_${key}`])
            }
            this.toggleCandidate(key)
          }}
        >
          <div class="cand-line1">
            <span class="cand-model mono">${modelName}</span>
            <span class="badge ${badgeClass}">${badgeLabel}</span>
          </div>
          <div class="cand-line2">
            <span class="cand-ip">${nodeHost}</span>
            <div class="cand-meta">
              ${score !== null
                ? html`<span class="cand-score-label">score</span>
                       <span class="cand-score-val ${isWinner ? 'winner' : ''}">${score.toFixed(1)}</span>`
                : ''}
              ${trailing}
              <span class="cand-expand">▸</span>
            </div>
          </div>
        </div>
        <div class="cand-detail">
          ${scoreDetail}
        </div>
      </div>
    `
  }

  // A non-interactive card shown at the end of the list when the originally
  // requested model was not found and the request was rerouted.
  renderMissingModelCard(modelName) {
    return html`
      <div class="cand-card" style="opacity:0.6">
        <div class="cand-header" style="cursor:default">
          <div class="cand-line1">
            <span class="cand-model mono">${modelName}</span>
            <span class="badge b-red">Not found</span>
          </div>
          <div class="cand-line2">
            <span class="cand-ip muted">originally requested — rerouted to auto</span>
          </div>
        </div>
      </div>
    `
  }

  renderLatencyTimeline(r) {
    if (!r) return ''
    const total = r.latency || 0
    if (total <= 0) return ''
    const parts = []
    const queue = Math.max(0, r.queueWaitMs || 0)
    const load = Math.max(0, r.modelLoadMs || 0)
    const exec = Math.max(0, r.executionTimeMs || total - queue - load)
    let used = 0
    const add = (label, value, color) => {
      if (value <= 0 || total <= 0) return
      const pct = Math.max(2, (value / total) * 100) // minimum width
      parts.push({ label, value, pct, color })
    }
    add('Queue', queue, 'var(--accent)')
    add('Load', load, 'var(--warning, #f59e0b)')
    add('Exec', exec, 'var(--success, #10b981)')
    if (parts.length === 0) return ''
    return html`
      <div class="latency-timeline" title="Queue + Load + Exec = Total latency">
        ${parts.map(
          (p) => html`
            <div
              class="lt-seg"
              style="width:${p.pct}%;background:${p.color}"
              aria-label="${p.label} ${fmt.duration(p.value)}"
            ></div>
          `,
        )}
      </div>
      <div class="latency-legend">
        ${parts.map(
          (p) => html`
            <span class="lt-item"><span class="lt-dot" style="background:${p.color}"></span>${p.label} ${fmt.duration(p.value)}</span>
          `,
        )}
      </div>
    `
  }

  // ─── Routing section ──────────────────────────────────────────────

  renderRoutingSection() {
    if (!this.request) return ''
    const candidates = this.request.candidates || []
    const attempts   = this.request.attempts   || []
    if (!candidates.length && !attempts.length) return ''

    const rows = this.buildRoutingPath(candidates, attempts)
    const selectedModel  = this.request.selectedModel
    const selectedNode   = this.request.selectedNode
    const requestedModel = this.request.requestedModel
    const inProgress     = this.request.status === 'waiting' || this.request.status === 'running'
    // Only show the "not found" card for concrete model names, not virtual
    // aliases like "auto" which are expected to resolve to a different model.
    const wasRerouted = selectedModel && requestedModel &&
      selectedModel !== requestedModel &&
      !VIRTUAL_MODEL_ALIASES.has(requestedModel)

    return html`
      <div class="detail-section">
        <div class="section-title-row">
          <h3>Routing Decision</h3>
          ${rows.length > 1
            ? html`<span class="section-count">${rows.length} candidates</span>`
            : ''}
        </div>
        ${renderDecisionSummary(candidates)}
        ${renderScoreMatrix(candidates, candidates[0] ? this.candidateKey(candidates[0].modelName, candidates[0].nodeHost) : '')}
        <div class="candidate-list">
          ${rows.map(({ candidate, attempt }, rowIndex) => {
            const modelName = candidate?.modelName ?? attempt?.modelName
            const nodeHost  = candidate?.nodeHost  ?? attempt?.nodeHost
            // A candidate is the winner when its model+node matches selectedModel/selectedNode.
            // When selectedModel is not yet set (request still in-progress before
            // recordSelection fires), treat the first candidate as winner so the badge
            // correctly reflects the in-progress status instead of showing "Skipped".
            const isWinner = selectedModel
              ? modelName === selectedModel && (!selectedNode || nodeHost === selectedNode)
              : inProgress && rowIndex === 0
            return this.renderCandidateCard({ candidate, attempt }, isWinner)
          })}
          ${wasRerouted ? this.renderMissingModelCard(requestedModel) : ''}
        </div>
      </div>
    `
  }

  // ─── Execution (metadata) ─────────────────────────────────────────

  renderExecutionSection() {
    if (!this.request) return ''
    const r = this.request
    return html`
      <div class="detail-section">
        <h3>Execution</h3>
        <div class="metadata-compact">
          <div class="metadata-row">
            <div class="metadata-col">
              <div class="metadata-label">Latency</div>
              <div class="metadata-value">
                ${fmt.duration(r.latency)}
              </div>
              ${this.renderLatencyTimeline(r)}
            </div>
            <div class="metadata-col">
              <div class="metadata-label">Signals</div>
              <div class="metadata-value">
                ${renderFlagBadges(r.analysis || {})}
              </div>
            </div>
          </div>
          <div class="metadata-row">
            <div class="metadata-col">
              <div class="metadata-label">Tokens in</div>
              <div class="metadata-value">${r.tokensPrompt ?? '—'}</div>
            </div>
            <div class="metadata-col">
              <div class="metadata-label">Tokens out</div>
              <div class="metadata-value">${r.tokensGenerated ?? 0}</div>
            </div>
          </div>
          <div class="metadata-row">
            <div class="metadata-col">
              <div class="metadata-label">Input</div>
              <div class="metadata-value">${r.inputSummary || '—'}</div>
            </div>
            <div class="metadata-col">
              <div class="metadata-label">Stream</div>
              <div class="metadata-value">${r.stream ? 'Yes' : 'No'}</div>
            </div>
          </div>
          <div class="metadata-row span-all">
            <div class="metadata-col">
              <div class="metadata-label">Model load</div>
              <div class="metadata-value">
                ${r.modelLoadMs > 0 ? fmt.duration(r.modelLoadMs) : '—'}
                ${r.modelLoadMs > 0
                  ? html`<span class="muted">time to load model into memory</span>`
                  : ''}
              </div>
            </div>
          </div>
        </div>
      </div>
    `
  }

  // ─── Actionable insights ──────────────────────────────────────────

  renderActionableInsights() {
    if (!this.request) return ''
    const hasAbortReason      = Boolean(this.request.abortReason)
    const hasFailureCategory  = Boolean(this.request.failureCategory)
    const hasRetryHint        = Boolean(this.request.retryHint)
    if (!hasAbortReason && !hasFailureCategory && !hasRetryHint) return ''

    return html`
      <div class="detail-section">
        <h3>Insights</h3>
        <div class="detail-list">
          ${hasAbortReason
            ? html`<div class="detail-row">
                <div class="detail-row-main">
                  <div class="detail-row-title">Abort reason</div>
                  <div class="detail-row-sub">${formatAbortReason(this.request.abortReason)}</div>
                </div>
              </div>`
            : ''}
          ${hasFailureCategory
            ? html`<div class="detail-row">
                <div class="detail-row-main">
                  <div class="detail-row-title">Failure category</div>
                  <div class="detail-row-sub">${formatFailureCategory(this.request.failureCategory)}</div>
                </div>
              </div>`
            : ''}
          ${hasRetryHint
            ? html`<div class="detail-row">
                <div class="detail-row-main">
                  <div class="detail-row-title">Recommended action</div>
                  <div class="detail-row-sub">${formatRetryHint(this.request.retryHint)}</div>
                </div>
              </div>`
            : ''}
        </div>
      </div>
    `
  }

  // ─── Main render ──────────────────────────────────────────────────

  renderRequestDetails() {
    if (!this.request) {
      return html`<div class="empty">Select a request from the list.</div>`
    }

    return html`
      ${this.renderRoutingSection()}
      ${this.renderExecutionSection()}
      ${this.renderActionableInsights()}

      <div class="detail-section">
        <h3>Conversation</h3>
        <div class="conversation-scroll">
          ${renderConversationThread(this.request)}
        </div>
      </div>

      ${this.request.error
        ? html`
            <div class="detail-section error-section">
              <h3>Error</h3>
              <div class="preview-box error-box">${this.request.error}</div>
            </div>
          `
        : ''}
    `
  }

  render() {
    const isActive = this.request &&
      (this.request.status === 'running' || this.request.status === 'waiting')
    return html`
      <div
        class="drawer-shell ${this.open ? 'open' : ''}"
        aria-hidden=${this.open ? 'false' : 'true'}
      >
        <div class="drawer-backdrop" @click=${() => this.emitClose()}></div>
        <aside class="drawer">
          <div class="drawer-head">
            <div>
              <div class="drawer-title">Request Details</div>
              <div class="drawer-subtitle">
                ${this.request
                  ? `${endpointLabel(this.request.endpointType)} · ${this.request.requestId}`
                  : 'Select a request from the list.'}
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:0.5rem">
              ${isActive
                ? html`<button
                    class="drawer-terminate-btn"
                    type="button"
                    title="Terminate this request"
                    @click=${() => this.handleTerminate()}
                  >Terminate</button>`
                : ''}
              <button
                class="drawer-close"
                type="button"
                @click=${() => this.emitClose()}
              >✕</button>
            </div>
          </div>
          <div class="drawer-body">${this.renderRequestDetails()}</div>
        </aside>
      </div>
    `
  }
}

globalThis.customElements.define('unified-request-drawer', UnifiedRequestDrawer)
