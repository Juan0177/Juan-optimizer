import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Profiler } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PageWidth, VirtualGrid } from './VirtualGrid'

const ids = Array.from({ length: 1000 }, (_, i) => `id ${i}`)
let width = 0
let top = 0
const shown = () => screen.getAllByRole('listitem').map((li) => li.textContent)

describe('VirtualGrid', () => {
  beforeEach(() => {
    width = 1000
    top = 0
    vi.stubGlobal('innerHeight', 800)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(
      () => width
    )
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ top }) as DOMRect
    )
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  const scrollTo = (y: number) =>
    act(() => {
      top = -y
      document.dispatchEvent(new Event('scroll'))
    })

  it('holds only the rows near the screen, at the full height of the list', () => {
    const card = vi.fn((id: string) => <span>{id}</span>)
    const { container } = render(
      <VirtualGrid ids={ids} minWidth={240} rowHeight={100} gap={10}>
        {card}
      </VirtualGrid>
    )
    // 4 columns: 250 rows of 100 with 10 between
    expect((container.firstChild as HTMLElement).style.height).toBe('27490px')
    expect(shown()[0]).toBe('id 0')
    expect(shown()).toHaveLength(13 * 4)

    scrollTo(11000)
    expect(shown()[0]).toBe(`id ${94 * 4}`)
    expect(shown()).toHaveLength((113 - 94) * 4)

    // the cards that stay on the page are not rendered again
    card.mockClear()
    scrollTo(11110)
    expect(card).toHaveBeenCalledTimes(4)
  })

  it('draws the rows on screen first, and those around them once they are painted', () => {
    let painting = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(changed: () => void) {
          painting = changed
        }
        observe() {}
        disconnect() {}
      }
    )
    const counts: number[] = []
    render(
      <Profiler
        id="grid"
        onRender={() => counts.push(document.querySelectorAll('li').length)}
      >
        <VirtualGrid ids={ids} minWidth={240} rowHeight={100} gap={10}>
          {(id) => <span>{id}</span>}
        </VirtualGrid>
      </Profiler>
    )
    // (measured, then 8 rows)
    expect(counts).toEqual([0, 8 * 4])
    act(() => painting())
    expect(counts).toEqual([0, 8 * 4, 13 * 4])
    // what is above it shrinks: the rows follow
    act(() => {
      top = -1000
      painting()
    })
    expect(shown()[0]).toBe(`id ${3 * 4}`)
  })

  it('has its first cards from the start where it is as wide as the page', () => {
    const grid = (fillsPage: boolean) => (
      <PageWidth.Provider value={1000}>
        <VirtualGrid
          ids={ids}
          minWidth={240}
          rowHeight={100}
          gap={10}
          fillsPage={fillsPage}
        >
          {(id) => <span>{id}</span>}
        </VirtualGrid>
      </PageWidth.Provider>
    )
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const firstCards = (fillsPage: boolean) =>
      renderToString(grid(fillsPage)).split('<li').length - 1
    expect(firstCards(true)).toBe(8 * 4)
    // (in a dialog the page's width says nothing)
    expect(firstCards(false)).toBe(0)

    // the width it finds is the one it keeps
    width = 500
    const { container } = render(grid(true))
    expect((container.firstChild as HTMLElement).style.height).toBe('54990px')
    expect(shown()).toHaveLength(13 * 2)
  })

  it('shows the last rows when the list gets shorter than the place it is scrolled to', () => {
    const grid = (ids: string[]) => (
      <VirtualGrid ids={ids} minWidth={240} rowHeight={100} gap={10}>
        {(id) => <span>{id}</span>}
      </VirtualGrid>
    )
    const { rerender } = render(grid(ids))
    scrollTo(20000)
    rerender(grid(ids.slice(0, 6)))
    expect(shown()).toEqual(['id 4', 'id 5'])
  })

  it('keeps its cards from being what the browser holds the scroll place by', () => {
    const { container } = render(
      <VirtualGrid ids={ids} minWidth={240} rowHeight={100}>
        {(id) => <span>{id}</span>}
      </VirtualGrid>
    )
    const grid = container.firstChild as HTMLElement
    expect(getComputedStyle(grid).getPropertyValue('overflow-anchor')).toBe(
      'none'
    )
  })

  it('keeps the pointer off the cards while it scrolls, but not a click', () => {
    vi.useFakeTimers()
    const onClick = vi.fn()
    const { container } = render(
      <VirtualGrid ids={ids} minWidth={240} rowHeight={100}>
        {(id) => (
          <button type="button" onClick={() => onClick(id)}>
            {id}
          </button>
        )}
      </VirtualGrid>
    )
    const shield = container.querySelector<HTMLElement>('[aria-hidden]')!
    expect(shield.style.display).toBe('none')
    scrollTo(20)
    expect(shield.style.display).toBe('block')
    act(() => void vi.advanceTimersByTime(100))
    scrollTo(40)
    act(() => void vi.advanceTimersByTime(100))
    expect(shield.style.display).toBe('block')
    act(() => void vi.advanceTimersByTime(20))
    expect(shield.style.display).toBe('none')

    scrollTo(60)
    document.elementFromPoint = () => screen.getByText('id 2')
    fireEvent.click(shield)
    expect(onClick.mock.calls).toEqual([['id 2']])
    expect(shield.style.display).toBe('none')
    vi.useRealTimers()
  })

  it('has one column for cards of any width', () => {
    const { container } = render(
      <VirtualGrid
        ids={ids.slice(0, 8)}
        minWidth={Number.POSITIVE_INFINITY}
        rowHeight={100}
        gap={10}
      >
        {(id) => <span>{id}</span>}
      </VirtualGrid>
    )
    expect((container.firstChild as HTMLElement).style.height).toBe('870px')
  })

  it('draws none of its cards once all of it is far above the screen', () => {
    render(
      <VirtualGrid
        ids={ids.slice(0, 8)}
        minWidth={240}
        rowHeight={100}
        gap={10}
      >
        {(id) => <span>{id}</span>}
      </VirtualGrid>
    )
    scrollTo(800)
    expect(shown()).toEqual(['id 4', 'id 5', 'id 6', 'id 7'])
    scrollTo(5000)
    expect(screen.queryAllByRole('listitem')).toEqual([])
    scrollTo(0)
    expect(shown()).toHaveLength(8)
  })

  it('keeps the card being moved, its element where it was, wherever the page is', () => {
    const grid = (order: string[]) => (
      <VirtualGrid
        ids={ids}
        minWidth={240}
        rowHeight={100}
        gap={10}
        moving={{ id: 'id 1', order }}
      >
        {(id) => <span>{id}</span>}
      </VirtualGrid>
    )
    const { rerender } = render(grid(ids))
    const card = () => screen.getByText('id 1').parentElement!
    const place = (id: string) => {
      const { gridRow, gridColumn } = screen.getByText(id).parentElement!.style
      return [gridRow, gridColumn]
    }
    const element = card()
    rerender(grid(['id 0', 'id 2', 'id 3', 'id 1', ...ids.slice(4)]))
    expect(shown().slice(0, 4)).toEqual(ids.slice(0, 4))
    expect(['id 0', 'id 2', 'id 3', 'id 1', 'id 4'].map(place)).toEqual([
      ['1', '1'],
      ['1', '2'],
      ['1', '3'],
      ['1', '4'],
      ['2', '1'],
    ])

    // far from the screen: it and the rows near the screen, none between
    scrollTo(3000)
    expect(card()).toBe(element)
    expect(place('id 1')).toEqual(['1', '4'])
    const near = shown().filter((id) => id !== 'id 1')
    expect(near).toEqual(ids.slice(21 * 4, 40 * 4))
    expect(place(near[0]!)).toEqual(['22', '1'])
  })

  it('does not render a card again that only changes its place', () => {
    const card = vi.fn((id: string) => <span>{id}</span>)
    const grid = (order: string[]) => (
      <VirtualGrid
        ids={ids}
        minWidth={240}
        rowHeight={100}
        moving={{ id: 'id 1', order }}
      >
        {card}
      </VirtualGrid>
    )
    const { rerender } = render(grid(ids))
    card.mockClear()
    rerender(grid(['id 0', 'id 2', 'id 3', 'id 1', ...ids.slice(4)]))
    expect(card).not.toHaveBeenCalled()
  })

  it('takes the row height from the width of the cards', () => {
    const rowHeight = vi.fn((cardWidth: number) => cardWidth / 2)
    const { container } = render(
      <VirtualGrid
        ids={ids.slice(0, 8)}
        minWidth={240}
        rowHeight={rowHeight}
        gap={10}
      >
        {(id) => <span>{id}</span>}
      </VirtualGrid>
    )
    expect(rowHeight).toHaveBeenLastCalledWith(242.5)
    // two rows of 122 (rounded up) and the gap between
    expect((container.firstChild as HTMLElement).style.height).toBe('254px')

    act(() => {
      width = 300
      window.dispatchEvent(new Event('resize'))
    })
    expect(rowHeight).toHaveBeenLastCalledWith(300)
    expect((container.firstChild as HTMLElement).style.height).toBe('1270px')
  })
})
