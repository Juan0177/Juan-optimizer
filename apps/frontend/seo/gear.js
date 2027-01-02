/**
 * Runs in every page with weapons and artifact sets: all about one over its picture or name, as in
 * the app (gearTips.mts has what it says), and the rest of a ranking once asked for (gearTables.mts)
 */
const WAIT = 120
/** Between the picture and the box, and between the box and the window's edge */
const GAP = 10
const EDGE = 8

const file = new URL(document.body.dataset.tips, location.href)
const tip = document.createElement('div')
tip.className = 'tip'
tip.role = 'tooltip'

let reading
/** What there is to say, by the English names: read once someone points at the first of them */
const read = () => {
  reading ??= fetch(file)
    .then((answer) => answer.json())
    .then(({ drawings, about }) => {
      document.body.insertAdjacentHTML('beforeend', drawings)
      return about
    })
    .catch(() => {
      reading = undefined
    })
  return reading
}

function partOf(html) {
  const template = document.createElement('template')
  template.innerHTML = `<div>${html}</div>`
  // (the addresses are from the site's root, where the file's folder is)
  for (const image of template.content.querySelectorAll('img'))
    image.src = new URL(image.getAttribute('src'), new URL('../', file))
  return template.content.firstChild
}

/** `gear`: "Staff of Homa R1", "4 Golden Troupe", "2 Gladiator's Finale + 2 Shimenawa's Reminiscence" */
function partsOf(gear, about) {
  const [, weapon, refinement] = gear.match(/^(.+) R(\d)$/) ?? []
  if (about[weapon])
    return [
      partOf(
        about[weapon].replace(
          /\{([^}]*)\}/g,
          (_, each) => each.split('|')[refinement - 1]
        )
      ),
    ]
  const sets = gear.split(' + ')
  return sets.flatMap((set) => {
    const html = about[set.slice(2)]
    if (!html) return []
    const part = partOf(html)
    for (const effect of part.querySelectorAll('[data-pieces]'))
      if (effect.dataset.pieces > set[0]) {
        if (sets.length > 1) effect.remove()
        else effect.className = 'not'
      }
    return [part]
  })
}

let shown
let wanted
let timer

function hide() {
  clearTimeout(timer)
  wanted = undefined
  shown = undefined
  tip.classList.remove('on')
}

function place(on) {
  const box = on.getBoundingClientRect()
  const { clientWidth, clientHeight } = document.documentElement
  const { offsetWidth: width, offsetHeight: height } = tip
  const middle = box.left + box.width / 2
  const left = Math.max(
    EDGE,
    Math.min(middle - width / 2, clientWidth - width - EDGE)
  )
  const isBelow =
    box.top < height + GAP + EDGE && box.top < clientHeight - box.bottom
  const top = isBelow ? box.bottom + GAP : box.top - GAP - height
  tip.classList.toggle('below', isBelow)
  tip.style.translate = `${left + scrollX}px ${top + scrollY}px`
  tip.style.setProperty('--at', `${middle - left}px`)
}

async function show(on) {
  const about = await read()
  if (!about || wanted !== on) return
  const parts = partsOf(on.dataset.gear, about)
  if (!parts.length) return
  tip.replaceChildren(...parts)
  document.body.append(tip)
  place(on)
  shown = on
  tip.classList.add('on')
}

/** What is pointed at: a picture, or the text beside the only one */
function gearAt(target) {
  const own = target.closest('[data-gear]')
  if (own) return own
  const beside = target.closest('.beside')?.querySelectorAll('[data-gear]')
  return beside?.length === 1 ? beside[0] : undefined
}

let isTouch = false
document.addEventListener('pointerover', ({ target, pointerType }) => {
  if (pointerType === 'touch') return
  const on = gearAt(target)
  if (on === wanted) return
  if (!on) return hide()
  clearTimeout(timer)
  wanted = on
  read()
  // (from one to the next at once)
  timer = setTimeout(show, shown ? 0 : WAIT, on)
})
document.documentElement.addEventListener('pointerleave', hide)
document.addEventListener('pointerdown', ({ pointerType }) => {
  isTouch = pointerType === 'touch'
  if (!isTouch) hide()
})
document.addEventListener('click', ({ target }) => {
  if (!isTouch) return
  const on = target.closest('a, button, summary') ? undefined : gearAt(target)
  const isOther = on && on !== shown
  hide()
  if (!isOther) return
  wanted = on
  show(on)
})
document.addEventListener('keydown', ({ key }) => {
  if (key === 'Escape') hide()
})
window.addEventListener('resize', hide)

/** Which of the page's rankings are open: these stay so with the numbers of another fight (fight.js) */
const opened = new Set()
function setRankings() {
  for (const [at, table] of document.querySelectorAll('.ranks').entries()) {
    const button = table.nextElementSibling
    if (!button?.matches('.all')) continue
    const rest = table.querySelectorAll('tr[hidden]')
    const all = button.textContent
    const open = (isOpen) => {
      for (const row of rest) row.hidden = !isOpen
      button.ariaExpanded = String(isOpen)
      button.textContent = isOpen ? 'Show fewer' : all
      opened[isOpen ? 'add' : 'delete'](at)
    }
    button.hidden = false
    open(opened.has(at))
    button.onclick = () => {
      const { top } = button.getBoundingClientRect()
      const isOpen = !opened.has(at)
      open(isOpen)
      // (the button stays where it was pressed: it would be far down the page)
      if (!isOpen) scrollBy(0, button.getBoundingClientRect().top - top)
    }
  }
}
setRankings()
document.addEventListener('stellar-numbers', () => {
  hide()
  setRankings()
})
