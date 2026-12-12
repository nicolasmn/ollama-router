import { LitElement, html, nothing } from 'lit'
import { live } from 'lit/directives/live.js'
import { defaultPreferences, preferencesKey } from './dashboard-preferences.js'

const sections = {
  routing: {
    title: 'Routing',
    description: 'Control how the router handles incoming requests.',
    icon: 'M4 6h9a4 4 0 0 1 4 4v8m-4-4 4 4 4-4M4 18h3a4 4 0 0 0 4-4V6',
    fields: [
      { key: 'maxConcurrentPerNode', label: 'Concurrent requests per node', help: 'Maximum simultaneous requests on each local node. Cloud nodes have no cap.', unit: 'requests' },
      { key: 'inferenceTimeout', label: 'Inference timeout', help: 'How long to wait for a response or the next chunk. Set to 0 to disable.', unit: 'seconds', scale: 1000, min: 0 },
      { key: 'adaptiveReasoning', label: 'Adaptive reasoning for auto', help: 'Estimate effort from up to 2,048 characters of the latest user request. While a local EmbeddingGemma model loads in the background, auto uses the built-in rules. Explicit settings take priority.', toggle: true },
      { key: 'decisionTimeout', label: 'Decision timeout', help: 'Use the built-in request analysis if EmbeddingGemma takes longer.', unit: 'ms' },
      { key: 'adaptiveContext', label: 'Adaptive context', help: 'Prefer a suitable loaded context. Local Ollama chat and generate requests can also adjust the window when the client leaves it unset.', toggle: true },
      { key: 'predictiveRouting', label: 'Route by predicted duration', help: 'Use estimated completion time in scoring. When off, virtual models still learn from requests and show estimates.', toggle: true },
      { key: 'fallbackToAuto', label: 'Automatic model fallback', help: 'Use auto routing when a requested model is unknown.', toggle: true },
    ],
  },
  discovery: {
    title: 'Discovery',
    description: 'Set how often the router checks nodes and searches the network.',
    icon: 'M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM7.8 7.8a6 6 0 0 0 0 8.4m8.4 0a6 6 0 0 0 0-8.4M5 5a10 10 0 0 0 0 14m14 0a10 10 0 0 0 0-14',
    fields: [
      { key: 'discoveryInterval', label: 'Node probe interval', help: 'Refresh health and model inventories for known nodes.', unit: 'seconds', scale: 1000 },
      { key: 'autoDiscover', label: 'Automatic network discovery', help: 'Scan the local network for Ollama nodes in the background.', toggle: true },
      { key: 'networkScanInterval', label: 'Initial scan interval', help: 'Time between automatic scans while looking for a remote node.', unit: 'seconds', scale: 1000 },
      { key: 'networkScanIntervalActive', label: 'Connected scan interval', help: 'Time between automatic scans once a remote node is known.', unit: 'seconds', scale: 1000 },
    ],
  },
  display: {
    title: 'Dashboard display',
    description: 'These preferences apply to this browser.',
    icon: 'M3 4h18v13H3zM12 17v4m-5 0h10',
    fields: [
      { key: 'requestsPerPage', label: 'Requests per page', help: 'Number of entries on each page of Recent Requests.', unit: 'requests', max: 100 },
      { key: 'showRequestPreviews', label: 'Request previews', help: 'Show the preview line below each request in the list.', toggle: true },
      { key: 'showOfflineNodes', label: 'Offline nodes', help: 'Include unreachable nodes in the dashboard inventory.', toggle: true },
    ],
  },
  installation: {
    title: 'Installation',
    description: 'These values come from the router’s startup configuration.',
    icon: 'M3 4h18v6H3zM3 14h18v6H3zM6 7h1m-1 10h1',
  },
}

function icon(path) {
  return html`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${path}></path></svg>`
}

