// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { moveTeam } from './TeamOrder'
import { useTeamDrag } from './useTeamDrag'

vi.mock('@genshin-optimizer/gi/char-cards', () => ({ splash: () => '' }))

const order = ['a', 'b', 'c', 'd']
const onMoved = vi.fn()

/** One column of cards 100 px high; `d` is in another group */
function List() {
  const { ref, dragId, preview, handleProps } = useTeamDrag({
    on: true,
    lists: [['a', 'b', 'c'], ['d']],
    move: (from, id, over) => {
      const all = from ?? order
      return moveTeam(
        all,
        all.filter((o) => o !== 'd'),
        id,
        over
      )
    },
    onMoved,
  })
  return (
    <div ref={ref} data-testid="list" data-drag={dragId}>
      {order.map((id) => (
        <div key={id} data-grid-id={id} style={{ order: preview?.indexOf(id) }}>
          <button type="button" {...handleProps(id)}>
            {id}
          </button>
        </div>
      ))}
    </div>
  )
}
const at = (y: number) => ({
  clientX: 10,
  clientY: y,
  pointerId: 1,
  isPrimary: true,
  button: 0,
})
const shown = () =>
  [...document.querySelectorAll<HTMLElement>('[data-grid-id]')]
    .sort((x, y) => Number(x.style.order) - Number(y.style.order))
    .map((el) => el.dataset['gridId'])
    .join('')

beforeAll(() => {
  HTMLElement.prototype.setPointerCapture = () => {}
  window.scrollBy = () => {}
  // (jsdom has no pointer events: the fields the drag reads are lost without this)
  window.PointerEvent ??= class extends MouseEvent {
    pointerId: number
    isPrimary: boolean
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init)
      this.pointerId = init.pointerId ?? 0
      this.isPrimary = init.isPrimary ?? false
    }
  } as never
  const place = (el: HTMLElement) =>
    el.style.order
      ? Number(el.style.order)
      : order.indexOf(el.dataset['gridId'] ?? '')
  Object.defineProperties(HTMLElement.prototype, {
    offsetTop: {
      get() {
        return place(this) * 100
      },
    },
    offsetHeight: { value: 90 },
    offsetWidth: { value: 200 },
  })
})
afterEach(() => {
  cleanup()
  onMoved.mockClear()
})

describe('useTeamDrag', () => {
  it('shows the order while it is dragged, and saves it once let go', () => {
    render(<List />)
    const handle = screen.getByText('a')
    fireEvent.pointerDown(handle, at(10))
    fireEvent.pointerMove(handle, at(110))
    expect(shown()).toBe('bacd')
    fireEvent.pointerMove(handle, at(210))
    expect(shown()).toBe('bcad')
    expect(onMoved).not.toHaveBeenCalled()
    fireEvent.pointerUp(handle, at(210))
    expect(onMoved).toHaveBeenCalledExactlyOnceWith(['b', 'c', 'a', 'd'], 'a')
    expect(screen.getByTestId('list').dataset['drag']).toBeUndefined()
  })

  it('saves nothing for a click, Escape, or a drag the browser takes over', () => {
    render(<List />)
    const handle = screen.getByText('a')
    fireEvent.pointerDown(handle, at(10))
    fireEvent.pointerUp(handle, at(10))
    fireEvent.pointerDown(handle, at(10))
    fireEvent.pointerMove(handle, at(110))
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.pointerUp(handle, at(110))
    fireEvent.pointerDown(handle, at(10))
    fireEvent.pointerMove(handle, at(110))
    fireEvent.pointerCancel(handle, at(110))
    expect(onMoved).not.toHaveBeenCalled()
  })

  it('does not leave its group, or start with another button', () => {
    render(<List />)
    const handle = screen.getByText('a')
    fireEvent.pointerDown(handle, at(10))
    fireEvent.pointerMove(handle, at(310))
    fireEvent.pointerUp(handle, at(310))
    fireEvent.pointerDown(handle, { ...at(10), button: 2 })
    fireEvent.pointerMove(handle, at(110))
    fireEvent.pointerUp(handle, at(110))
    expect(onMoved).not.toHaveBeenCalled()
  })

  it('scrolls the page near its edge, once the pointer has moved', () => {
    vi.useFakeTimers({
      toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
    })
    const scrollBy = vi.spyOn(window, 'scrollBy')
    const scrolled = () =>
      scrollBy.mock.calls.reduce((sum, call) => sum + Number(call[1]), 0)
    render(<List />)
    const handle = screen.getByText('a')
    fireEvent.pointerDown(handle, at(10))
    vi.advanceTimersByTime(500)
    expect(scrollBy).not.toHaveBeenCalled()
    fireEvent.pointerMove(handle, at(20))
    vi.advanceTimersByTime(500)
    expect(scrolled()).toBeLessThan(-400)
    expect(scrolled()).toBeGreaterThan(-500)
    fireEvent.pointerUp(handle, at(20))
    scrollBy.mockClear()
    vi.advanceTimersByTime(500)
    expect(scrollBy).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('moves with the arrow keys, Home and End, up to the ends', () => {
    render(<List />)
    const press = (name: string, key: string) => {
      onMoved.mockClear()
      fireEvent.keyDown(screen.getByText(name), { key })
      return onMoved.mock.calls[0]?.[0].join('')
    }
    expect(press('a', 'ArrowDown')).toBe('bacd')
    expect(press('b', 'ArrowLeft')).toBe('bacd')
    expect(press('a', 'End')).toBe('bcad')
    expect(press('c', 'Home')).toBe('cabd')
    expect(press('a', 'ArrowUp')).toBeUndefined()
    expect(press('c', 'ArrowRight')).toBeUndefined()
    expect(press('d', 'Home')).toBeUndefined()
    expect(press('a', 'x')).toBeUndefined()
  })
})
