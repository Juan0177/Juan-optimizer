// What the viewer's pages are built from. Texts only ever go in as text: anyone can send a message
// or an error with markup in it.
import { ELEMENTS, ICONS } from './icons.js'

const isPart = (x) => x || x === 0

/** `el('div.box', { title }, 'text', el('b'))`; an `on…` prop is a listener */
export function el(tag, props = {}, ...children) {
  const [name, ...classes] = tag.split('.')
  const node = document.createElement(name)
  node.className = classes.join(' ')
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (key === 'style')
      for (const [name, its] of Object.entries(value))
        node.style.setProperty(name, its)
    else if (key === 'class')
      node.classList.add(...value.split(' ').filter(Boolean))
    else node.setAttribute(key, value === true ? '' : value)
  }
  node.append(...children.flat(3).filter(isPart))
  return node
}
/** Replaces all there is in a node */
export const fill = (node, ...children) =>
  node.replaceChildren(...children.flat(3).filter(isPart))

export const $ = (id) => document.getElementById(id)

const SVG = 'http://www.w3.org/2000/svg'
export function shape(tag, props, ...children) {
  const node = document.createElementNS(SVG, tag)
  for (const [key, value] of Object.entries(props))
    node.setAttribute(key, value)
  node.append(...children)
  return node
}
const drawn = (paths, size) =>
  shape(
    'svg',
    {
      ...{ viewBox: '0 0 24 24', width: size, height: size },
      ...{ class: 'icon', 'aria-hidden': 'true' },
    },
    ...[paths].flat().map((d) => shape('path', { d }))
  )
export const icon = (name, size = 18) => drawn(ICONS[name], size)
export const elementIcon = (name, size = 14) => drawn(ELEMENTS[name], size)

// Numbers, days and names

export const number = (n) => Math.round(n).toLocaleString('en')
export const counted = (n, one, more = `${one}s`) =>
  `${number(n)} ${Math.round(n) === 1 ? one : more}`
export const percent = (part) =>
  part > 0 && part < 0.001
    ? '<0.1%'
    : `${(part * 100).toFixed(part > 0 && part < 0.1 ? 1 : 0)}%`
export function duration(seconds) {
  if (seconds === undefined) return '–'
  if (seconds < 10) return `${Math.round(seconds * 10) / 10} s`
  if (seconds < 60) return `${Math.round(seconds)} s`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  return minutes % 60 && hours < 10
    ? `${hours} h ${minutes % 60} min`
    : `${number(minutes / 60)} h`
}
/** A number of which a half matters while it is small */
export const few = (n) => (n < 10 ? n.toFixed(1).replace('.0', '') : number(n))
/** A day as the usage Worker names it (UTC): `28 Dec` */
export const dayName = (day, more = {}) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    ...{ day: 'numeric', month: 'short', timeZone: 'UTC' },
    ...more,
  })
export function ago(time) {
  const minutes = Math.floor((Date.now() - new Date(time)) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.floor(hours / 24)
  return days < 14 ? `${days} d ago` : dateOf(time)
}
/** How long ago as it goes on (app.js), the exact time over it */
export const timeAgo = (time) =>
  el(
    'time',
    { datetime: time, title: `${dateOf(time)}, ${clockOf(time)}` },
    ago(time)
  )
const thisYear = new Date().getFullYear()
export const dateOf = (time) => {
  const date = new Date(time)
  return date.toLocaleDateString('en-GB', {
    ...{ day: 'numeric', month: 'short' },
    ...(date.getFullYear() !== thisYear && { year: 'numeric' }),
  })
}
export const clockOf = (time) =>
  new Date(time).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  })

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
/** `FR` → 🇫🇷 */
export const flagOf = (region) =>
  /^[A-Z]{2}$/.test(region)
    ? String.fromCodePoint(
        ...[...region].map((x) => x.codePointAt(0) + 0x1f1a5)
      )
    : ''

/** Where a visit came from */
export const sourceName = (name) =>
  ({
    ...{ '': 'No link', app: 'The app' },
    'same day': 'Came back the same day',
  })[name] ?? name
/** Ranked countries and languages with their names, and the countries' flags */
export const namedCountries = (list) =>
  list.map(({ name, visits }) => ({
    name: name ? regionName(name) : 'Not told',
    picture: el('span.flag', {}, flagOf(name)),
    visits,
  }))
export const namedLanguages = (list) =>
  list.map(({ name, visits }) => ({
    name: name ? languageName(name) : 'Not told',
    visits,
  }))

export const SITES = {
  released: 'Released site',
  beta: 'Beta site',
  local: 'This machine',
}
/** Where errors come from: the MCP server on players' computers tells of its own too */
export const PLACES = { ...SITES, mcp: 'MCP' }

// Controls

/** `look`: `main`, `quiet` (no edge) or `danger`; `keys`: the key that does the same */
export const button = ({ text, icon: name, look, keys, ...props }, onclick) =>
  el(
    'button.btn',
    { type: 'button', class: look, onclick, ...props },
    name && icon(name),
    text && el('span', {}, text),
    keys && el('kbd', {}, keys)
  )

/** A choice of a few, always in view: [value, text, count?, icon?] */
export const segmented = (label, options, chosen, choose, look = 'segmented') =>
  el(
    `div.${look}`,
    { role: 'group', 'aria-label': label },
    options.map(([value, text, count, name]) =>
      el(
        'button',
        {
          type: 'button',
          'aria-pressed': String(value === chosen),
          onclick: () => choose(value),
        },
        name && icon(name, 16),
        el('span', {}, text),
        count !== undefined && el('span.count', {}, number(count))
      )
    )
  )