export function renderSettingsNavigation(section, dirtySections) {
  const current = section != null && !Object.hasOwn(sections, section) ? 'routing' : section
  return html`<nav class="settings-nav" aria-label="Settings sections">
    ${Object.entries(sections).map(([id, item]) => html`<a href=${'#settings/' + id}
      aria-current=${current === id ? 'page' : nothing}>
      ${icon(item.icon)}<span>${item.title}</span>
      ${dirtySections.includes(id) ? html`<span class="settings-dirty" title="Unsaved changes" aria-label="Unsaved changes">•</span>` : nothing}
    </a>`)}
  </nav>`
}

export class SettingsView extends LitElement {
  static properties = {
    section: { attribute: false },
    preferences: { attribute: false },
    snapshot: { state: true },
    edits: { state: true },
    loading: { state: true },
    saving: { state: true },
    loadError: { state: true },
    feedback: { state: true },
    fieldErrors: { state: true },
  }

  constructor() {
    super()
    this.section = 'routing'
    this.preferences = defaultPreferences
    this.edits = {}
    this.feedback = {}
    this.fieldErrors = {}
  }

  createRenderRoot() { return this }

  connectedCallback() {
    super.connectedCallback()
    this.load()
  }

  async load() {
    if (this.loading || this.saving) return
    this.loading = true
    this.loadError = ''
    try {
      const response = await fetch('/admin/settings', { cache: 'no-store' })
      if (!response.ok) throw new Error(`Could not load router settings (HTTP ${response.status}).`)
      this.snapshot = await response.json()
    } catch (error) {
      this.loadError = error.message
    } finally {
      this.loading = false
    }
  }

  get dirtySections() {
    return Object.keys(sections).filter(id =>
      sections[id].fields?.some(field => Object.hasOwn(this.edits, field.key)))
  }

  updated(changed) {
    if (changed.has('edits')) {
      this.dispatchEvent(new CustomEvent('settings-draft-change', { detail: this.dirtySections }))
    }
  }

  get active() { return Object.hasOwn(sections, this.section) ? this.section : 'routing' }
  get values() { return this.active === 'display' ? this.preferences : this.snapshot?.values }
  get defaults() { return this.active === 'display' ? defaultPreferences : this.snapshot?.defaults }

  // Keep the text being edited intact, including a temporarily empty number input.
  rawValue(field, values) {
    return field.toggle ? values[field.key] : String(values[field.key] / (field.scale ?? 1))
  }

  edit(field, raw) {
    const edits = { ...this.edits }
    if (raw === this.rawValue(field, this.values)) delete edits[field.key]
    else edits[field.key] = raw
    this.edits = edits
    this.feedback = { ...this.feedback, [this.active]: '' }
  }

  checkField(input) {
    const message = input.validationMessage
    if (this.fieldErrors[input.name] !== message) {
      this.fieldErrors = { ...this.fieldErrors, [input.name]: message }
    }
  }

  resetDraft(useDefaults) {
    for (const field of sections[this.active].fields) {
      this.edit(field, this.rawValue(field, useDefaults ? this.defaults : this.values))
      this.fieldErrors = { ...this.fieldErrors, [field.key]: '' }
    }
  }

  async save(event) {
    event.preventDefault()
    if (this.saving) return
    const section = this.active
    const patch = {}
    for (const field of sections[section].fields) {
      if (!Object.hasOwn(this.edits, field.key)) continue
      const raw = this.edits[field.key]
      patch[field.key] = field.toggle ? raw : Math.round(Number(raw) * (field.scale ?? 1))
    }
    if (!Object.keys(patch).length) return
    this.saving = true
    try {
      if (section === 'display') {
        const updated = { ...this.preferences, ...patch }
        localStorage.setItem(preferencesKey, JSON.stringify(updated))
        this.dispatchEvent(new CustomEvent('preferences-saved', { detail: updated }))
      } else {
        const response = await fetch('/admin/settings', {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
        })
        if (!response.ok) {
          const body = await response.json().catch(() => ({}))
          throw new Error(body.error || `Could not save settings (HTTP ${response.status}).`)
        }
        this.snapshot = await response.json()
      }
      const remaining = { ...this.edits }
      for (const key of Object.keys(patch)) delete remaining[key]
      this.edits = remaining
      this.feedback = { ...this.feedback, [section]: 'Changes saved.' }
    } catch (error) {
      this.feedback = { ...this.feedback, [section]: section === 'display' ? 'Could not save preferences to browser storage.' : error.message }
    } finally {
      this.saving = false
    }
  }

