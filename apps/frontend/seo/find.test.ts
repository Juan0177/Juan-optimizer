import { beforeAll, describe, expect, it, vi } from 'vitest'

const row = (id: string, also: string, ...cells: string[]) =>
  `<tr id="${id}" data-also="${also}">${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`

beforeAll(async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  document.body.innerHTML = `
<label class="find" hidden><input type="search"></label>
<table data-group id="swords"><tbody>
${row('mist', 'MistsplitterReforged', '<a>Mistsplitter Reforged</a>', '674', '<img alt="">Kamisato Ayaka')}
${row('regalia', '', 'Splendor of Tranquil Waters', '542', '<img alt="Furina">')}
</tbody></table>
<table data-group id="polearms"><tbody>
${row('homa', 'Staff of Homa', '護摩の杖', '608', '66.2%', 'Hu Tao')}
${row('kitain', '', "Kitain Cross Spear's Café", '565', 'Łucja')}
</tbody></table>
<p class="nobody" hidden>Nothing</p>`
  history.replaceState(null, '', '/teams/?find=Kamisato%20Ayaka#all')
  // @ts-expect-error a script of the pages, without types
  await import('./find.js')
})

const shown = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)]
    .filter(({ hidden }) => !hidden)
    .map(({ id }) => id)
function type(words: string) {
  const input = document.querySelector('input')!
  input.value = words
  input.dispatchEvent(new Event('input'))
  return shown('tr')
}

describe('the search field of a page', () => {
  it('is only there where the script runs', () => {
    expect(document.querySelector<HTMLElement>('.find')!.hidden).toBe(false)
  })

  it('starts with what a link asks for', () => {
    expect(shown('tr')).toEqual(['mist'])
  })

  it('finds the start of any word of a row, its pictures and its other names', () => {
    expect(type('ayaka')).toEqual(['mist'])
    expect(type('furi')).toEqual(['regalia'])
    expect(type('homa')).toEqual(['homa'])
    expect(type('608')).toEqual(['homa'])
    // (in "Splendor of…" and "Mistsplitter")
    expect(type('splitter')).toEqual([])
  })

  it('needs every word, in any order, with or without signs and accents', () => {
    expect(type('  Tao  HU ')).toEqual(['homa'])
    expect(type('hu ayaka')).toEqual([])
    expect(type('spear’s cafe')).toEqual(['kitain'])
  })

  it('finds any part of a word in other scripts', () => {
    expect(type('の杖')).toEqual(['homa'])
    expect(type('łuc')).toEqual(['kitain'])
  })

  it('leaves no heading over nothing, and says when nothing is found', () => {
    const nobody = document.querySelector<HTMLElement>('.nobody')!
    type('ayaka')
    expect(shown('table')).toEqual(['swords'])
    expect(nobody.hidden).toBe(true)
    type('nobody at all')
    expect(shown('table')).toEqual([])
    expect(nobody.hidden).toBe(false)
    expect(type('')).toHaveLength(4)
    expect(shown('table')).toEqual(['swords', 'polearms'])
  })
})

describe('a long list', () => {
  const button = () => document.querySelector<HTMLElement>('.rest')!

  beforeAll(async () => {
    vi.resetModules()
    document.body.innerHTML = `
<label class="find" hidden><input type="search"></label>
<section data-group>
<table><tbody>
${row('first', '', '<a href="#">Raiden National</a>')}
${row('second', '', '<a href="#">Hu Tao Vaporize</a>')}
${row('third', '', '<a href="#">Eula Physical</a>')}
</tbody></table>
<button class="rest" data-after="1" hidden>All 3</button>
</section>
<p class="nobody" hidden>Nothing</p>`
    history.replaceState(null, '', '/teams/')
    // @ts-expect-error a script of the pages, without types
    await import('./find.js')
  })

  it('begins with its first rows', () => {
    expect(shown('tr')).toEqual(['first'])
    expect(button().hidden).toBe(false)
  })

  it('is searched as a whole', () => {
    expect(type('hu tao')).toEqual(['second'])
    expect(button().hidden).toBe(true)
    expect(type('')).toEqual(['first'])
    expect(button().hidden).toBe(false)
  })

  it('has all of them once asked to', () => {
    button().click()
    expect(shown('tr')).toEqual(['first', 'second', 'third'])
    expect(document.activeElement?.textContent).toBe('Hu Tao Vaporize')
    expect(button().hidden).toBe(true)
    type('eula')
    expect(type('')).toHaveLength(3)
  })
})
