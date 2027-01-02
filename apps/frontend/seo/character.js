/**
 * Runs in the character pages: one of their roles at a time (characterTeams.mts), one talent at a
 * time, its numbers at the level chosen (talents.mts)
 */

// (the browser's own search finds what is in the other tabs, where it can)
const hidden = 'onbeforematch' in document.body ? 'until-found' : true

/** The links of `nav` as tabs: each leads to what it shows. By `hash`, what shows it */
function tabsOf(nav, label) {
  const tabs = [...nav.children]
  const panels = tabs.map(({ hash }) => document.querySelector(hash))
  function show(shown) {
    for (const [i, tab] of tabs.entries()) {
      tab.ariaSelected = String(tab === shown)
      tab.tabIndex = tab === shown ? 0 : -1
      panels[i].hidden = tab === shown ? false : hidden
    }
  }
  nav.role = 'tablist'
  nav.ariaLabel = label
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
  show(tabs[0])
  return tabs.map((tab) => ({ tab, show: () => show(tab) }))
}

function tabsIn(selector, label) {
  const nav = document.querySelector(selector)
  return nav ? tabsOf(nav, label) : []
}
let roles = tabsIn('.roles', 'Roles')
const talents = tabsIn('.kit nav', 'Talents')
const tabAt = (hash) =>
  [...roles, ...talents].find(({ tab }) => tab.hash === hash)
// (those of another fight are new ones: fight.js)
document.addEventListener('stellar-numbers', () => {
  const chosen = roles.find(({ tab }) => tab.ariaSelected === 'true')
  roles = tabsIn('.roles', 'Roles')
  if (chosen) tabAt(chosen.tab.hash)?.show()
})
function showAsked() {
  const asked = tabAt(location.hash)
  if (!asked) return
  asked.show()
  asked.tab.scrollIntoView({ block: 'center' })
}
showAsked()
window.addEventListener('hashchange', showAsked)

for (const input of document.querySelectorAll('.level input')) {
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
