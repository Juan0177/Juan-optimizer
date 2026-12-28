// What the Usage and Errors pages are built from. Texts only ever go in as text: anyone can send the
// Worker an error with markup in it.

/** `el('div.box', { title }, 'text', el('b'))`; an `on…` prop is a listener */
export function el(tag, props = {}, ...children) {
  const [name, ...classes] = tag.split('.')
  const node = document.createElement(name)
  node.className = classes.join(' ')
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (key === 'style') Object.assign(node.style, value)
    else if (key === 'class') node.classList.add(...value.split(' '))
    else node.setAttribute(key, value)
  }
  node.append(...children.flat(3).filter((x) => x || x === 0))
  return node
}

export const $ = (id) => document.getElementById(id)

export const number = (n) => Math.round(n).toLocaleString('en')
export const percent = (part) =>
  part > 0 && part < 0.01
    ? '<1%'
    : `${(part * 100).toFixed(part > 0 && part < 0.1 ? 1 : 0)}%`
export function duration(seconds) {
  if (seconds === undefined) return '–'
  if (seconds < 10) return `${Math.round(seconds * 10) / 10} s`
  if (seconds < 60) return `${Math.round(seconds)} s`
  const minutes = Math.round(seconds / 60)
  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}
/** A day as the Worker names it (UTC): `28 Dec` */
export const dayName = (day, more = {}) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    ...{ day: 'numeric', month: 'short', timeZone: 'UTC' },
    ...more,
  })
export function ago(time) {
  const minutes = Math.floor((Date.now() - time) / 60_000)
  if (minutes < 1) return 'just now'
  return minutes < 60
    ? `${minutes} min ago`
    : `${Math.floor(minutes / 60)} h ago`
}

const named = (type) => {
  const names = new Intl.DisplayNames('en', { type })
  return (code) => {
    try {
      return names.of(code)
    } catch {
      return code
    }
  }
}
export const regionName = named('region')
export const languageName = named('language')
export const SITES = {
  released: 'stellaroptimizer.com',
  beta: 'Beta site',
  local: 'This machine',
}

const tip = el('div.tip', { role: 'tooltip' })
document.body.append(tip)
/** `lines`: [value, what it is, its series' color] */
export function showTip(title, lines, { x, y }) {
  tip.replaceChildren(
    el('div.tip-title', {}, title),
    ...lines.map(([value, label, color]) =>
      el(
        'div.tip-line',
        {},
        color && el('i', { style: { background: color } }),
        el('b', {}, value),
        el('span', {}, label)
      )
    )
  )
  tip.classList.add('on')
  const { offsetWidth: width, offsetHeight: height } = tip
  const left = Math.min(x + 14, innerWidth - width - 8)
  const above = y - height - 14
  tip.style.transform = `translate(${Math.max(8, left)}px, ${above < 8 ? y + 18 : above}px)`
}
export const hideTip = () => tip.classList.remove('on')

/** Shows a tooltip over a part of the page, or while it has the focus */
export function withTip(node, title, lines) {
  node.addEventListener('pointermove', (e) =>
    showTip(title, lines, { x: e.clientX, y: e.clientY })
  )
  node.addEventListener('pointerleave', hideTip)
  node.addEventListener('focus', () => {
    const { left, top } = node.getBoundingClientRect()
    showTip(title, lines, { x: left, y: top })
  })
  node.addEventListener('blur', hideTip)
  return node
}

/** A choice of a few, always in view */
export const segmented = (label, options, chosen, choose) =>
  el(
    'div.segmented',
    { role: 'group', 'aria-label': label },
    options.map(([value, text]) =>
      el(
        'button',
        {
          type: 'button',
          'aria-pressed': String(value === chosen),
          onclick: () => choose(value),
        },
        text
      )
    )
  )

export const select = (label, options, chosen, choose, more = {}) =>
  el(
    'select.btn',
    { 'aria-label': label, onchange: (e) => choose(e.target.value), ...more },
    options.map(([value, text]) =>
      el('option', { value, ...(value === chosen && { selected: '' }) }, text)
    )
  )

export function toast(text) {
  const node = $('toast')
  node.textContent = text
  node.classList.add('on')
  clearTimeout(node.timer)
  node.timer = setTimeout(() => node.classList.remove('on'), 1800)
}

/** Reads one of the viewer's own addresses */
export async function read(path, choices) {
  const answer = await fetch(`${path}?${new URLSearchParams(choices)}`)
  const found = await answer.json()
  return answer.ok ? found : { error: found.error }
}

/** What is chosen, in the page's address: it stays after a reload */
export const choicesFrom = (defaults) => ({
  ...defaults,
  ...Object.fromEntries(
    [...new URLSearchParams(location.search)].filter(([key]) => key in defaults)
  ),
})
export const keepChoices = (choices, defaults) => {
  const changed = Object.entries(choices).filter(
    ([key, value]) => value !== defaults[key]
  )
  const query = new URLSearchParams(changed).toString()
  history.replaceState(null, '', query ? `?${query}` : location.pathname)
}
