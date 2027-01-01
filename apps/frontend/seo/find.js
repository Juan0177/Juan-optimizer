/**
 * Runs in the pages with a search field (`finder` and `filters` in parts.mts): of the rows with
 * `data-also`, only those with every word typed are shown, and no section that has none of them.
 * Of the rows with `data-is`, only those that are one of what is pressed in each group of buttons:
 * that stays in the page's address. Typing anywhere on the page is a search, and so is a link with
 * `?find=`. A long list begins with its first rows, and the button after it (`.rest`) adds the others.
 */
const field = document.querySelector('.find')
const input = field.querySelector('input')
const found = field.querySelector('output')
const nobody = document.querySelector('.nobody')
const clear = document.querySelector('.filters > .clear')
const groups = [...document.querySelectorAll('.filters > [role="group"]')]
const buttons = groups.flatMap((group) => [...group.children])
const restButton = document.querySelector('.rest')
let rest = restButton
  ? [...restButton.previousElementSibling.tBodies[0].rows].slice(
      Number(restButton.dataset.after)
    )
  : []
const hasMouse = matchMedia('(hover: hover)').matches
const plain = (text) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
/** Each on its own: `textContent` has a cell's last word and the next one's first as one */
const textsIn = (row) => {
  const texts = []
  const nodes = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
  while (nodes.nextNode()) texts.push(nodes.currentNode.data)
  return texts
}
const wordsIn = (row, ...more) =>
  plain(['', row.dataset.also, ...textsIn(row), ...more].join(' '))
const rows = [...document.querySelectorAll('[data-also]')].map((row) => {
  const { is, has } = row.dataset
  const alts = [...row.querySelectorAll('img[alt]')].map(({ alt }) => alt)
  return {
    row,
    section: row.closest('[data-group]'),
    is: is?.split(' ') ?? [],
    name:
      is && plain(` ${row.dataset.also} ${row.querySelector('b').textContent}`),
    text: wordsIn(row, has, ...alts),
  }
})
const sections = new Set(rows.map(({ section }) => section).filter(Boolean))
const isLatin = (word) => /^[a-z0-9]+$/.test(word)
const isIn = (text, word) => text.includes(isLatin(word) ? ` ${word}` : word)
/** Two letters are the start of a name, not of everything there is about someone */
const isShort = (word) => isLatin(word) && word.length < 3
const isPressed = (button) => button.getAttribute('aria-pressed') === 'true'
const press = (button, on) => button.setAttribute('aria-pressed', String(on))
const pressedIn = (some) =>
  some.filter(isPressed).map(({ dataset }) => dataset.only)
/** Where Enter goes: the first one of those typed for */
let first

function show() {
  const words = plain(input.value).split(' ').filter(Boolean)
  const only = groups
    .map(({ children }) => pressedIn([...children]))
    .filter(({ length }) => length)
  const shown = rows.filter(
    ({ name, text, is }) =>
      words.every((word) => isIn(name && isShort(word) ? name : text, word)) &&
      only.every((some) => some.some((each) => is.includes(each)))
  )
  // (who is called that comes before whose weapon is)
  const isCalled = ({ name }) =>
    !name || words.every((word) => isIn(name, word))
  const called =
    shown.find(({ name }) => name) && words.length
      ? (shown.find(isCalled) ?? shown[0])
      : undefined
  first = called?.row
  const isAsked = words.length + only.length > 0
  if (restButton) restButton.hidden = isAsked || !rest.length
  for (const each of rows) {
    const { row } = each
    row.hidden = !shown.includes(each) || (!isAsked && rest.includes(row))
    row.toggleAttribute('data-first', row === first)
    row.style.order = isCalled(each) ? '' : 1
  }
  for (const section of sections)
    section.hidden = !shown.some((each) => each.section === section)
  nobody.hidden = shown.length > 0
  if (!clear) return
  found.textContent =
    shown.length < rows.length ? `${shown.length} / ${rows.length}` : ''
  clear.disabled = !isAsked
}

function filter() {
  const pressed = pressedIn(buttons)
  history.replaceState(
    history.state,
    '',
    pressed.length
      ? `#${pressed.join(',')}`
      : `${location.pathname}${location.search}`
  )
  show()
}

input.addEventListener('input', show)
restButton?.addEventListener('click', () => {
  const [next] = rest
  rest = []
  show()
  next.querySelector('a').focus({ preventScroll: true })
})
for (const button of buttons)
  button.addEventListener('click', () => {
    press(button, !isPressed(button))
    filter()
  })
clear?.addEventListener('click', () => {
  for (const button of buttons) press(button, false)
  input.value = ''
  filter()
  if (hasMouse) input.focus()
})
input.addEventListener('keydown', ({ key, isComposing }) => {
  if (key === 'Escape') {
    input.value = ''
    show()
  }
  if (key !== 'Enter' || isComposing) return
  if (hasMouse) first?.querySelector('a').click()
  else input.blur()
})
document.addEventListener('keydown', (event) => {
  const { key, target } = event
  if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing)
    return
  if (key.length > 1 || key === ' ' || target.closest('input, [popover]'))
    return
  if (key === '/') event.preventDefault()
  input.focus()
})

const asked = decodeURIComponent(location.hash.slice(1)).split(',')
for (const button of buttons)
  if (asked.includes(button.dataset.only)) press(button, true)
input.value = new URLSearchParams(location.search).get('find') ?? ''
for (const each of [field, ...groups, clear]) if (each) each.hidden = false
show()
// (going back to the page can fill the field in after this)
window.addEventListener('pageshow', show)