export const select = (label, options, chosen, choose, more = {}) =>
  el(
    'select.btn',
    { 'aria-label': label, onchange: (e) => choose(e.target.value), ...more },
    options.map(([value, text]) =>
      el('option', { value, selected: value === chosen }, text)
    )
  )

export const chip = (text, { icon: name, look, ...props } = {}) =>
  el('span.chip', { class: look, ...props }, name && icon(name, 14), text)

/** What a page or a part of it says when there is nothing to show */
export const nothing = (name, title, text) =>
  el(
    'div.nothing',
    {},
    icon(name, 28),
    el('b', {}, title),
    text && el('span', {}, text)
  )

/** Where something comes once it is read: `heights` in px */
export const waiting = (look, heights) =>
  el(
    'div.waits',
    { class: look, 'aria-label': 'Reading' },
    heights.map((height) => el('div', { style: { height: `${height}px` } }))
  )

/** A titled card; `side` and `link` ([text, address]) at its right */
export const card = (
  { title, icon: name, note, side, link, look, ...props },
  ...content
) =>
  el(
    'section.card',
    { class: look, ...props },
    title &&
      el(
        'header',
        {},
        el('h2', {}, name && icon(name), title),
        note && el('span.note', {}, note),
        (side || link) &&
          el(
            'div.side',
            {},
            side,
            link && el('a.more', { href: link[1] }, link[0], icon('right', 16))
          )
      ),
    content
  )

// Pictures of the game

const TRAVELER = { M: 'TravelerM', F: 'TravelerF' }
const artAddress = (kind, key, gender = 'F') =>
  `/art?${new URLSearchParams({
    kind,
    key: key.startsWith('Traveler') ? TRAVELER[gender] : key,
  })}`
/** A character's, weapon's or set's picture on its rarity; `size` in px */
export const art = (kind, key, { name, rarity, size, gender, ...props } = {}) =>
  el(
    'span.art',
    {
      class: `${kind} rarity-${rarity ?? 0}`,
      style: { '--size': `${size}px` },
      title: name,
      ...props,
    },
    el('img', {
      src: artAddress(kind, key, gender),
      ...{ alt: name ?? '', loading: 'lazy', decoding: 'async' },
      onerror: (e) => e.target.remove(),
    })
  )

// Tooltips

const tip = el('div.tip', { role: 'tooltip' })
document.body.append(tip)
/** `lines`: [value, what it is, its series' color] */
export function showTip(title, lines, { x, y }) {
  fill(
    tip,
    el('div.tip-title', {}, title),
    lines.map(([value, label, color]) =>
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

// Messages and dialogs

let toastEnds
/** Says what was done, with a button that takes it back */
export function toast(text, undo) {
  const node = $('toast')
  const hide = () => node.classList.remove('on')
  fill(
    node,
    el('span', {}, text),
    undo &&
      button({ text: 'Undo', icon: 'reopen', look: 'quiet' }, () => {
        hide()
        undo()
      })
  )
  node.classList.add('on')
  clearTimeout(toastEnds)
  toastEnds = setTimeout(hide, undo ? 6000 : 2200)
}
export async function copied(text, what = 'Copied') {
  await navigator.clipboard.writeText(text)
  toast(what)
}

function opened(dialog) {
  dialog.addEventListener('close', () => dialog.remove())
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close()
  })
  document.body.append(dialog)
  dialog.showModal()
  return dialog
}
/** Asks before something that cannot be taken back: true once it is confirmed */
export const confirmed = ({ title, text, action }) =>
  new Promise((resolve) => {
    let isYes = false
    const dialog = el(
      'dialog.ask',
      { onclose: () => resolve(isYes), 'aria-label': title },
      el(
        'div',
        {},
        el('h2', {}, title),
        el('p', {}, text),
        el(
          'div.buttons',
          {},
          button({ text: 'Cancel' }, () => dialog.close()),
          button({ text: action, icon: 'delete', look: 'danger' }, () => {
            isYes = true
            dialog.close()
          })
        )
      )
    )
    opened(dialog)
  })
/** Pictures in full size, one at a time; the arrow keys go through them */
export function lightbox(addresses, at) {
  const picture = el('img', { alt: 'Screenshot' })
  const place = el('span.place')
  const show = (i) => {
    at = (i + addresses.length) % addresses.length
    picture.src = addresses[at]
    place.textContent = `${at + 1} of ${addresses.length}`
  }
  const isMany = addresses.length > 1
  const dialog = el(
    'dialog.lightbox',
    {
      'aria-label': 'Screenshot',
      onkeydown: (e) => {
        const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
        if (by) show(at + by)
      },
    },
    picture,
    el(
      'div.bar',
      {},
      isMany && [
        button({ icon: 'left', title: 'Previous' }, () => show(at - 1)),
        place,
        button({ icon: 'right', title: 'Next' }, () => show(at + 1)),
      ],
      button({ icon: 'external', text: 'Own tab' }, () =>
        window.open(addresses[at], '_blank')
      ),
      button({ icon: 'close', title: 'Close', autofocus: true }, () =>
        dialog.close()
      )
    )
  )
  show(at)
  opened(dialog)
}
export const isDialogOpen = () => !!document.querySelector('dialog[open]')

// What is chosen, in the page's address: it stays after a reload

export const choicesFrom = (defaults) => ({
  ...defaults,
  ...Object.fromEntries(
    [...new URLSearchParams(location.search)].filter(([key]) => key in defaults)
  ),
})
export function keepChoices(choices, defaults) {
  const changed = Object.entries(choices).filter(
    ([key, value]) => value && value !== defaults[key]
  )
  const query = new URLSearchParams(changed).toString()
  history.replaceState(null, '', query ? `?${query}` : location.pathname)
}
