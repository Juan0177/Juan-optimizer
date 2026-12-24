import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BOTTOM_BAR_VAR, useBottomBar } from './useBottomBar'

const SCREEN = 800
/** Where each bar is on the screen, by its name */
const tops: Record<string, number> = {}
const HEIGHT = 60

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  )
  window.innerHeight = SCREEN
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: HTMLElement) {
      const top = tops[this.id]
      return { top, bottom: top + HEIGHT } as DOMRect
    }
  )
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function Bar({ id }: { id: string }) {
  return <div id={id} ref={useBottomBar<HTMLDivElement>()} />
}
const room = () =>
  document.documentElement.style.getPropertyValue(BOTTOM_BAR_VAR)
const nextFrame = () =>
  act(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  )

describe('the room of a sticky bottom bar', () => {
  it('is kept while the bar is at the screen’s foot', () => {
    tops['page'] = SCREEN - HEIGHT
    const { unmount } = render(<Bar id="page" />)
    expect(room()).toBe('60px')
    unmount()
    expect(room()).toBe('')
  })

  it('is none for a bar scrolled away from it', async () => {
    tops['page'] = SCREEN - HEIGHT
    render(<Bar id="page" />)
    tops['page'] = 200
    window.dispatchEvent(new Event('scroll'))
    await nextFrame()
    expect(room()).toBe('0px')
  })

  it('is the dialog’s while one is open, and the page’s again after', () => {
    tops['page'] = SCREEN - HEIGHT
    tops['dialog'] = SCREEN - HEIGHT - 40
    const { rerender } = render(<Bar id="page" />)
    rerender(
      <>
        <Bar id="page" />
        <Bar id="dialog" />
      </>
    )
    expect(room()).toBe('100px')
    rerender(<Bar id="page" />)
    expect(room()).toBe('60px')
  })

  it('is measured again once an opening dialog is in place', async () => {
    tops['dialog'] = SCREEN - HEIGHT + 24
    render(<Bar id="dialog" />)
    expect(room()).toBe('36px')
    tops['dialog'] = SCREEN - HEIGHT
    document
      .getElementById('dialog')!
      .dispatchEvent(new Event('animationend', { bubbles: true }))
    await nextFrame()
    expect(room()).toBe('60px')
  })
})
