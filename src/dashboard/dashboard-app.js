import { LitElement, html, nothing } from 'lit'
import { repeat } from 'lit/directives/repeat.js'

import './components/node-card.js'
import './components/requests.js'
import './components/dashboard-navigation.js'
import { readPreferences, preferencesKey } from './components/dashboard-preferences.js'
import { fmt, latCls, summarizePayload } from './components/dashboard-utils.js'

class DashboardSummary extends LitElement {
  static properties = {
    summary: { attribute: false },
  }

  constructor() {
    super()
    this.summary = {
      online: 0,
      totalNodes: 0,
      totalModels: 0,
      totalReqs: 0,
      avgLat: 0,
      avgTps: 0,
    }
  }

  createRenderRoot() {
    return this
  }

  render() {
    return html`
      <div class="summary">
        <div class="stat">
          <div class="stat-label">Nodes Online</div>
          <div class="stat-val green">${this.summary.online || '—'}</div>
          <div class="stat-sub">of ${this.summary.totalNodes} configured</div>
        </div>
        <div class="stat">
          <div class="stat-label">Total Models</div>
          <div class="stat-val blue">${this.summary.totalModels || '—'}</div>
        </div>
        <div class="stat">
          <div class="stat-label">Active Requests</div>
          <div
            class="stat-val ${this.summary.totalReqs > 0 ? 'yellow' : 'blue'}"
          >
            ${this.summary.totalReqs || 0}
          </div>
        </div>
        <div class="stat">
          <div class="stat-label">Average Latency</div>
          <div
            class="stat-val ${this.summary.avgLat > 0
              ? latCls(this.summary.avgLat)
              : 'muted'}"
          >
            ${fmt.duration(this.summary.avgLat)}
          </div>
        </div>
        <div class="stat">
          <div class="stat-label">
            Average <abbr title="Tokens Per Second">TPS</abbr>
          </div>
          <div
            class="stat-val ${this.summary.avgTps > 0
              ? 'blue'
              : 'muted stat-val-empty'}"
          >
            ${fmt.tps(this.summary.avgTps)}
          </div>
        </div>
      </div>
    `
  }
}

globalThis.customElements.define('dashboard-summary', DashboardSummary)

const connectionLabels = {
  connected: 'Live',
  reconnecting: 'Reconnecting…',
  disconnected: 'Error',
  connecting: 'Connecting…',
}

export class RouterDashboard extends LitElement {
  static properties = {
    settingsSection: { state: true },
    dirtySettingsSections: { state: true },
    preferences: { state: true },
    wsState: { state: true },
    payload: { state: true },
    selectedRequestId: { state: true },
    drawerOpen: { state: true },
    scanInProgress: { state: true },
    rescanMessage: { state: true },
    _forceOverride: { state: true },
    _clearingOverride: { state: true },
  }

  constructor() {
    super()
    this.dirtySettingsSections = []
    this.preferences = readPreferences()
    this._navigate = () => {
      const [view, section = 'routing'] = location.hash.split('/')
      const openSettings = view === '#settings'
      if (openSettings && this.settingsSection == null) {
        this.closeDrawer()
        this.querySelector('settings-view')?.load()
      }
      this.settingsSection = openSettings ? section : null
      if (openSettings) this._visitedSettings = true
      document.title = `Ollama Router · ${openSettings ? 'Settings' : 'Dashboard'}`
    }
    this._syncPreferences = event => {
      if (event.key === preferencesKey || event.key === null) this.preferences = readPreferences()
    }
    this.wsState = 'connecting'
    this.payload = { timestamp: 0, nodes: {}, requests: [], scan: {}, cloudUsage: null }
    this.selectedRequestId = null
    this.drawerOpen = false
    this.scanInProgress = false
    this.rescanMessage = ''
    this._forceOverride = null  // { model, expiresAt } | null
    this._clearingOverride = false
    this.ws = null
    this.retryTimer = null
  }

  // Re-run microlighter syntax highlighting after lit re-renders
  // (CSS Custom Highlights don't survive DOM updates).
  updated() {
    this.dispatchEvent(
      new Event('syntax-highlight', { bubbles: true, composed: true }),
    )
  }

  createRenderRoot() {
    return this
  }

  connectedCallback() {
    super.connectedCallback()
    this._navigate()
    globalThis.addEventListener('hashchange', this._navigate)
    globalThis.addEventListener('storage', this._syncPreferences)
    this.connect()
    // Listen for force-model-set from node-card children (bubbled)
    this.addEventListener('force-model-set', (e) => {
      this._forceOverride = { model: e.detail.model, expiresAt: e.detail.expiresAt }
    })
    this.addEventListener('force-model-cleared', () => {
      this._forceOverride = null
    })
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    globalThis.removeEventListener('hashchange', this._navigate)
    globalThis.removeEventListener('storage', this._syncPreferences)
    if (this.retryTimer) clearTimeout(this.retryTimer)
    if (this.ws) this.ws.close()
  }

