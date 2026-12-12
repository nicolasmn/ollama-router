const form = document.querySelector('form')
form.addEventListener('submit', async event => {
  event.preventDefault()
  const button = form.querySelector('button')
  const error = form.querySelector('[role=alert]')
  button.disabled = true
  error.textContent = ''
  try {
    const response = await fetch('/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: form.elements.password.value }),
    })
    if (response.ok) location.reload()
    else error.textContent = (await response.json()).error
  } catch {
    error.textContent = 'Could not sign in. Check your connection.'
  } finally {
    button.disabled = false
  }
})
