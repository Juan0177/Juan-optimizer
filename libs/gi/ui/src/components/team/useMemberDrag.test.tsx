// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import type { MemberIds } from './useMemberDrag'
import { moveMember, useMemberDrag } from './useMemberDrag'

const onMove = vi.fn()
const onOpen = vi.fn()
const renders = vi.fn()
const team = ['a', 'b', 'c', 'd']

/** How wide the party is, in places of 100 × 100 px */
let columns = 4
/** Heights of the members (a list with others than 100 px) */
let heights: Record<string, number> = {}

/** The team's places, '' an empty one: saved at once, or with `saveLater` */
let saveLater: (() => void)[] | undefined
let put: (members: string[]) => void
function Party({
  members: initial = team,
  movable = true,
  accept = true,
}: {
  members?: string[]
  movable?: boolean
  accept?: boolean
}) {
  renders()
  const [members, setMembers] = useState(initial)
  put = setMembers
  const { partyProps, cardProps, gripProps, headProps } = useMemberDrag({
    ids: members.map((name) => name || undefined),
    onMove: movable
      ? (ids) => {
          onMove(ids.join(''))
          if (!accept) return false
          const left = [...ids]
          const save = () =>
            setMembers((all) => all.map((m) => m && left.shift()!))
          if (saveLater) saveLater.push(save)
          else save()
          return true
        }
      : undefined,
  })
  return (
    <div {...partyProps} data-testid="party">
      {members.map((name, i) =>
        name ? (
          <div key={name} data-name={name}>
            <button
              type="button"
              onClick={() => onOpen(name)}
              {...cardProps(name)}
            >
              {name}
              <i className="picture" />
            </button>
            <button
              type="button"
              aria-label={`grip ${name}`}
              {...gripProps(name)}
            />
            <b data-testid={`head ${name}`} {...headProps(name)}>
              {createPortal(<i data-testid={`menu ${name}`} />, document.body)}
            </b>
          </div>
        ) : (
          <i key={`${i}_empty`} />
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
const inOrder = () => children().sort((x, y) => placeOf(x) - placeOf(y))
const shown = () =>
  inOrder()
    .map((el) => el.dataset['name'] || '-')
    .join('')
const card = (name: string) =>
  children().find((el) => el.dataset['name'] === name)!
const spotOf = (el: HTMLElement) => {
  const place = placeOf(el)
  if (columns > 1)
    return { x: (place % columns) * 100, y: Math.floor(place / columns) * 100 }
  const before = inOrder().slice(0, place)
  return {
    x: 0,
    y: before.reduce((y, el) => y + (heights[el.dataset['name']!] ?? 100), 0),
  }
}
const inParty = (el: HTMLElement) =>
  el.parentElement?.dataset['testid'] === 'party'
/** The save comes once the new order is painted */
const saved = () => act(() => vi.advanceTimersByTime(60))

beforeAll(() => {
  HTMLElement.prototype.setPointerCapture = () => {}
  // (jsdom has no pointer events: the fields the drag reads are lost without this)
  window.PointerEvent ??= class extends MouseEvent {
    pointerId: number
    isPrimary: boolean
    pointerType: string
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init)
      this.pointerId = init.pointerId ?? 0
      this.isPrimary = init.isPrimary ?? false
      this.pointerType = init.pointerType ?? 'mouse'
    }
  } as never
  Object.defineProperties(HTMLElement.prototype, {
    offsetLeft: {
      configurable: true,
      get() {
        return inParty(this) ? spotOf(this).x : 0
      },
    },
    offsetTop: {
      configurable: true,
      get() {
        return inParty(this) ? spotOf(this).y : 0
      },
    },
  })
})
beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  onMove.mockClear()
  onOpen.mockClear()
  renders.mockClear()
  columns = 4
  heights = {}
  saveLater = undefined
})

describe('moveMember', () => {
  const ids: MemberIds = team
  it('moves one, and those between by one', () => {
    expect(moveMember(ids, 'd', 0)).toEqual(['d', 'a', 'b', 'c'])
    expect(moveMember(ids, 'a', 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveMember(ids, 'b', 1)).toEqual(ids)
  })
  it('leaves empty places where they are', () => {
    const some = ['a', undefined, 'c', 'd']
    expect(moveMember(some, 'd', 0)).toEqual(['d', undefined, 'a', 'c'])
    expect(moveMember(some, 'a', 3)).toEqual(['c', undefined, 'd', 'a'])
    expect(moveMember(some, 'a', 2)).toEqual(['c', undefined, 'a', 'd'])
  })
})

describe('useMemberDrag', () => {
  it('leaves the members where they are for a drag in a menu one of them opened', () => {
    render(<Party />)
    const menu = screen.getByTestId('menu a')
    fireEvent.pointerDown(menu, at(10))
    fireEvent.pointerMove(menu, at(300))
    fireEvent.pointerUp(menu, at(300))
    saved()
    expect(shown()).toBe('abcd')
    expect(onMove).not.toHaveBeenCalled()
  })
  it('shows the order while a member is dragged, and saves it once let go', () => {
    render(<Party />)
    const a = screen.getByText('a')
    fireEvent.pointerDown(a, at(10))
    fireEvent.pointerMove(a, at(120))
    expect(shown()).toBe('bacd')
    expect(card('a').hasAttribute('data-dragged')).toBe(true)
    fireEvent.pointerMove(a, at(300))
    expect(shown()).toBe('bcda')
    expect(renders).toHaveBeenCalledTimes(1)
    fireEvent.pointerUp(a, at(300))
    expect(onMove).not.toHaveBeenCalled()
    expect(shown()).toBe('bcda')
    expect(card('a').style.transform).toBe('')
    expect(card('a').hasAttribute('data-dragged')).toBe(false)
    saved()
    expect(onMove.mock.calls).toEqual([['bcda']])
    expect(shown()).toBe('bcda')
    expect(children().map((el) => el.style.order)).toEqual(['', '', '', ''])
  })

  it('has the member follow the pointer, within the row', () => {
    render(<Party />)
    const a = screen.getByText('a')
    fireEvent.pointerDown(a, at(10))
    fireEvent.pointerMove(a, at(40, { clientY: 60 }))
    expect(card('a').style.transform).toBe('translate(30px, 0px)')
    // (in the second place now: 20 px past it)
    fireEvent.pointerMove(a, at(130))
    expect(card('a').style.transform).toBe('translate(20px, 0px)')
    fireEvent.pointerMove(a, at(900))
    expect(shown()).toBe('bcda')
    expect(card('a').style.transform).toBe('translate(10px, 0px)')
  })

  it('goes to any place of a grid', () => {
    columns = 2
    render(<Party />)
    const grip = screen.getByLabelText('grip a')
    fireEvent.pointerDown(grip, at(10))
    fireEvent.pointerMove(grip, at(20, { clientY: 100 }))
    expect(shown()).toBe('bcad')
    expect(card('a').style.transform).toBe('translate(10px, -10px)')
    fireEvent.pointerMove(grip, at(120, { clientY: 100 }))
    expect(shown()).toBe('bcda')
    fireEvent.pointerMove(grip, at(120, { clientY: 10 }))
    expect(shown()).toBe('bacd')
    fireEvent.pointerUp(grip, at(120))
    saved()
    expect(onMove.mock.calls).toEqual([['bacd']])
  })

  it('stays put between members of other heights in a list', () => {
    columns = 1
    heights = { b: 300 }
    render(<Party />)
    const grip = screen.getByLabelText('grip a')
    fireEvent.pointerDown(grip, at(10))
    // (past the tall one is 300 px down: it goes there halfway, and is back there too)
    fireEvent.pointerMove(grip, at(10, { clientY: 155 }))
    expect(shown()).toBe('abcd')
    for (const y of [165, 166, 164, 170]) {
      fireEvent.pointerMove(grip, at(10, { clientY: y }))
      expect(shown()).toBe('bacd')
    }
    fireEvent.pointerMove(grip, at(10, { clientY: 155 }))
    expect(shown()).toBe('abcd')
    fireEvent.pointerUp(grip, at(10))
    saved()
    expect(onMove).not.toHaveBeenCalled()
  })

  it('leaves a click a click, and opens no member after a drag', () => {
    render(<Party />)
    const a = screen.getByText('a')
    fireEvent.pointerDown(a, at(10))
    fireEvent.pointerMove(a, at(14))
    fireEvent.pointerUp(a, at(14))
    fireEvent.click(a)
    expect(onOpen.mock.calls).toEqual([['a']])
    saved()
    expect(onMove).not.toHaveBeenCalled()

    fireEvent.pointerDown(a, at(10))
    fireEvent.pointerMove(a, at(120))
    fireEvent.pointerUp(a, at(120))
    fireEvent.click(a)
    expect(onOpen).toHaveBeenCalledTimes(1)
    act(() => vi.advanceTimersByTime(500))
    fireEvent.click(a)
    expect(onOpen).toHaveBeenCalledTimes(2)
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
    expect(card('b').style.transform).toBe('')
    fireEvent.pointerMove(b, at(10))
    expect(shown()).toBe('abcd')
    fireEvent.pointerUp(b, at(10))

    fireEvent.pointerDown(b, at(110))
    fireEvent.pointerMove(b, at(10))
    fireEvent.pointerCancel(b, at(10))
    expect(shown()).toBe('abcd')
    saved()
    expect(onMove).not.toHaveBeenCalled()
    expect(children().map((el) => el.style.order)).toEqual(['', '', '', ''])
  })

  it('opens no member when a drag given up is let go later, and can be dragged at once', () => {
    render(<Party />)
    const b = screen.getByText('b')
    fireEvent.pointerDown(b, at(110))
    fireEvent.pointerMove(b, at(10))
    fireEvent.keyDown(window, { key: 'Escape' })
    act(() => vi.advanceTimersByTime(2000))
    fireEvent.pointerUp(b, at(10))
    fireEvent.click(b)
    expect(onOpen).not.toHaveBeenCalled()
    fireEvent.pointerDown(b, at(110))
    fireEvent.pointerMove(b, at(10))
    expect(shown()).toBe('bacd')
    fireEvent.pointerUp(b, at(10))
    act(() => vi.advanceTimersByTime(500))
    fireEvent.click(b)
    expect(onOpen).toHaveBeenCalledTimes(1)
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
    saved()
    expect(onMove).toHaveBeenCalledTimes(1)

    fireEvent.pointerDown(picture, at(110))
    fireEvent.pointerMove(picture, at(10))
    fireEvent.lostPointerCapture(card('a'), at(10))
    fireEvent.pointerUp(a, at(10))
    saved()
    expect(onMove).toHaveBeenCalledTimes(1)
  })

  it('takes a finger by the grip or the card, not by the header, which scrolls', () => {
    render(<Party />)
    const finger = { pointerType: 'touch' }
    const drag = (el: Element, more: object) => {
      fireEvent.pointerDown(el, at(10, more))
      fireEvent.pointerMove(el, at(120, more))
      const now = shown()
      fireEvent.pointerCancel(el, at(120, more))
      return now
    }
    expect(drag(screen.getByTestId('head a'), finger)).toBe('abcd')
    expect(drag(screen.getByTestId('head a'), {})).toBe('bacd')
    expect(drag(screen.getByLabelText('grip a'), finger)).toBe('bacd')
    expect(drag(screen.getByText('a'), finger)).toBe('bacd')
  })

  it('goes with a pointer that is off the member at once', () => {
    render(<Party />)
    const [a, b] = [screen.getByText('a'), screen.getByText('b')]
    fireEvent.pointerDown(a, at(88))
    fireEvent.pointerMove(b, at(190))
    expect(shown()).toBe('bacd')
    fireEvent.pointerUp(document.body, at(190))
    saved()
    expect(onMove.mock.calls).toEqual([['bacd']])
  })

  it('is over once let go, off the member or out of sight', () => {
    render(<Party />)
    const a = screen.getByText('a')
    fireEvent.pointerDown(a, at(88))
    fireEvent.pointerUp(document.body, at(92))
    fireEvent.pointerMove(a, at(10))
    expect(card('a').style.transform).toBe('')

    fireEvent.pointerDown(a, at(88))
    fireEvent.pointerMove(a, at(10, { buttons: 0 }))
    fireEvent.pointerMove(a, at(300))
    expect(card('a').style.transform).toBe('')

    fireEvent.pointerDown(a, at(10))
    fireEvent.pointerMove(a, at(120))
    fireEvent.pointerMove(a, at(130, { buttons: 0 }))
    expect(shown()).toBe('abcd')
    saved()
    expect(onMove).not.toHaveBeenCalled()
  })

  it('leaves nothing behind when its card goes in the middle of a drag', () => {
    columns = 1
    render(<Party />)
    const a = screen.getByText('a')
    fireEvent.pointerDown(a, at(10))
    fireEvent.pointerMove(a, at(10, { clientY: 120 }))
    cleanup()
    fireEvent.pointerMove(document.body, at(200))
    fireEvent.pointerUp(document.body, at(200))
    fireEvent.scroll(window)
    act(() => vi.advanceTimersByTime(500))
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
    saved()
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
    saved()
    expect(onMove.mock.calls).toEqual([['dac']])
    expect(shown()).toBe('d-ac')
  })

  it('moves the member in focus with Shift and the arrow keys, or the arrow keys on its grip', () => {
    render(<Party members={['a', '', 'c', 'd']} />)
    const press = (el: Element, key: string, shiftKey = false) => {
      fireEvent.keyDown(el, { key, shiftKey })
      const now = shown()
      saved()
      return now
    }
    const c = screen.getByText('c')
    expect(press(c, 'ArrowLeft')).toBe('a-cd')
    expect(press(c, 'ArrowLeft', true)).toBe('c-ad')
    expect(press(c, 'ArrowLeft', true)).toBe('c-ad')
    expect(press(c, 'ArrowRight', true)).toBe('a-cd')
    const grip = screen.getByLabelText('grip c')
    expect(press(grip, 'ArrowDown')).toBe('a-dc')
    expect(press(grip, 'ArrowRight')).toBe('a-dc')
    expect(press(grip, 'ArrowUp')).toBe('a-cd')
    expect(press(grip, 'Enter')).toBe('a-cd')
    expect(onMove.mock.calls).toEqual([['cad'], ['acd'], ['adc'], ['acd']])
  })

  it('goes on from the order shown while the last move is still being saved', () => {
    saveLater = []
    render(<Party />)
    const drag = (name: string, from: number, to: number) => {
      const el = screen.getByText(name)
      fireEvent.pointerDown(el, at(from))
      fireEvent.pointerMove(el, at(to))
      fireEvent.pointerUp(el, at(to))
    }
    drag('a', 10, 310)
    saved()
    expect(shown()).toBe('bcda')
    // the next one is under way when the first is on the page
    const b = screen.getByText('b')
    fireEvent.pointerDown(b, at(10))
    fireEvent.pointerMove(b, at(110))
    expect(shown()).toBe('cbda')
    act(() => saveLater!.shift()!())
    expect(shown()).toBe('cbda')
    expect(card('b').hasAttribute('data-dragged')).toBe(true)
    fireEvent.pointerUp(b, at(110))
    saved()
    expect(onMove.mock.calls).toEqual([['bcda'], ['cbda']])
    act(() => saveLater!.shift()!())
    expect(shown()).toBe('cbda')
    act(() => vi.advanceTimersByTime(2000))
    expect(shown()).toBe('cbda')
    expect(children().map((el) => el.style.order)).toEqual(['', '', '', ''])
  })

  it('shows the later of two moves while the first arrives', () => {
    saveLater = []
    render(<Party />)
    const grip = screen.getByLabelText('grip a')
    fireEvent.keyDown(grip, { key: 'ArrowRight' })
    fireEvent.keyDown(grip, { key: 'ArrowRight' })
    expect(shown()).toBe('bcad')
    saved()
    expect(onMove.mock.calls).toEqual([['bacd'], ['bcad']])
    act(() => saveLater!.shift()!())
    expect(shown()).toBe('bcad')
    act(() => saveLater!.shift()!())
    expect(shown()).toBe('bcad')
  })

  it('follows the team when it changes elsewhere', () => {
    saveLater = []
    render(<Party />)
    // moved in another tab while this one's move is on its way
    fireEvent.keyDown(screen.getByLabelText('grip a'), { key: 'ArrowRight' })
    saved()
    act(() => put(['d', 'c', 'b', 'a']))
    act(() => vi.advanceTimersByTime(1000))
    expect(shown()).toBe('dcba')

    // a member gone in the middle of a drag
    const d = screen.getByText('d')
    fireEvent.pointerDown(d, at(10))
    fireEvent.pointerMove(d, at(120))
    expect(shown()).toBe('cdba')
    act(() => put(['d', 'c', '', 'a']))
    expect(shown()).toBe('dc-a')
    expect(card('d').hasAttribute('data-dragged')).toBe(false)
    expect(card('d').style.transform).toBe('')
    fireEvent.pointerUp(d, at(120))
    saved()
    expect(onMove).toHaveBeenCalledTimes(1)
  })

  it('is back in the old order when it can’t be saved', () => {
    render(<Party accept={false} />)
    fireEvent.keyDown(screen.getByLabelText('grip a'), { key: 'ArrowRight' })
    expect(shown()).toBe('bacd')
    saved()
    expect(shown()).toBe('abcd')
  })

  it('is given up when the team is locked in the middle of it', () => {
    const { rerender } = render(<Party />)
    const a = screen.getByText('a')
    fireEvent.pointerDown(a, at(10))
    fireEvent.pointerMove(a, at(120))
    rerender(<Party movable={false} />)
    fireEvent.pointerUp(a, at(120))
    expect(shown()).toBe('abcd')
    saved()
    expect(onMove).not.toHaveBeenCalled()
  })

  it('does nothing where members stay in their places, or one is alone', () => {
    render(<Party movable={false} />)
    const a = screen.getByText('a')
    expect(screen.getByLabelText<HTMLButtonElement>('grip a').disabled).toBe(
      true
    )
    fireEvent.pointerDown(a, at(10))
    fireEvent.pointerMove(a, at(200))
    fireEvent.keyDown(a, { key: 'ArrowRight', shiftKey: true })
    expect(shown()).toBe('abcd')
    cleanup()
    render(<Party members={['a', '', '', '']} />)
    fireEvent.pointerDown(screen.getByText('a'), at(10))
    fireEvent.pointerMove(screen.getByText('a'), at(200))
    expect(card('a').style.transform).toBe('')
    saved()
    expect(onMove).not.toHaveBeenCalled()
  })
})
