// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { moveMember, useMemberDrag } from './useMemberDrag'

const onMove = vi.fn()
const onOpen = vi.fn()
const team = ['a', 'b', 'c', 'd']

/** A row of places 100 px wide; '' is an empty one */
function Party({
  members = team,
  movable = true,
}: {
  members?: string[]
  movable?: boolean
}) {
  const { partyProps, memberProps, placeStyle } = useMemberDrag({
    filled: members.map(Boolean),
    onMove: movable ? onMove : undefined,
  })
  return (
    <div {...partyProps} data-testid="party">
      {members.map((name, i) =>
        name ? (
          <button
            key={name}
            type="button"
            onClick={() => onOpen(name)}
            {...memberProps(i)}
          >
            {name}
            <i className="picture" />
          </button>
        ) : (
          <i key={`${i}_empty`} style={placeStyle(i)} />
        )
      )}
    </div>
  )
}
const at = (x: number, more = {}) => ({
  clientX: x,
  clientY: 10,
  pointerId: 1,
  isPrimary: true,
  button: 0,
  buttons: 1,
  ...more,
})
const children = () =>
  [...screen.getByTestId('party').children] as HTMLElement[]
const placeOf = (el: HTMLElement) =>
  el.style.order ? Number(el.style.order) : children().indexOf(el)
const shown = () =>
  children()
    .sort((x, y) => placeOf(x) - placeOf(y))
    .map((el) => el.textContent || '-')
    .join('')

beforeAll(() => {
  HTMLElement.prototype.setPointerCapture = () => {}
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
  Object.defineProperties(HTMLElement.prototype, {
    offsetLeft: {
      configurable: true,
      get() {
        return placeOf(this) * 100
      },
    },
    offsetWidth: { configurable: true, value: 90 },
  })
})
afterEach(() => {
  cleanup()
  onMove.mockClear()
  onOpen.mockClear()
})

describe('moveMember', () => {
  it('moves one, and those between by one', () => {
    const all = [0, 1, 2, 3]
    expect(moveMember(all, all, 3, 0)).toEqual([3, 0, 1, 2])
    expect(moveMember(all, all, 0, 2)).toEqual([1, 2, 0, 3])
    expect(moveMember(all, all, 1, 1)).toEqual(all)
  })
  it('leaves empty places where they are', () => {
    expect(moveMember([0, 1, 2, 3], [0, 2, 3], 3, 0)).toEqual([3, 1, 0, 2])
  })
})

