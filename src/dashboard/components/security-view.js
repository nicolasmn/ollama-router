import { LitElement, html, nothing } from 'lit'

export class SecurityView extends LitElement {
  static properties = {
    status: { state: true }, key: { state: true }, busy: { state: true }, feedback: { state: true },
  }

  createRenderRoot() { return this }
  connectedCallback() {
    super.connectedCallback()
    this.send()
  }

  async send(path = '', method = 'GET', body) {
    this.busy = true
    this.feedback = ''
    this.key = ''
    try {
      const response = await fetch('/admin/security' + path, {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      if (!path) this.status = data
      else if (path === '/key') {
        this.key = data.key
        this.status = { ...this.status, hasKey: !!data.key }
        if (!data.key) this.feedback = 'Key revoked.'
      } else location.reload()
    } catch (error) {
      this.feedback = error.message
    } finally {
      this.busy = false
    }
  }

  changePassword(event) {
    event.preventDefault()
    const { password, newPassword, confirmPassword } = event.currentTarget.elements
    if (newPassword.value !== confirmPassword.value) {
      this.feedback = 'The new passwords do not match.'
      return
    }
    this.send('/password', 'POST', { password: password.value, newPassword: newPassword.value })
  }

  render() {
    return html`
      <fieldset ?disabled=${this.busy || !this.status}>
        <div class="setting-row"><div class="setting-copy"><h4>Sessions</h4>
          <p>${this.status?.sessions ?? '…'} active · Revoking signs out all browsers, including this one.</p></div>
          <button class="settings-button" @click=${() => this.send('/sessions', 'DELETE')}>Revoke all</button>
        </div>
        <div class="setting-row"><div class="setting-copy"><h4>Administrator API key</h4>
          <p>Grants scripts full administrator access. Keep it private.</p></div>
          ${this.status?.hasKey
            ? html`<button class="settings-button" @click=${() => this.send('/key', 'DELETE')}>Revoke key</button>`
            : html`<button class="settings-button" @click=${() => this.send('/key', 'POST')}>Generate key</button>`}
        </div>
        ${this.key ? html`<div class="security-fields"><label>Copy this key now. It is shown only once.
          <input readonly .value=${this.key} @click=${e => e.target.select()}></label>
          <button class="settings-button" @click=${() => { this.key = '' }}>Done</button></div>` : nothing}
        <form class="security-fields" @submit=${this.changePassword}>
          <div class="setting-copy"><h4>Change password</h4><p>Changing your password signs out all browsers.</p></div>
          <input type="hidden" name="username" value="admin" autocomplete="username">
          <label>Current password<input name="password" type="password" required autocomplete="current-password"></label>
          <label>New password · 15–256 characters<input name="newPassword" type="password" required minlength="15" maxlength="256" autocomplete="new-password"></label>
          <label>Confirm password<input name="confirmPassword" type="password" required autocomplete="new-password"></label>
          <button class="settings-button settings-primary">Change password</button>
        </form>
      </fieldset>
      <p class="settings-feedback" role="status">${this.feedback}</p>`
  }
}
customElements.define('security-view', SecurityView)
