import { LitElement, html, nothing } from 'lit'
import { createRef, ref } from 'lit/directives/ref.js'
import { renderSettingsNavigation } from './settings-view.js'

class DashboardNavigation extends LitElement {
  static properties = {
    section: { attribute: false },
    dirtySections: { attribute: false },
    scanControls: { attribute: false },
    mobile: { state: true },
    expanded: { state: true },
  }

  layout = matchMedia('(max-width: 720px)')
  dialog = createRef()

  constructor() {
    super()
    this.dirtySections = []
    this.expanded = false
  }

  createRenderRoot() { return this }

  connectedCallback() {
    super.connectedCallback()
    this.mobile = this.layout.matches
    this.layout.addEventListener('change', this.onLayoutChange)
    window.addEventListener('hashchange', this.closeMenu)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    this.layout.removeEventListener('change', this.onLayoutChange)
    window.removeEventListener('hashchange', this.closeMenu)
    this.closeMenu()
  }

  onLayoutChange = async event => {
    const hadFocus = this.contains(document.activeElement)
    this.closeMenu()
    this.expanded = false
    this.mobile = event.matches
    await this.updateComplete
    if (hadFocus) this.querySelector('.menu-trigger, .header-nav [aria-current]')?.focus()
  }

  openMenu() {
    this.dialog.value.showModal()
    this.expanded = true
  }

  closeMenu = () => {
    this.dialog.value?.close()
  }

  onTouchStart(event) {
    this.startTouch = event.touches.length === 1 ? event.touches[0] : null
  }

  onTouchEnd(event) {
    const start = this.startTouch
    this.startTouch = null
    if (!start || event.touches.length) return
    const end = event.changedTouches[0]
    const distance = start.clientX - end.clientX
    if (distance > 60 && distance > Math.abs(start.clientY - end.clientY) * 2) {
      // Consume the swipe so lifting a finger cannot also activate a link.
      if (event.cancelable) event.preventDefault()
      this.closeMenu()
    }
  }

  async logout() {
    try {
      const response = await fetch('/admin/security/logout', { method: 'POST' })
      if (response.ok || response.status === 403) location.reload()
      else throw new Error()
    } catch {
      window.alert('Sign out failed. Please try again.')
    }
  }

  render() {
    const settingsOpen = this.section != null
    const primary = html`<nav class="header-nav" aria-label="Main navigation">
      <a class="nav-tab ${settingsOpen ? '' : 'active'}" href="#dashboard"
        aria-current=${settingsOpen ? nothing : 'page'}>Dashboard</a>
      <a class="nav-tab ${settingsOpen ? 'active' : ''}" href="#settings"
        aria-current=${settingsOpen ? 'page' : nothing}>Settings</a>
      <button class="nav-tab" @click=${this.logout}>Sign out</button>
    </nav>`
    if (!this.mobile) return html`${primary}${settingsOpen ? this.scanControls : nothing}`

    return html`
      <button type="button" class="menu-trigger menu-icon-button" aria-label="Open menu"
        aria-controls="mobile-menu" aria-haspopup="dialog" aria-expanded=${String(this.expanded)}
        @click=${this.openMenu}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
      </button>
      <dialog id="mobile-menu" class="mobile-menu" aria-labelledby="mobile-menu-title"
        ${ref(this.dialog)} @close=${() => { this.expanded = this.dialog.value?.open ?? false }}
        @click=${event => {
          if (event.target === event.currentTarget || event.target.closest('a[href]')) this.closeMenu()
        }}>
        <div class="menu-sheet" @touchstart=${this.onTouchStart} @touchend=${this.onTouchEnd}
          @touchcancel=${() => { this.startTouch = null }}>
          <div class="menu-heading">
            <h2 id="mobile-menu-title">Menu</h2>
            <button type="button" class="menu-icon-button" autofocus aria-label="Close menu" @click=${this.closeMenu}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
            </button>
          </div>
          ${primary}
          ${renderSettingsNavigation(this.section, this.dirtySections)}
          ${this.scanControls}
        </div>
      </dialog>`
  }
}

customElements.define('dashboard-navigation', DashboardNavigation)
