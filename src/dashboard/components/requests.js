import { LitElement, html } from 'lit'
import { repeat } from 'lit/directives/repeat.js'
import { icon } from './icons.js'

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
} from './dashboard-utils.js'

async function terminateRequest(requestId) {
  if (!globalThis.confirm('Terminate this request?')) return
  try {
    await fetch(`/admin/requests/${encodeURIComponent(requestId)}`, { method: 'DELETE' })
  } catch {
    // The next inventory broadcast supplies the authoritative request state.
  }
}

const filters = {
  All: () => true,
  Running: r => r.status === 'running',
  Waiting: r => r.status === 'waiting',
  Failed: r => r.status === 'failed' || r.status === 'rejected',
}

const endpoints = {
  audio: 'audio',
  embeddings: 'models',
  completions: 'text',
  systemone: 'activity',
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
    filter: { state: true },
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
    this.filter = 'All'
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

  setFilter(name) {
    this.filter = name
    this.collapsed = false
    this.page = 0
  }

  renderRequestRow(request) {
    const { status, requestId, endpointType, latency, queueWaitMs, createdAt, finishedAt } = request
    const active = status === 'running' || status === 'waiting'
    const tone = { success: 'green', waiting: 'yellow', running: 'blue' }[status] || 'red'
    const selected = this.drawerOpen && this.selectedRequestId === requestId
    const error = requestInlineError(request)
    const details = requestMetaItems(request)
    const target = routeTarget(request)
    const requested = request.requestedModel || 'auto'

    return html`
      <div class="request-row ${selected ? 'active' : ''}">
        <button class="request-row-main" type="button" aria-haspopup="dialog"
          @click=${() => this.handleSelect(requestId)}>
          <span class="endpoint">
            ${icon(endpoints[endpointType] || 'chat', 16)}
            ${endpointLabel(endpointType)}
          </span>
          <span class="request-route">
            ${target !== '—' && target !== requested
              ? html`<span class="muted">${requested}</span>${icon('arrow', 15)}`
              : ''}
            <span>${target === '—' ? requested : target}</span>
            ${isCloudRequest(request) ? html`<span class="cloud-note">${icon('cloud', 15)} Cloud</span>` : ''}
          </span>
          <span class="request-meta ${error ? 'red' : 'muted'}">
            ${error || html`
              ${details.map(item => html`<span>${item}</span>`)}
              ${this.showPreviews ? html`<span class="request-preview">${requestPreviewText(request)}</span>` : ''}
            `}
          </span>
          <span class="badge status-badge b-${tone}">${fmt.status(status)}</span>
          <span class="timing">
            ${status === 'waiting'
              ? html`<span>Waiting ${fmt.duration(Math.max(0, Date.now() - (createdAt || Date.now())))}</span>`
              : queueWaitMs > 0 ? html`<span>Queue ${fmt.duration(queueWaitMs)}</span>` : ''}
            ${latency > 0 ? html`<span>${icon('clock', 13)} ${fmt.duration(latency)}</span>` : ''}
            <span class="muted">${fmt.ago(finishedAt || createdAt)}</span>
          </span>
          ${active ? '' : html`<span class="request-open">${icon('right', 17)}</span>`}
        </button>
        ${active ? html`
          <button class="request-terminate-btn" type="button" title="Terminate request"
            aria-label="Terminate ${requested} request"
            @click=${() => terminateRequest(requestId)}>
            ${icon('close')}
          </button>` : ''}
      </div>
    `
  }

  renderEmpty() {
    if (this.filter !== 'All') return html`
      <div class="empty">
        <strong>No ${this.filter.toLowerCase()} requests</strong>
        <button @click=${() => this.setFilter('All')}>Show all requests</button>
      </div>
    `
    return html`
      <div class="empty requests-empty">
        <svg viewBox="0 0 220 68" width="220" height="68" fill="none" aria-hidden="true">
          <defs>
            <pattern id="grid" width="10" height="10" patternUnits="userSpaceOnUse">
              <circle cx="5" cy="5" r="1" fill="#8096a7" />
            </pattern>
            <linearGradient id="wave">
              <stop stop-color="currentColor" stop-opacity="0" />
              <stop offset=".42" stop-color="currentColor" />
              <stop offset=".58" stop-color="currentColor" />
              <stop offset="1" stop-color="currentColor" stop-opacity="0" />
            </linearGradient>
          </defs>
          <rect width="220" height="68" fill="url(#grid)" opacity=".25" />
          <path d="M0 35H70l6-9 10 18 15-35 15 50 12-36 8 19 6-7H220"
            stroke="url(#wave)" stroke-width="2.5" stroke-linejoin="round" />
        </svg>
        <strong>No requests yet</strong>
        <p>Requests will appear here as the router receives them.</p>
      </div>
    `
  }

  willUpdate(changed) {
    if (changed.has('requests') || changed.has('pageSize')) {
      const count = this.requests.filter(filters[this.filter]).length
      this.page = Math.min(this.page, Math.max(0, Math.ceil(count / this.pageSize) - 1))
    }
  }

  render() {
    const requests = this.requests.filter(filters[this.filter])
    const totalPages = Math.max(1, Math.ceil(requests.length / this.pageSize))
    const start = this.page * this.pageSize
    const visible = requests.slice(start, start + this.pageSize)

    return html`
      <section class="requests-shell panel" aria-labelledby="request-title">
        <div class="requests-head">
          <h2 id="request-title">
            <button type="button" aria-expanded=${!this.collapsed}
              @click=${() => { this.collapsed = !this.collapsed }}>
              ${icon('history', 20)} Recent requests ${icon('down', 17)}
            </button>
          </h2>
          <div class="request-filters" role="group" aria-label="Filter requests by status">
            ${Object.entries(filters).map(([name, matches]) => html`
              <button type="button" aria-pressed=${name === this.filter}
                @click=${() => this.setFilter(name)}>
                ${name} <span>${this.requests.filter(matches).length}</span>
              </button>`)}
          </div>
        </div>
        ${this.collapsed ? '' : html`
          <div class="request-list">
            ${visible.length ? repeat(visible, r => r.requestId, r => this.renderRequestRow(r)) : this.renderEmpty()}
          </div>
          ${totalPages > 1 ? html`
            <div class="request-pager">
              <span>${start + 1}–${start + visible.length} of ${requests.length}</span>
              <button type="button" aria-label="Previous page"
                ?disabled=${this.page === 0} @click=${() => this.page--}>${icon('left')}</button>
              <span aria-live="polite">Page ${this.page + 1} of ${totalPages}</span>
              <button type="button" aria-label="Next page"
                ?disabled=${this.page === totalPages - 1} @click=${() => this.page++}>${icon('right')}</button>
            </div>` : ''}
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

// Keep vertical panning and zoom native. Take over only after a deliberate
// horizontal move so ordinary taps still reach buttons inside the dialog.
function enableSwipeDismiss(dialog) {
  let start
  let motion

  function reset() {
    start = null
    dialog.style.translate = ''
  }

  dialog.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' || motion) return
    if (!event.isPrimary) return reset()
    if (event.button !== 0 || event.target.closest('audio')) return
    if (event.clientX < dialog.getBoundingClientRect().left) return

    const scroller = event.target.closest('.rd-matrix-wrap, .msg-code-block code, .msg-tool-call-args')
    if (scroller && scroller.scrollWidth > scroller.clientWidth) return
    start = { id: event.pointerId, x: event.clientX, y: event.clientY }
  })

  dialog.addEventListener('pointermove', event => {
    if (start?.id !== event.pointerId) return
    const dx = event.clientX - start.x
    const dy = Math.abs(event.clientY - start.y)
    if (!start.dragging) {
      if (Math.max(Math.abs(dx), dy) < 10) return
      if (dx < dy * 1.5 || dx <= 0) return reset()
      dialog.setPointerCapture(event.pointerId)
      start.dragging = true
    }
    dialog.style.translate = `${Math.max(0, dx)}px`
  })

  dialog.addEventListener('pointerup', event => {
    if (start?.id !== event.pointerId) return
    if (!start.dragging) return reset()
    const dx = event.clientX - start.x
    const dy = Math.abs(event.clientY - start.y)
    const dismiss = dx >= 72 && dx > dy * 1.5
    const from = dialog.style.translate
    reset()
    if (globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (dismiss) dialog.close()
      return
    }

    motion = dialog.animate(
      [{ translate: from }, { translate: dismiss ? '100%' : '0px' }],
      { duration: 160, easing: 'ease-out', fill: 'forwards' },
    )
    motion.onfinish = () => {
      if (dismiss) dialog.close()
      motion.cancel()
      motion = null
    }
  })

  dialog.addEventListener('pointercancel', reset)
  dialog.addEventListener('lostpointercapture', event => {
    if (event.target === dialog) reset()
  })
  dialog.addEventListener('close', () => {
    motion?.cancel()
    motion = null
    reset()
  })
}