  connect() {
    const protocol = globalThis.location.protocol === 'https:' ? 'wss' : 'ws'
    this.ws = new globalThis.WebSocket(`${protocol}://${globalThis.location.host}/ws`)

    this.ws.onopen = () => { this.wsState = 'connected' }

    this.ws.onclose = () => {
      this.wsState = 'reconnecting'
      this.retryTimer = setTimeout(() => this.connect(), 3000)
    }

    this.ws.onerror = () => { this.wsState = 'disconnected' }

    this.ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data)
        if (message.type === 'inventory') {
          this.payload = message.data
          // Keep override banner in sync with server-side truth from WS payload
          this._forceOverride = message.data.forceOverride ?? null
          if (
            this.selectedRequestId &&
            !this.requests.some((request) => request.requestId === this.selectedRequestId)
          ) {
            this.selectedRequestId = null
            this.drawerOpen = false
          }
        }
      } catch {
        // Ignore malformed payloads from the socket.
      }
    }
  }

  get nodes() {
    return Object.values(this.payload.nodes || {})
  }

  get requests() {
    return this.payload.requests || []
  }

  get summary() {
    return summarizePayload(this.nodes)
  }

  get scanStatus() {
    const scan = this.payload.scan || {}
    if (!Number.isFinite(scan.lastScanAgo)) return 'Last scan unavailable'
    if (scan.lastScanAgo === -1) return 'Never scanned'
    return `Scanned ${this._formatTime(scan.lastScanAgo)} ago`
  }

  _formatTime(ms) {
    if (ms < 0) return 'never'
    if (ms < 1000) return 'now'
    const sec = Math.floor(ms / 1000)
    if (sec < 60) return `${sec}s`
    const min = Math.floor(sec / 60)
    if (min < 60) return `${min}m`
    const hr = Math.floor(min / 60)
    return `${hr}h`
  }

  get selectedRequest() {
    const base = this.requests.find(
      (request) => request.requestId === this.selectedRequestId,
    )
    if (!base) {
      this.#hydratedRequest = null
      return null
    }
    if (!base.hasMessages) return base
    // WS broadcasts omit messageList; the hydrated copy (fetched once plus a
    // light refresh while the drawer is open) carries the full thread.
    return this.#hydratedRequest
      && this.#hydratedRequest.requestId === base.requestId
      ? { ...base, ...this.#hydratedRequest }
      : base
  }

  #hydratedRequest = null
  #hydrateTimer = null

  openRequest(requestId) {
    this.selectedRequestId = requestId
    this.drawerOpen = true
    this.#scheduleHydration(0)
  }

  closeDrawer() {
    this.drawerOpen = false
    if (this.#hydrateTimer) {
      clearInterval(this.#hydrateTimer)
      this.#hydrateTimer = null
    }
  }

  async #scheduleHydration(delayMs = 0) {
    if (this.#hydrateTimer) {
      clearInterval(this.#hydrateTimer)
      this.#hydrateTimer = null
    }
    await this.#hydrateSelected()
    if (!this.drawerOpen) return
    // Keep the open drawer fresh (streaming captures, attempt updates). The
    // single-entry REST response is small compared to the full list.
    this.#hydrateTimer = setInterval(() => {
      if (!this.drawerOpen) return
      this.#hydrateSelected()
    }, 2000)
  }

  async #hydrateSelected() {
    const requestId = this.selectedRequestId
    if (!requestId) return
    try {
      const response = await fetch(
        `/admin/requests/${encodeURIComponent(requestId)}`,
        // Admin payloads are per-process state (routing decisions, message
        // threads) — never let the browser serve a stale 304 from its cache.
        { cache: 'no-store' },
      )
      if (!response.ok) return
      const detail = await response.json()
      if (detail?.requestId !== requestId) return
      if (requestId !== this.selectedRequestId) return
      this.#hydratedRequest = detail
      this.requestUpdate()
    } catch {
      // WS still delivers metadata; hydration is best-effort
    }
  }

  onRescanClick = async () => {
    if (this.scanInProgress) return
    this.scanInProgress = true
    this.rescanMessage = ''
    try {
      const response = await fetch('/admin/discovery/scan-now', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })
      if (!response.ok) throw new Error(`Scan failed: ${response.statusText}`)
      const result = await response.json()
      this.rescanMessage = `Scan complete: ${result.nodeCount} nodes found`
      setTimeout(() => { this.rescanMessage = '' }, 3000)
    } catch (err) {
      this.rescanMessage = `Scan error: ${err.message}`
      setTimeout(() => { this.rescanMessage = '' }, 5000)
    } finally {
      this.scanInProgress = false
    }
  }

  async _clearForceOverride() {
    if (this._clearingOverride) return
    this._clearingOverride = true
    try {
      await fetch('/admin/force-model', { method: 'DELETE' })
      this._forceOverride = null
    } catch {
      // WS will sync state on next tick anyway
    } finally {
      this._clearingOverride = false
    }
  }

  handleRequestSelected(event) {
    this.openRequest(event.detail.requestId)
  }

  _renderForceOverrideBanner() {
    if (!this._forceOverride) return ''
    const { model, expiresAt } = this._forceOverride
    const remainingMs = expiresAt - Date.now()
    const remainingMin = Math.floor(remainingMs / 1000 / 60)
    const ttlLabel = remainingMs <= 0
      ? 'expired'
      : remainingMin < 1
        ? '<1m'
        : `~${remainingMin}m`
    return html`
      <div class="force-override-banner">
        <span class="force-override-icon">▶</span>
        <span class="force-override-label">
          Next request forced to <strong>${model}</strong>
          <span class="force-override-ttl"> &mdash; expires in ${ttlLabel}</span>
        </span>
        <button
          class="force-override-cancel"
          ?disabled=${this._clearingOverride}
          @click=${this._clearForceOverride}
          title="Cancel forced model override"
        >✕ Cancel</button>
      </div>
    `
  }

  renderScanControls() {
    return html`
      <div class="scan-status">
        <span class="scan-text">${this.scanStatus}</span>
        <button type="button" class="rescan-btn ${this.scanInProgress ? 'scanning' : ''}"
          @click=${this.onRescanClick} ?disabled=${this.scanInProgress}
          title="Trigger immediate network scan">
          <span class="rescan-icon" aria-hidden="true">↻</span>
          <span class="rescan-label">${this.scanInProgress ? 'Scanning...' : 'Rescan'}</span>
        </button>
        ${this.rescanMessage ? html`<span class="rescan-message">${this.rescanMessage}</span>` : nothing}
      </div>`
  }

  render() {
    const connectionLabel = connectionLabels[this.wsState]
    const settingsOpen = this.settingsSection != null
    const visibleNodes = this.preferences.showOfflineNodes ? this.nodes : this.nodes.filter(node => node.reachable)
    const summary = this.summary
    const cloudUsage = this.payload.cloudUsage ?? null

    return html`
      <header>
        <div class="logo">
          <img
            class="logo-icon"
            src="/dashboard-assets/logo.svg"
            alt="Ollama Router"
            width="32"
            height="32"
          />
          <h1>Ollama Router</h1>
        </div>
        <dashboard-navigation
          .section=${this.settingsSection}
          .dirtySections=${this.dirtySettingsSections}
          .scanControls=${this.renderScanControls()}
        ></dashboard-navigation>
        <div class="ws-status" role="status" aria-label="Connection status" title=${connectionLabel}>
          <span class="dot ${this.wsState}" aria-hidden="true"></span>
          <span class="ws-status-label">${connectionLabel}</span>
        </div>
      </header>

      <main ?hidden=${settingsOpen}>
        ${this._renderForceOverrideBanner()}

        <dashboard-summary .summary=${summary}></dashboard-summary>

        <request-panel
          .requests=${this.requests}
          .pageSize=${this.preferences.requestsPerPage}
          .showPreviews=${this.preferences.showRequestPreviews}
          .selectedRequestId=${this.selectedRequestId}
          .drawerOpen=${this.drawerOpen}
          @request-selected=${this.handleRequestSelected}
        ></request-panel>

        <div class="nodes">
          ${visibleNodes.length
            ? repeat(visibleNodes, node => node.host,
                (node) =>
                  html`<node-card
                    .node=${node}
                    .forcedModel=${this._forceOverride?.model ?? null}
                    .cloudUsage=${node.cloud ? cloudUsage : null}
                  ></node-card>`,
              )
            : html`<div class="empty">${this.nodes.length ? 'Offline nodes are hidden by your display preferences.' : 'No nodes configured.'}</div>`}
        </div>

        <div class="footer">
          Last update:
          ${this.payload.timestamp
            ? new Date(this.payload.timestamp).toLocaleTimeString()
            : '—'}
        </div>
      </main>

      ${this._visitedSettings ? html`<main class="settings-main" ?hidden=${!settingsOpen}>
        <settings-view .section=${this.settingsSection ?? 'routing'} .preferences=${this.preferences}
          @settings-draft-change=${event => { this.dirtySettingsSections = event.detail }}
          @preferences-saved=${event => { this.preferences = event.detail }}></settings-view>
      </main>` : nothing}

      <unified-request-drawer
        .open=${this.drawerOpen}
        .request=${this.selectedRequest}
        @drawer-close=${this.closeDrawer}
      ></unified-request-drawer>
    `
  }
}

globalThis.customElements.define('router-dashboard', RouterDashboard)
