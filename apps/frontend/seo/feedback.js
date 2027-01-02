/**
 * Sends what is written in a page's feedback form (feedback.mts) to where the app's goes (src/app/feedbackSend.ts).
 * juanlab: JuanLab's Worker (ENKA_PROXY + feedback: a GitHub issue and Discord), not Stellar's server
 */
const SERVICE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
  ? 'http://127.0.0.1:8787/feedback'
  : 'https://juanlab-enka.gianni-nacu-4055.workers.dev/feedback'
const panel = document.getElementById('feedback')
const form = panel.querySelector('form')
const note = form.querySelector('[role="status"]')
const button = form.querySelector('.cta')
const words = button.textContent
let closing

/** With the fight its numbers are for, where there is one to choose */
function address() {
  const { pathname, searchParams } = new URL(location.href)
  const fight = [...document.querySelectorAll('.fights [aria-pressed="true"]')]
    .map(({ dataset: { mode, skill } }) => mode ?? skill)
    .join('-')
  if (fight) searchParams.set('fight', fight)
  return [pathname, searchParams].filter(String).join('?')
}

form.onsubmit = async (event) => {
  event.preventDefault()
  const { kind, message, contact } = Object.fromEntries(new FormData(form))
  note.textContent = ''
  button.textContent = form.dataset.sending
  button.disabled = true
  const { ok, status } = await fetch(SERVICE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind,
      message,
      contact,
      page: address(),
      site: location.host,
      // (juanlab: left empty, as in the app: a field only bots fill in)
      website: '',
    }),
  }).catch(() => ({}))
  button.textContent = words
  button.disabled = false
  if (!ok) {
    note.textContent = form.dataset[status === 429 ? 'limited' : 'error']
    return
  }
  panel.classList.add('sent')
  closing = setTimeout(() => panel.hidePopover(), 2400)
}
panel.ontoggle = ({ newState }) => {
  if (newState === 'open' || !panel.classList.contains('sent')) return
  clearTimeout(closing)
  panel.classList.remove('sent')
  form.reset()
}
for (const link of document.querySelectorAll('[href="#feedback"]'))
  link.onclick = (event) => {
    event.preventDefault()
    panel.showPopover()
  }
