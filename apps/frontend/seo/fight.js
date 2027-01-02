/**
 * Runs in the pages with numbers: the buttons over them (fights.mts) show those of another fight,
 * from the file beside the page (switched.mts). The one chosen is in the address, for whoever gets
 * it, and stays for the other pages.
 */
const KEPT = 'stellar-fight'
const PARAM = 'fight'
const bar = document.querySelector('.fights')
const main = document.querySelector('main')
const buttons = [...bar.querySelectorAll('button')]
const pressed = () =>
  buttons
    .filter((button) => button.ariaPressed === 'true')
    .map(({ dataset }) => dataset.mode ?? dataset.skill)
    .join('-')
const usual = pressed()

let reading
const read = () => {
  reading ??= fetch(new URL('numbers.bin', location.href))
    .then(async (answer) => {
      if (!answer.ok) throw new Error(answer.status)
      const bytes = new Uint8Array(await answer.arrayBuffer())
      const stream = new Blob([bytes]).stream()
      // (a host can have unpacked it already)
      return new Response(
        bytes[0] === 31
          ? stream.pipeThrough(new DecompressionStream('gzip'))
          : stream
      ).json()
    })
    .catch((error) => {
      reading = undefined
      throw error
    })
  return reading
}

/** The parts of the page that are numbers: what is between two such comments */
function parts() {
  const comments = document.createTreeWalker(main, NodeFilter.SHOW_COMMENT)
  const found = []
  let start
  while (comments.nextNode()) {
    const { currentNode: comment } = comments
    if (comment.data === '[') start = comment
    if (comment.data === ']') found.push([start, comment])
  }
  return found
}

/** What of them is open stays so, and what is pressed stays where it is */
function draw({ lines, fights }, fight) {
  const { top } = bar.getBoundingClientRect()
  for (const [i, [start, end]] of parts().entries()) {
    const range = document.createRange()
    range.setStartAfter(start)
    range.setEndBefore(end)
    const details = [...range.extractContents().querySelectorAll('details')]
    const part = range.createContextualFragment(
      fights[fight][i].map((at) => lines[at]).join('\n')
    )
    for (const [at, each] of [...part.querySelectorAll('details')].entries())
      each.open = details[at]?.open ?? each.open
    range.insertNode(part)
  }
  document.dispatchEvent(new Event('stellar-numbers'))
  scrollBy(0, bar.getBoundingClientRect().top - top)
}

let shown = usual
function press(fight) {
  const [mode, skill] = fight.split('-')
  for (const button of buttons)
    button.ariaPressed = String(
      (button.dataset.mode ?? button.dataset.skill) ===
        (button.dataset.mode ? mode : skill)
    )
  for (const text of bar.querySelectorAll('[data-in]'))
    text.hidden = text.dataset.in !== mode
  bar.dataset.fight = fight
}
async function show(fight) {
  press(fight)
  main.ariaBusy = 'true'
  try {
    const packed = await read()
    if (pressed() !== fight) return
    draw(packed, fight)
    shown = fight
  } catch {
    if (pressed() === fight) press(shown)
  }
  main.ariaBusy = null
}

function keep(fight) {
  const url = new URL(location.href)
  if (fight === usual) url.searchParams.delete(PARAM)
  else url.searchParams.set(PARAM, fight)
  history.replaceState(history.state, '', url)
  try {
    if (fight === usual) localStorage.removeItem(KEPT)
    else localStorage.setItem(KEPT, fight)
  } catch {}
}

for (const button of buttons) {
  const { mode, skill } = button.dataset
  button.onpointerenter = () => read().catch(() => {})
  button.onclick = () => {
    const [nowMode, nowSkill] = pressed().split('-')
    const fight = `${mode ?? nowMode}-${skill ?? nowSkill}`
    keep(fight)
    show(fight)
    document.dispatchEvent(new CustomEvent('stellar-fight', { detail: fight }))
  }
}

const isFight = (fight) =>
  fight
    ?.split('-')
    .every((part, i) =>
      buttons.some(({ dataset }) => (i ? dataset.skill : dataset.mode) === part)
    )
function inAddress() {
  const fight = new URLSearchParams(location.search).get(PARAM)
  return isFight(fight) ? fight : undefined
}
function kept() {
  try {
    const fight = localStorage.getItem(KEPT)
    return isFight(fight) ? fight : undefined
  } catch {
    return undefined
  }
}
addEventListener('popstate', () => {
  const fight = inAddress() ?? usual
  if (fight !== pressed()) show(fight)
})
const first = inAddress() ?? kept() ?? usual
bar.dataset.fight = first
if (first !== usual) {
  keep(first)
  show(first)
}
