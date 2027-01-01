/** Runs in the character pages (talents.mts): one talent at a time, its numbers at the level chosen */
const kit = document.querySelector('.kit')
const nav = kit.querySelector('nav')
const tabs = [...nav.children]
const panels = tabs.map(({ hash }) => kit.querySelector(hash))
// (the browser's own search finds what is in the other tabs, where it can)
const hidden = 'onbeforematch' in kit ? 'until-found' : true

function show(shown) {
  for (const [i, tab] of tabs.entries()) {
    tab.ariaSelected = String(tab === shown)
    tab.tabIndex = tab === shown ? 0 : -1
    panels[i].hidden = tab === shown ? false : hidden
  }
}

nav.role = 'tablist'
nav.ariaLabel = 'Talents'
for (const [i, tab] of tabs.entries()) {
  const panel = panels[i]
  tab.id = `${panel.id}-tab`
  tab.role = 'tab'
  tab.setAttribute('aria-controls', panel.id)
  panel.role = 'tabpanel'
  panel.setAttribute('aria-labelledby', tab.id)
  panel.onbeforematch = () => show(tab)
  tab.onclick = (event) => {
    event.preventDefault()
    history.replaceState(null, '', tab.hash)
    show(tab)
  }
  tab.onkeydown = ({ key }) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[key]
    if (!step) return
    const next = tabs.at((i + step) % tabs.length)
    next.focus()
    next.click()
  }
}

function showAsked() {
  const asked = tabs.find(({ hash }) => hash === location.hash)
  if (!asked) return
  show(asked)
  kit.previousElementSibling.scrollIntoView()
}
show(tabs[0])
showAsked()
window.addEventListener('hashchange', showAsked)

for (const input of kit.querySelectorAll('input')) {
  const numbers = input.closest('.numbers')
  const level = numbers.querySelector('output')
  const cells = [...numbers.querySelectorAll('[data-levels]')].map((cell) => ({
    cell,
    levels: cell.dataset.levels.split('|'),
  }))
  input.oninput = () => {
    level.value = input.value
    for (const { cell, levels } of cells)
      cell.textContent = levels[input.value - 1]
  }
  // (some browsers keep the level over a reload)
  input.oninput()
  input.hidden = false
}
