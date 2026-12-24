import type { Breakpoint } from '@mui/material'
import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import { useLayoutEffect, useRef } from 'react'

type Placed = { count: number; columns: Map<Element, number>; used: boolean }

/**
 * Cards of different heights in columns, each under the shortest so far. In place when they are
 * first painted (MUI's Masonry: a frame or more later), and once clicked in they keep their column,
 * so opening one only moves those under it.
 */
export function CardColumns({
  columns,
  spacing = 1,
  children,
}: {
  columns: number | Partial<Record<Breakpoint, number>>
  /** Between the cards, in the theme's spacing */
  spacing?: number
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const placed = useRef<Placed>({ count: 0, columns: new Map(), used: false })
  const most = Math.max(
    ...(typeof columns === 'number' ? [columns] : Object.values(columns))
  )
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const cards: HTMLElement[] = []
    const breaks: HTMLElement[] = []
    for (const child of el.children as HTMLCollectionOf<HTMLElement>)
      (child.dataset['break'] ? breaks : cards).push(child)
    const place = () => {
      placed.current = placeCards(el, cards, breaks, placed.current)
    }
    place()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(place)
    for (const card of cards) observer.observe(card)
    return () => observer.disconnect()
  })
  const used = () => {
    placed.current.used = true
  }
  return (
    <Box
      ref={ref}
      onPointerDownCapture={used}
      onKeyDownCapture={used}
      sx={(theme) => ({
        '--columns': columns,
        '--gap': theme.spacing(spacing),
        display: 'flex',
        flexFlow: 'column wrap',
        alignContent: 'flex-start',
        // (a break between two columns has the gap on both sides)
        gap: 'var(--gap) calc(var(--gap) / 2)',
        '& > *': {
          minWidth: 0,
          width:
            'calc((100% - (var(--columns) - 1) * var(--gap)) / var(--columns))',
        },
        '& > [data-break]': { flexBasis: '100%', width: 0 },
      })}
    >
      {children}
      {Array.from({ length: most - 1 }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the break after column i
        <span key={`break${i}`} data-break={i + 1} aria-hidden />
      ))}
    </Box>
  )
}

function placeCards(
  el: HTMLElement,
  cards: readonly HTMLElement[],
  breaks: readonly HTMLElement[],
  last: Placed
): Placed {
  const style = getComputedStyle(el)
  const count = Number(style.getPropertyValue('--columns')) || 1
  const gap = Number.parseFloat(style.rowGap) || 0
  const keep =
    last.used &&
    last.count === count &&
    last.columns.size === cards.length &&
    cards.every((card) => last.columns.has(card))
  const heights = new Array<number>(count).fill(0)
  const columns = new Map<Element, number>()
  for (const card of cards) {
    const column =
      (keep ? last.columns.get(card) : undefined) ??
      heights.indexOf(Math.min(...heights))
    columns.set(card, column)
    // (its laid out height: a dialog opening scales what is measured on screen)
    const height = Number.parseFloat(getComputedStyle(card).height) || 0
    heights[column] += (heights[column] && gap) + Math.ceil(height)
    card.style.order = `${column + 1}`
  }
  for (const [i, line] of breaks.entries()) {
    line.style.order = `${i + 1}`
    line.style.display = i < count - 1 ? '' : 'none'
  }
  el.style.height = count > 1 ? `${Math.max(...heights)}px` : ''
  return { count, columns, used: last.used }
}
