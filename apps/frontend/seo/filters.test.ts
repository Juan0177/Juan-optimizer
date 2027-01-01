import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const card = (is: string, name: string, also: string, has: string) =>
  `<li data-is="${is}" data-also="${also}" data-has="${has}"><a href="#${name}"><b>${name}</b><i>7.3</i></a></li>`
const group = (...options: string[]) =>
  `<div role="group" hidden>${options.map((is) => `<button type="button" data-only="${is}" aria-pressed="false">${is}</button>`).join('')}</div>`

beforeAll(async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  location.hash = '#pyro,nothing'
  document.body.innerHTML = `
<div class="filters">
<label class="find" hidden><input type="search"><output></output></label>
${group('pyro', 'hydro', 'cryo')}${group('5', '4')}
<button type="button" class="clear" hidden>Clear</button>
</div>
<ul>
${card('hydro 5', 'Yelan', 'Yelan', "Hunter's Path")}
${card('pyro 5', 'Hu Tao', 'HuTao', 'Staff of Homa')}
${card('pyro 4', 'Bennett', 'Bennett', 'Mistsplitter Reforged')}
${card('cryo 5', 'Miko', 'Miko', 'Kagura’s Verity')}
</ul>
<p class="nobody" hidden>Nobody</p>`
  // @ts-expect-error a script of the pages, without types
  await import('./find.js')
})

const input = () => document.querySelector('input')!
const button = (only: string) =>
  document.querySelector<HTMLElement>(`[data-only="${only}"]`)!
const clear = () => document.querySelector<HTMLButtonElement>('.clear')!
/** By name, in the order they are shown in */
const shown = () =>
  [...document.querySelectorAll('li')]
    .filter(({ hidden }) => !hidden)
    .sort((a, b) => Number(a.style.order) - Number(b.style.order))
    .map((each) => each.querySelector('b')!.textContent)
function type(words: string) {
  input().value = words
  input().dispatchEvent(new Event('input'))
  return shown()
}
const press = (key: string, target: Element = document.body) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))

describe('the filters of a page', () => {
  it('start as its address says', () => {
    expect(button('pyro').getAttribute('aria-pressed')).toBe('true')
    expect(shown()).toEqual(['Hu Tao', 'Bennett'])
    expect(document.querySelector('output')!.textContent).toBe('2 / 4')
  })

  describe('from everyone', () => {
    beforeEach(() => clear().click())

    it('are shown once the script runs, with nothing to clear', () => {
      expect(shown()).toHaveLength(4)
      expect(document.querySelectorAll('.filters [hidden]')).toHaveLength(0)
      expect(clear().disabled).toBe(true)
    })

    it('add up in a group, and narrow down between groups', () => {
      button('pyro').click()
      button('cryo').click()
      expect(shown()).toEqual(['Hu Tao', 'Bennett', 'Miko'])
      button('5').click()
      expect(shown()).toEqual(['Hu Tao', 'Miko'])
      expect(location.hash).toBe('#pyro,cryo,5')
      button('pyro').click()
      expect(shown()).toEqual(['Miko'])
    })

    it('have whose name it is first, then whose gear', () => {
      expect(type('mi')).toEqual(['Miko'])
      expect(type('mis')).toEqual(['Bennett'])
      expect(type('hun')).toEqual(['Yelan'])
      // (two letters: no "Hunter's Path")
      expect(type('hu')).toEqual(['Hu Tao'])
    })

    it('say when nobody is left', () => {
      type('hu')
      button('cryo').click()
      expect(shown()).toEqual([])
      const nobody = document.querySelector<HTMLElement>('.nobody')!
      expect(nobody.hidden).toBe(false)
      clear().click()
      expect(nobody.hidden).toBe(true)
      expect([input().value, location.hash]).toEqual(['', ''])
    })

    it('open the first one with Enter, and only after typing', () => {
      const opened = vi.fn((event: Event) => event.preventDefault())
      document.querySelector('ul')!.addEventListener('click', opened)
      press('Enter', input())
      expect(opened).not.toHaveBeenCalled()
      type('hu tao')
      press('Enter', input())
      const [[event]] = opened.mock.calls
      expect((event.target as HTMLAnchorElement).hash).toBe('#Hu%20Tao')
    })

    it('take what is typed anywhere on the page', () => {
      input().blur()
      press('ArrowDown')
      expect(document.activeElement).not.toBe(input())
      press('h')
      expect(document.activeElement).toBe(input())
      type('hu')
      press('Escape', input())
      expect(shown()).toHaveLength(4)
    })
  })
})
