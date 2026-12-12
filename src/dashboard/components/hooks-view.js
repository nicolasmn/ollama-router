import { LitElement, html, nothing } from 'lit'
import { repeat } from 'lit/directives/repeat.js'

async function request(path = '', method = 'GET', body) {
  const response = await fetch('/admin/hooks' + path, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  if (response.status === 204) return
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Could not update hooks.')
  return data
}

class HooksView extends LitElement {
  static properties = {
    data: { state: true }, draft: { state: true }, busy: { state: true }, message: { state: true },
    action: { state: true }, headers: { state: true }, error: { state: true },
  }

  createRenderRoot() { return this }
  connectedCallback() {
    super.connectedCallback()
    this.refresh()
    this.timer = setInterval(() => {
      if (!this.draft && !this.busy && !document.hidden) this.refresh()
    }, 4000)
  }
  disconnectedCallback() {
    super.disconnectedCallback()
    clearInterval(this.timer)
  }

  async refresh() {
    const version = this.version = (this.version || 0) + 1
    try {
      const data = await request()
      if (version === this.version) {
        this.data = data
        this.error = ''
      }
    } catch (error) {
      this.error = error.message
    }
  }

  async perform(work, message) {
    if (this.busy) return
    this.busy = true
    this.error = this.message = ''
    try {
      await work()
      this.draft = null
      this.message = message
      await this.refresh()
    } catch (error) {
      this.error = error.message
    } finally {
      this.busy = false
    }
  }

  edit(hook) {
    this.draft = hook ?? {
      enabled: true, events: ['model.added', 'model.removed'], models: [], nodes: [],
      source: 'all', timeout: 30, retries: 3, action: { type: 'script' },
    }
    this.message = this.error = ''
    this.action = this.draft.action.type
    this.headers = (this.draft.action.headerNames || []).map(name => ({ name }))
    this.updateComplete.then(() => this.querySelector('[name=name]')?.focus())
  }

  save(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const id = this.draft.id
    const action = { type: this.action }
    if (this.action === 'script') action.script = form.get('script')
    else {
      action.url = form.get('url').trim() || null
      for (const key of ['bearer', 'signingKey']) {
        action[key] = form.has('remove-' + key) ? '' : form.get(key) || null
      }
      action.headers = Object.fromEntries(form.getAll('headerName').map((name, i) =>
        [name.trim(), form.getAll('headerValue')[i] || null]))
    }
    const value = {
      name: form.get('name'), enabled: form.has('enabled'), startup: form.has('startup'),
      events: form.getAll('events'), source: form.get('source'), nodes: form.getAll('nodes'),
      models: form.get('models').split(',').map(s => s.trim()).filter(Boolean),
      timeout: Number(form.get('timeout')), retries: Number(form.get('retries')), action,
    }
    const sync = form.has('sync') && value.enabled
    this.perform(async () => {
      const saved = await request(id ? '/' + id : '', id ? 'PUT' : 'POST', value)
      if (sync) await request('/' + saved.id + '/manual', 'POST')
    }, sync ? 'Hook saved and synchronization queued.' : 'Hook saved.')
  }

  renderAction(hook) {
    const saved = hook.action
    if (this.action === 'script') return html`
      <label>Executable
        <select name="script" required>
          <option value="">Select a script</option>
          ${this.data.scripts.map(name => html`<option ?selected=${saved.script === name}>${name}</option>`)}
        </select>
      </label>
      <p>${this.data.scripts.length ? 'The script receives JSON on standard input.' :
        'Install an executable in HOOKS_DIR on the router host, then reopen this form.'}</p>`
    return html`
      <label>Webhook URL<input name="url" type="url" autocomplete="off" ?required=${!saved.origin}
        placeholder=${saved.origin ? saved.origin + ' · leave blank to keep saved URL' : 'https://…'}></label>
      <p>Allowed origins · ${this.data.origins.join(', ') || 'Set HOOKS_ALLOWED_ORIGINS on the router host.'}
        ${saved.origin ? 'Changing the URL clears previous credentials.' : ''}</p>
      ${[['bearer', 'Bearer token', saved.hasBearer], ['signingKey', 'HMAC-SHA256 signing key', saved.signed]].map(([key, label, set]) => html`
        <label>${label}<input type="password" name=${key} autocomplete="new-password"
          placeholder=${set ? '•••••• · leave blank to keep' : 'Optional'}></label>
        ${set ? html`<label class="hook-check"><input type="checkbox" name=${'remove-' + key}>Remove ${label.toLowerCase()}</label>` : nothing}`)}
      ${repeat(this.headers, header => header, header => html`<div class="hook-line">
        <label>Header<input name="headerName" .value=${header.name} required ?readonly=${!!header.name}></label>
        <label>Value<input name="headerValue" type="password" autocomplete="new-password"
          ?required=${!header.name} placeholder=${header.name ? '•••••• · keep' : ''}></label>
        <button type="button" class="settings-button" @click=${() => { this.headers = this.headers.filter(h => h !== header) }}>Remove</button>
      </div>`)}
      <button type="button" class="settings-button" @click=${() => { this.headers = [...this.headers, { name: '' }] }}>Add custom header</button>`
  }

  renderForm(hook) {
    const nodes = [...new Set([...this.data.nodes, ...hook.nodes])]
    return html`<form @submit=${this.save}>
      <fieldset class="hook-form" ?disabled=${this.busy}>
        <h4>${hook.id ? 'Edit hook' : 'New hook'}</h4>
        <label>Name<input name="name" .value=${hook.name || ''} maxlength="100" required placeholder="Sync model catalog"></label>
        <label class="hook-check"><input type="checkbox" name="enabled" ?checked=${hook.enabled}>Enabled</label>
        <div><h4>Events</h4><div class="hook-options">
          ${this.data.events.map(type => html`<label class="hook-check">
            <input name="events" type="checkbox" value=${type} ?checked=${hook.events.includes(type)}>${type}</label>`)}
        </div></div>
        <label>Model patterns<input name="models" .value=${hook.models.join(', ')} placeholder="All models or llama*, *:8b"></label>
        <label>Source<select name="source">
          ${['all','local','cloud'].map(source => html`<option value=${source} ?selected=${hook.source === source}>${source}</option>`)}
        </select></label>
        ${nodes.length ? html`<details><summary>Nodes · leave empty for all</summary>
          ${nodes.map(node => html`<label class="hook-check"><input type="checkbox" name="nodes" value=${node}
            ?checked=${hook.nodes.includes(node)}>${node}</label>`)}
        </details>` : nothing}
        <label>Action<select @change=${e => { this.action = e.target.value }}>
          <option value="script" ?selected=${this.action === 'script'}>Run script</option>
          <option value="webhook" ?selected=${this.action === 'webhook'}>Call webhook</option>
        </select></label>
        ${this.renderAction(hook)}
        <div class="hook-line">
          <label>Timeout (seconds)<input name="timeout" required type="number" min="1" max="3600" .value=${String(hook.timeout)}></label>
          <label>Retries<input name="retries" required type="number" min="0" max="10" .value=${String(hook.retries)}></label>
        </div>
        <label class="hook-check"><input type="checkbox" name="startup" ?checked=${hook.startup}>Run on startup</label>
        <label class="hook-check"><input type="checkbox" name="sync" ?disabled=${!this.data.ready}>Synchronize after saving if enabled</label>
        <p>Each delivery includes the full model inventory. ${hook.id ? 'Saving cancels pending executions.' : ''}</p>
        <div class="hook-line">
          <button type="button" class="settings-button" @click=${() => { this.draft = null; this.error = '' }}>Cancel</button>
          <button class="settings-button settings-primary">Save hook</button>
        </div>
      </fieldset>
    </form>`
  }

  renderHook(hook) {
    const path = '/' + hook.id
    const last = hook.runs[0]
    return html`<section class="hook-card">
      <div class="hook-line">
        <h4>${hook.name}</h4>
        <span class=${hook.enabled ? 'green' : 'muted'}>${hook.enabled ? 'Enabled' : 'Disabled'}</span>
        <span class=${last?.status === 'failed' ? 'red' : 'muted'}>${last?.status || 'Never run'}</span>
      </div>
      <p>${hook.action.script || hook.action.origin} · ${hook.events.join(', ')}</p>
      <div class="hook-line">
        <button class="settings-button" @click=${() => this.edit(hook)}>Edit</button>
        <button class="settings-button" @click=${() => this.perform(() => request(path + '/test', 'POST'), 'Test queued with a sample event.')}>Test</button>
        <button class="settings-button" ?disabled=${!hook.enabled}
          @click=${() => this.perform(() => request(path + '/manual', 'POST'), 'Synchronization queued.')}>Run now</button>
        <button class="settings-button" @click=${() => this.perform(() => request(path, 'PUT', {
          ...hook, enabled: !hook.enabled, runs: undefined, action: hook.enabled ? undefined : hook.action,
        }), hook.enabled ? 'Hook disabled.' : 'Hook enabled.') }>${hook.enabled ? 'Disable' : 'Enable'}</button>
        <button class="settings-button red" @click=${() => {
          if (confirm('Delete ' + hook.name + ' and its history?')) this.perform(() => request(path, 'DELETE'), 'Hook deleted.')
        }}>Delete</button>
      </div>
      <details><summary>Execution history · ${hook.runs.length}</summary>
        ${hook.runs.map(run => html`<div class="hook-run">
          <div class="hook-line"><strong>${run.status}</strong> ${new Date(run.timestamp).toLocaleString()} · ${run.trigger}
            ${run.status === 'failed' && hook.enabled ? html`<button class="settings-button"
              @click=${() => this.perform(() => request(path + '/retry', 'POST', { deliveryId: run.deliveryId }), 'Retry queued.')}>Retry</button>` : nothing}
          </div>
          <p>Attempts ${run.attempts} ${run.duration == null ? '' : ' · ' + run.duration + ' ms'} · ${run.deliveryId}</p>
          ${run.events.map(e => html`<p>${e.type} · ${e.model} · ${e.node}</p>`)}
          ${run.error ? html`<p class="red">${run.error}</p>` : nothing}
        </div>`)}
      </details>
    </section>`
  }

  render() {
    return html`
      ${!this.data ? nothing : this.draft ? this.renderForm(this.draft) : html`
        <fieldset ?disabled=${this.busy}>
          <div class="setting-row"><p>${this.data.ready ? this.data.hooks.length + ' configured' : 'Discovering models…'}</p>
            <button class="settings-button settings-primary" @click=${() => this.edit()}>Add hook</button></div>
          ${repeat(this.data.hooks, hook => hook.id, hook => this.renderHook(hook))}
        </fieldset>`}
      <p class="settings-feedback" role="status">${this.error || this.message || (!this.data ? 'Loading hooks…' : '')}</p>`
  }
}
customElements.define('hooks-view', HooksView)