export class UnifiedRequestDrawer extends LitElement {
  static properties = {
    open: { type: Boolean },
    request: { attribute: false },
    toggledCandidates: { state: true },
    conversation: { state: true },
  }

  constructor() {
    super()
    this.open = false
    this.request = null
    this.toggledCandidates = new Set()
    this.conversation = false
  }

  willUpdate(changed) {
    if (changed.has('open') && this.open) {
      this.toggledCandidates = new Set()
      this.conversation = false
    }
  }

  updated(changed) {
    if (changed.has('open')) {
      const dialog = this.querySelector('dialog')
      if (this.open) dialog.showModal()
      else dialog.close()
    }

    // The full thread may arrive after the user switches views. Only
    // jump on entry or first delivery, never on a routine live refresh.
    const firstMessages = this.conversation && changed.has('request') &&
      !changed.get('request')?.messageList?.length && this.request?.messageList?.length
    if (this.open && (changed.has('open') || changed.has('conversation') || firstMessages)) {
      const body = this.querySelector('.drawer-body')
      body.scrollTop = this.conversation ? body.scrollHeight : 0
    }

    if (this.open && this.request && this.conversation) {
      this.dispatchEvent(
        new Event('syntax-highlight', { bubbles: true, composed: true }),
      )
    }
  }

