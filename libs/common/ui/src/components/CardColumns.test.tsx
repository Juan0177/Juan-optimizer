import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CardColumns } from './CardColumns'

let resized: () => void
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(onResize: () => void) {
        resized = onResize
      }
      observe() {}
      disconnect() {}
    }
  )
  // (jsdom does not work out the gap: it is written with a CSS variable)
  const computed = window.getComputedStyle.bind(window)
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => {
    const style = computed(el)
    return {
      height: style.height,
      rowGap: '8px',
      getPropertyValue: (name: string) => style.getPropertyValue(name),
    } as CSSStyleDeclaration
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** Cards of these heights in two columns */
const Cards = ({ heights }: { heights: Record<string, number> }) => (
  <CardColumns columns={2}>
    {Object.entries(heights).map(([name, height]) => (
      <div key={name} style={{ height }}>
        {name}
      </div>
    ))}
  </CardColumns>
)
const columnsOf = (...names: string[]) =>
  names.map((name) => screen.getByText(name).style.order)

describe('cards in columns', () => {
  it('go under the shortest column so far', () => {
    render(<Cards heights={{ a: 100, b: 40, c: 30, d: 50 }} />)
    expect(columnsOf('a', 'b', 'c', 'd')).toEqual(['1', '2', '2', '2'])
    // (b, c and d, and the gaps between them)
    expect(screen.getByText('a').parentElement!.style.height).toBe('136px')
  })

  it('move when one grows, unless one was clicked in', () => {
    const { rerender } = render(<Cards heights={{ a: 100, b: 40, c: 30 }} />)
    expect(columnsOf('c')).toEqual(['2'])
    rerender(<Cards heights={{ a: 100, b: 140, c: 30 }} />)
    expect(columnsOf('c')).toEqual(['1'])

    fireEvent.pointerDown(screen.getByText('b'))
    screen.getByText('a').style.height = '300px'
    resized()
    expect(columnsOf('a', 'b', 'c')).toEqual(['1', '2', '1'])
    expect(screen.getByText('a').parentElement!.style.height).toBe('338px')
  })

  it('are placed anew when there is another one', () => {
    const { rerender } = render(<Cards heights={{ a: 100, b: 40, c: 30 }} />)
    fireEvent.pointerDown(screen.getByText('b'))
    rerender(<Cards heights={{ a: 100, b: 140, c: 30, d: 10 }} />)
    expect(columnsOf('c', 'd')).toEqual(['1', '1'])
  })
})