describe('useMemberDrag', () => {
  it('shows the order while a member is dragged, and saves it once let go', () => {
    render(<Party />)
    const a = screen.getByText('a')
    fireEvent.pointerDown(a, at(10))
    fireEvent.pointerMove(a, at(120))
    expect(shown()).toBe('bacd')
    fireEvent.pointerMove(a, at(300))
    expect(shown()).toBe('bcda')
    expect(onMove).not.toHaveBeenCalled()
    fireEvent.pointerUp(a, at(300))
    expect(onMove.mock.calls).toEqual([[[1, 2, 3, 0]]])
    expect(a.style.transform).toBe('')
  })

  it('has the member follow the pointer, within the row', () => {
    render(<Party />)
    const a = screen.getByText('a')
    fireEvent.pointerDown(a, at(10))
    fireEvent.pointerMove(a, at(40))
    expect(a.style.transform).toBe('translateX(30px)')
    // (in the second place now: 20 px past it)
    fireEvent.pointerMove(a, at(130))
    expect(a.style.transform).toBe('translateX(20px)')
    fireEvent.pointerMove(a, at(900))
    expect(shown()).toBe('bcda')
    expect(Number.parseFloat(a.style.transform.slice(11))).toBeLessThan(20)
  })

  it('leaves a click a click, and opens no member after a drag', () => {
    vi.useFakeTimers()
    render(<Party />)
    const a = screen.getByText('a')
    fireEvent.pointerDown(a, at(10))
    fireEvent.pointerMove(a, at(14))
    fireEvent.pointerUp(a, at(14))
    fireEvent.click(a)
    expect(onOpen.mock.calls).toEqual([['a']])
    expect(onMove).not.toHaveBeenCalled()

    fireEvent.pointerDown(a, at(10))
    fireEvent.pointerMove(a, at(120))
    fireEvent.pointerUp(a, at(120))
    fireEvent.click(a)
    expect(onOpen).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(500)
    fireEvent.click(a)
    expect(onOpen).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('saves nothing for a member put back, by Escape or by a scroll', () => {
    render(<Party />)
    const b = screen.getByText('b')
    fireEvent.pointerDown(b, at(110))
    fireEvent.pointerMove(b, at(10))
    expect(shown()).toBe('bacd')
    fireEvent.pointerMove(b, at(110))
    fireEvent.pointerUp(b, at(110))

    fireEvent.pointerDown(b, at(110))
    fireEvent.pointerMove(b, at(10))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(shown()).toBe('abcd')
    fireEvent.pointerMove(b, at(10))
    fireEvent.pointerUp(b, at(10))

    fireEvent.pointerDown(b, at(110))
    fireEvent.pointerMove(b, at(10))
    fireEvent.pointerCancel(b, at(10))
    expect(shown()).toBe('abcd')
    expect(onMove).not.toHaveBeenCalled()
  })

  it('opens no member when a drag given up is let go later', () => {
    vi.useFakeTimers()
    render(<Party />)
    const b = screen.getByText('b')
    fireEvent.pointerDown(b, at(110))
    fireEvent.pointerMove(b, at(10))
    fireEvent.keyDown(window, { key: 'Escape' })
    vi.advanceTimersByTime(2000)
    fireEvent.pointerUp(b, at(10))
    fireEvent.click(b)
    expect(onOpen).not.toHaveBeenCalled()
    vi.advanceTimersByTime(500)
    fireEvent.click(b)
    expect(onOpen).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it('goes with a finger on a picture, which had it first', () => {
    render(<Party />)
    const a = screen.getByText('a')
    const picture = a.querySelector('.picture')!
    fireEvent.pointerDown(picture, at(10))
    fireEvent.pointerMove(picture, at(40))
    // (the member takes the finger over)
    fireEvent.lostPointerCapture(picture, at(40))
    fireEvent.pointerMove(a, at(120))
    expect(shown()).toBe('bacd')
    fireEvent.pointerUp(a, at(120))
    expect(onMove).toHaveBeenCalledTimes(1)

    fireEvent.pointerDown(picture, at(110))
    fireEvent.pointerMove(picture, at(10))
    fireEvent.lostPointerCapture(a, at(10))
    fireEvent.pointerUp(a, at(10))
    expect(onMove).toHaveBeenCalledTimes(1)
  })

  it('goes with a pointer that is off the member at once', () => {
    render(<Party />)
    const [a, b] = [screen.getByText('a'), screen.getByText('b')]
    fireEvent.pointerDown(a, at(88))
    fireEvent.pointerMove(b, at(190))
    expect(shown()).toBe('bacd')
    fireEvent.pointerUp(document.body, at(190))
    expect(onMove.mock.calls).toEqual([[[1, 0, 2, 3]]])
  })

  it('is over once let go, off the member or out of sight', () => {
    render(<Party />)
    const a = screen.getByText('a')
    fireEvent.pointerDown(a, at(88))
    fireEvent.pointerUp(document.body, at(92))
    fireEvent.pointerMove(a, at(10))
    expect(a.style.transform).toBe('')

    fireEvent.pointerDown(a, at(88))
    fireEvent.pointerMove(a, at(10, { buttons: 0 }))
    fireEvent.pointerMove(a, at(300))
    expect(a.style.transform).toBe('')

    fireEvent.pointerDown(a, at(10))
    fireEvent.pointerMove(a, at(120))
    fireEvent.pointerMove(a, at(130, { buttons: 0 }))
    expect(shown()).toBe('abcd')
    expect(onMove).not.toHaveBeenCalled()
  })

  it('leaves nothing behind when its card goes in the middle of a drag', () => {
    render(<Party />)
    const a = screen.getByText('a')
    fireEvent.pointerDown(a, at(10))
    fireEvent.pointerMove(a, at(120))
    cleanup()
    fireEvent.pointerMove(document.body, at(200))
    fireEvent.pointerUp(document.body, at(200))
    expect(onMove).not.toHaveBeenCalled()
  })

  it('starts with the main button alone, and one pointer at a time', () => {
    render(<Party />)
    const a = screen.getByText('a')
    for (const other of [
      { button: 2 },
      { ctrlKey: true },
      { isPrimary: false },
    ]) {
      fireEvent.pointerDown(a, at(10, other))
      fireEvent.pointerMove(a, at(200, other))
      fireEvent.pointerUp(a, at(200, other))
    }
    expect(shown()).toBe('abcd')
    expect(onMove).not.toHaveBeenCalled()
  })

  it('moves among the members of a team that is not full', () => {
    render(<Party members={['a', '', 'c', 'd']} />)
    const d = screen.getByText('d')
    fireEvent.pointerDown(d, at(310))
    // (nearest to the empty place: the member next to it)
    fireEvent.pointerMove(d, at(190))
    expect(shown()).toBe('a-dc')
    fireEvent.pointerMove(d, at(10))
    expect(shown()).toBe('d-ac')
    fireEvent.pointerUp(d, at(10))
    expect(onMove.mock.calls).toEqual([[[3, 1, 0, 2]]])
  })

  it('moves the member in focus with Shift and the arrow keys', () => {
    render(<Party members={['a', '', 'c', 'd']} />)
    const c = screen.getByText('c')
    fireEvent.keyDown(c, { key: 'ArrowLeft' })
    expect(onMove).not.toHaveBeenCalled()
    fireEvent.keyDown(c, { key: 'ArrowLeft', shiftKey: true })
    expect(onMove).toHaveBeenLastCalledWith([2, 1, 0, 3])
    fireEvent.keyDown(c, { key: 'ArrowRight', shiftKey: true })
    expect(onMove).toHaveBeenLastCalledWith([0, 1, 3, 2])
    onMove.mockClear()
    fireEvent.keyDown(screen.getByText('a'), {
      key: 'ArrowLeft',
      shiftKey: true,
    })
    fireEvent.keyDown(screen.getByText('d'), {
      key: 'ArrowRight',
      shiftKey: true,
    })
    expect(onMove).not.toHaveBeenCalled()
  })

  it('does nothing where members stay in their places, or one is alone', () => {
    render(<Party movable={false} />)
    const a = screen.getByText('a')
    fireEvent.pointerDown(a, at(10))
    fireEvent.pointerMove(a, at(200))
    fireEvent.keyDown(a, { key: 'ArrowRight', shiftKey: true })
    expect(shown()).toBe('abcd')
    cleanup()
    render(<Party members={['a', '', '', '']} />)
    fireEvent.pointerDown(screen.getByText('a'), at(10))
    fireEvent.pointerMove(screen.getByText('a'), at(200))
    expect(screen.getByText('a').style.transform).toBe('')
    expect(onMove).not.toHaveBeenCalled()
  })
})
