import { beforeAll, describe, expect, it, vi } from 'vitest'
import { SETTINGS, type Setting } from './settings'

/** What a page says of a team, by fight */
const DPS: Record<Setting, number> = {
  'abyss-pro': 72018,
  'abyss-normal': 69500,
  'abyss-casual': 61200,
  'stygian-pro': 61577,
  'stygian-normal': 58800,
  'stygian-casual': 48059,
}
/** The parts of it that are numbers (switched.mts) */
const partsOf = (dps: number) => [
  [`<strong>${dps}</strong>`],
  [
    '<table><tr><td>',
    `<details><summary>More</summary>${dps / 2}</details>`,
    '</td></tr></table>',
  ],
]
const lines = [
  ...new Set(SETTINGS.flatMap((setting) => partsOf(DPS[setting]).flat())),
]
const packed = {
  lines,
  fights: Object.fromEntries(
    SETTINGS.map((setting) => [
      setting,
      partsOf(DPS[setting]).map((part) =>
        part.map((line) => lines.indexOf(line))
      ),
    ])
  ),
}
const [first, second] = partsOf(DPS['abyss-pro']).map(
  (part) => `<!--[-->${part.join('\n')}<!--]-->`
)

const shown = () => document.querySelector('strong')!.textContent
const pressed = () =>
  [...document.querySelectorAll<HTMLButtonElement>('.fights button')]
    .filter((button) => button.ariaPressed === 'true')
    .map((button) => button.textContent)
const press = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('.fights button')]
    .find((button) => button.textContent === name)!
    .click()
const told = vi.fn()

beforeAll(async () => {
  const group = (of: string, names: string[]) =>
    names
      .map(
        (name, i) =>
          `<button data-${of}="${name}" aria-pressed="${!i}">${name}</button>`
      )
      .join('')
  document.body.innerHTML = `<main>
<div class="fights">
<div>${group('mode', ['abyss', 'stygian'])}</div>
<div>${group('skill', ['pro', 'normal', 'casual'])}</div>
<p><span data-in="abyss">Full Energy</span><span data-in="stygian" hidden>No Energy</span></p>
</div>
<h1>Hu Tao</h1>
${first}
<p>Calculated hit by hit.</p>
${second}</main>`
  // (jsdom has not got it)
  for (const button of document.querySelectorAll<HTMLButtonElement>('button'))
    button.ariaPressed = button.getAttribute('aria-pressed')
  const file = new TextEncoder().encode(JSON.stringify(packed))
  vi.stubGlobal('fetch', async () => ({
    ok: true,
    arrayBuffer: async () => file,
  }))
  vi.stubGlobal(
    'Blob',
    class {
      constructor(readonly parts: Uint8Array[]) {}
      stream = () => this.parts[0]
    }
  )
  vi.stubGlobal('scrollBy', vi.fn())
  document.addEventListener('stellar-fight', (event) =>
    told((event as CustomEvent).detail)
  )
  history.replaceState(null, '', '/hu-tao/?team=hu-tao')
  // @ts-expect-error a script of the pages, without types
  await import('./fight.js')
})

describe('the buttons over the numbers', () => {
  it('leave the page as it is until one is pressed', () => {
    expect([shown(), pressed()]).toEqual(['72018', ['abyss', 'pro']])
  })

  it('show what is calculated for the fight chosen, and say so to the page', async () => {
    document.querySelector('details')!.open = true
    press('stygian')
    await vi.waitFor(() => expect(shown()).toBe('61577'))
    press('casual')
    await vi.waitFor(() => expect(shown()).toBe('48059'))
    expect(pressed()).toEqual(['stygian', 'casual'])
    expect(told.mock.calls).toEqual([['stygian-pro'], ['stygian-casual']])
    const details = document.querySelector('details')!
    expect([details.open, details.textContent]).toEqual([true, 'More24029.5'])
    expect(document.querySelector('h1')!.textContent).toBe('Hu Tao')
    const [full, none] = document.querySelectorAll<HTMLElement>('[data-in]')
    expect([full!.hidden, none!.hidden]).toEqual([true, false])
  })

  it('keep it in the address, beside what else is there, and for other pages', () => {
    expect(location.search).toBe('?team=hu-tao&fight=stygian-casual')
    expect(localStorage.getItem('stellar-fight')).toBe('stygian-casual')
  })

  it('go back with the address', async () => {
    history.replaceState(null, '', '/hu-tao/?fight=abyss-normal')
    dispatchEvent(new PopStateEvent('popstate'))
    await vi.waitFor(() => expect(shown()).toBe('69500'))
    history.replaceState(null, '', '/hu-tao/')
    dispatchEvent(new PopStateEvent('popstate'))
    await vi.waitFor(() => expect(shown()).toBe('72018'))
    expect(pressed()).toEqual(['abyss', 'pro'])
  })

  it('leave nothing behind for the usual fight', async () => {
    press('stygian')
    press('abyss')
    await vi.waitFor(() => expect(shown()).toBe('72018'))
    expect(location.search).toBe('')
    expect(localStorage.getItem('stellar-fight')).toBe(null)
  })
})