  createRenderRoot() {
    return this
  }

  firstUpdated() {
    const dialog = this.querySelector('dialog')
    enableSwipeDismiss(dialog)
    if ('closedBy' in dialog) return
    // Keep backdrop dismissal in browsers without closedby. A drag that
    // starts in the drawer (e.g. selecting text) should leave it open.
    const outside = event => event.clientX < dialog.getBoundingClientRect().left
    let pressedOutside = false
    dialog.addEventListener('pointerdown', event => { pressedOutside = outside(event) })
    dialog.addEventListener('pointerup', event => {
      if (pressedOutside && outside(event)) dialog.close()
    })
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
    const next = new Set(this.toggledCandidates)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    this.toggledCandidates = next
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

    const expandable = Boolean(candidate?.rationale?.factors?.length)
    const isOpen = expandable && isWinner !== this.toggledCandidates.has(key)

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

    const gap = candidate?.rationale?.ranking
    const trailing = gap && gap.rank > 1 && gap.gap < 0
      ? html`<span class="rd-neg cand-gap" title="Deficit to the top-ranked candidate">−${Math.abs(gap.gap).toFixed(1)}</span>`
      : ''

    return html`
      <div class="cand-card ${isWinner ? 'winner' : ''} ${isOpen ? 'open' : ''}">
        <button type="button" class="cand-header" ?disabled=${!expandable}
          aria-expanded=${isOpen}
          @click=${() => this.toggleCandidate(key)}>
          <span class="cand-line1">
            <span class="cand-model mono">${modelName}</span>
            <span class="badge ${badgeClass}">${badgeLabel}</span>
          </span>
          <span class="cand-line2">
            <span class="cand-ip">${nodeHost}</span>
            <span class="cand-meta">
              ${score !== null
                ? html`<span class="cand-score-label">score</span>
                       <span class="cand-score-val ${isWinner ? 'winner' : ''}">${score.toFixed(1)}</span>`
                : ''}
              ${trailing}
              ${expandable ? html`<span class="cand-expand">${icon('right', 16)}</span>` : ''}
            </span>
          </span>
        </button>
        <div class="cand-detail">
          ${isOpen ? renderRoutingRationale(candidate, this.request?.candidates?.[0]) : ''}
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
          <h2>Routing Decision</h2>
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
        <h2>Execution</h2>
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
              ${r.promptChars > 0 ? html`<span class="muted">${r.promptChars} chars</span>` : ''}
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
        <h2>Insights</h2>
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

    if (this.conversation) {
      return html`<div class="conversation-scroll">${renderConversationThread(this.request)}</div>`
    }

    return html`
      ${this.renderRoutingSection()}
      ${this.renderExecutionSection()}
      ${this.renderActionableInsights()}

      ${this.request.error
        ? html`
            <div class="detail-section error-section">
              <h2>Error</h2>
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
      <dialog class="drawer" aria-labelledby="drawer-title" closedby="any"
        @close=${this.emitClose}>
          <div class="drawer-head">
            <div>
              <h1 id="drawer-title" class="drawer-title">Request details</h1>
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
                autofocus
                aria-label="Close request details"
                @click=${e => e.currentTarget.closest('dialog').close()}
              >${icon('close', 20)}</button>
            </div>
          </div>
          <div class="drawer-switch" role="group" aria-label="Request view">
            <button aria-pressed=${!this.conversation} @click=${() => { this.conversation = false }}>
              ${icon('activity', 16)} Details
            </button>
            <button aria-pressed=${this.conversation} @click=${() => { this.conversation = true }}>
              ${icon('chat', 16)} Conversation
            </button>
          </div>
          <div class="drawer-body">${this.open ? this.renderRequestDetails() : ''}</div>
      </dialog>
    `
  }
}

globalThis.customElements.define('unified-request-drawer', UnifiedRequestDrawer)