  renderField(field) {
    const { key, label, help, toggle, unit, scale = 1, min = 1, max = 2147483647 } = field
    const raw = this.edits[key] ?? this.rawValue(field, this.values)
    const hint = `${key}-help`
    const error = this.fieldErrors[key]
    return html`<div class="setting-row">
      <div class="setting-copy"><label for=${key}>${label}</label><p id=${hint}>${help}</p></div>
      ${toggle ? html`<input class="setting-switch" id=${key} name=${key} type="checkbox"
        aria-describedby=${hint} .checked=${live(raw)} @input=${e => this.edit(field, e.target.checked)}>` :
        html`<div class="setting-number"><input type="number" id=${key} name=${key} .value=${live(raw)}
          required min=${min / scale} max=${max / scale} step=${1 / scale} aria-invalid=${error ? 'true' : 'false'}
          aria-describedby=${hint + ' ' + key + '-unit' + (error ? ' ' + key + '-error' : '')}
          @invalid=${e => this.checkField(e.target)} @blur=${e => this.checkField(e.target)}
          @input=${e => {
            this.edit(field, e.target.value)
            if (error) this.checkField(e.target)
          }}>
          <span id=${key + '-unit'}>${unit}</span>
          ${error ? html`<small id=${key + '-error'}>${error}</small>` : nothing}</div>`}
    </div>`
  }

  renderPanel(section) {
    if (this.active !== 'display' && (this.loading || this.loadError || !this.snapshot)) {
      return html`<div class="settings-placeholder" role="status">${this.loadError || 'Loading settings…'}
        ${this.loadError ? html`<button type="button" class="settings-button" @click=${this.load}>Retry</button>` : nothing}</div>`
    }
    if (this.active === 'installation') {
      const { port, configuredNodes, cloudConfigured } = this.snapshot.installation
      return html`<dl class="installation-list">
        <div><dt>Listening port</dt><dd>${port}</dd></div>
        <div><dt>Configured nodes</dt><dd>${configuredNodes}</dd></div>
        <div><dt>Ollama Cloud credentials</dt><dd>${cloudConfigured ? 'Configured' : 'Not configured'}</dd></div>
      </dl>`
    }
    const dirty = section.fields.some(field => Object.hasOwn(this.edits, field.key))
    const atDefaults = section.fields.every(field =>
      (this.edits[field.key] ?? this.rawValue(field, this.values)) === this.rawValue(field, this.defaults))
    return html`<form aria-labelledby="settings-panel-title" @submit=${this.save}>
      <fieldset ?disabled=${this.saving}><legend class="settings-sr-only">${section.title}</legend>
        ${section.fields.map(field => this.renderField(field))}
      </fieldset>
      <div class="settings-actions">
        <button type="button" class="settings-reset" ?disabled=${this.saving || atDefaults}
          @click=${() => this.resetDraft(true)}>Restore defaults</button>
        <button type="button" class="settings-button" ?disabled=${!dirty || this.saving}
          @click=${() => this.resetDraft(false)}>Discard</button>
        <button type="submit" class="settings-button settings-primary" ?disabled=${!dirty || this.saving}>
          ${this.saving ? 'Saving…' : 'Save changes'}</button>
      </div>
      <p class="settings-feedback" role="status">${this.feedback[this.active] || (dirty ? 'Unsaved changes' : '')}</p>
    </form>`
  }

  render() {
    const section = sections[this.active]
    return html`<div class="settings-wrap">
      <h2 class="settings-title">Settings</h2>
      <div class="settings-layout">
        ${renderSettingsNavigation(this.active, this.dirtySections)}
        <section class="panel settings-panel" aria-labelledby="settings-panel-title">
          <div class="settings-heading"><h3 id="settings-panel-title">${section.title}</h3><p>${section.description}</p></div>
          ${this.renderPanel(section)}
        </section>
      </div>
    </div>`
  }
}
customElements.define('settings-view', SettingsView)
