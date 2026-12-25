import { Box } from '@mui/material'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import {
  createContext,
  memo,
  startTransition,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

/** Rows kept ready above and below the screen (px), so a quick scroll meets no gap */
const OVERSCAN = 600
/** With this much left of them (px), the next ones can still be drawn between the frames of a scroll */
const READY = 350
/** After the last move of a scroll (ms), the cards feel the pointer again */
const SETTLED = 120
/** The width of the page's column (px), known before anything in it is laid out */
export const PageWidth = createContext<number | undefined>(undefined)

/**
 * A grid of cards of one height that holds only the rows near the screen: a list of thousands
 * opens, sorts and scrolls like a short one, and the scrollbar shows its true length. `children`
 * renders one card (a stable callback: a card is then not rendered again by scrolling).
 * `rowHeight` by the cards' width: a row still grows with a card that needs more (large text).
 * With `fillsPage` its first cards are drawn along with the page (also ahead of time, out of
 * sight), not once the grid is measured.
 */
export function VirtualGrid({
  ids,
  minWidth,
  rowHeight,
  gap = 12,
  fillsPage = false,
  moving,
  children,
}: {
  ids: readonly string[]
  /** As many columns as fit cards of at least this width (`Infinity`: one) */
  minWidth: number
  rowHeight: number | ((cardWidth: number) => number)
  gap?: number
  /** As wide as the page's column, near its top */
  fillsPage?: boolean
  /** The card being dragged, and the order the list would have if it were let go now */
  moving?: { id: string; order: readonly string[] }
  children: (id: string) => ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const shield = useRef<HTMLDivElement>(null)
  const pageWidth = useContext(PageWidth)
  const [width, setWidth] = useState(fillsPage ? pageWidth : undefined)
  const measured = useRef(width)
  const layout = useCallback(
    (width: number) => {
      const columns = Math.max(1, Math.floor((width + gap) / (minWidth + gap)))
      const height =
        typeof rowHeight === 'number'
          ? rowHeight
          : Math.ceil(rowHeight((width + gap) / columns - gap))
      return { columns, height, step: height + gap }
    },
    [gap, minWidth, rowHeight]
  )
  const { columns, height, step } = layout(width ?? 0)
  const [{ first, last }, setRows] = useState(() => ({
    first: 0,
    last: width ? Math.ceil(window.innerHeight / step) : 0,
  }))
  const rowCount = Math.ceil(ids.length / columns)
  const count = useRef(ids.length)
  count.current = ids.length
  /** The rows on the page */
  const drawn = useRef({ first, last })
  useLayoutEffect(() => {
    drawn.current = { first, last }
  })

  /** Draws the rows `around` the screen: at once if some within `margin` of it are missing */
  const update = useCallback(
    (margin: number, around: number) => {
      const el = ref.current
      if (!el) return
      const width = el.clientWidth
      if (width !== measured.current) setWidth(width)
      measured.current = width
      const { columns, step } = layout(width)
      const { top } = el.getBoundingClientRect()
      const rowsWithin = (margin: number) => {
        const above = Math.max(0, Math.floor((-top - margin) / step))
        const below = Math.ceil((window.innerHeight - top + margin) / step)
        // (one of several grids, all of it above the screen: none of its rows)
        const first = above * columns < count.current ? above : 0
        return { first, last: first < above ? 0 : Math.max(first, below) }
      }
      const { first, last } = rowsWithin(around)
      const draw = () =>
        setRows((rows) =>
          rows.first === first && rows.last === last ? rows : { first, last }
        )
      const need = rowsWithin(margin)
      const rowCount = Math.ceil(count.current / columns)
      if (
        drawn.current.first > need.first ||
        drawn.current.last < Math.min(need.last, rowCount)
      )
        draw()
      else if (around > margin) startTransition(draw)
    },
    [layout]
  )

  useLayoutEffect(() => {
    // (cards that pass under a resting pointer would each light up and open their tooltips)
    let settled: ReturnType<typeof setTimeout> | undefined
    const cover = (on: boolean) => {
      if (shield.current) shield.current.style.display = on ? 'block' : 'none'
    }
    const follow = () => update(READY, OVERSCAN)
    const onScroll = () => {
      follow()
      cover(true)
      clearTimeout(settled)
      settled = setTimeout(cover, SETTLED, false)
    }
    // (of the page or a dialog: whatever scrolls)
    document.addEventListener('scroll', onScroll, {
      passive: true,
      capture: true,
    })
    window.addEventListener('resize', follow)
    // What is on screen comes first. The rest follows the first word of the observer: that comes
    // just before the paint, so what it starts runs after it
    let opened = true
    const start = () => update(0, OVERSCAN)
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(() => {
            // (later: what is above the grid may grow or shrink too)
            if (opened) start()
            else follow()
            opened = false
          })
    if (observer && ref.current) {
      update(0, 0)
      observer.observe(ref.current)
      observer.observe(document.body)
    } else start()
    return () => {
      clearTimeout(settled)
      cover(false)
      document.removeEventListener('scroll', onScroll, { capture: true })
      window.removeEventListener('resize', follow)
      observer?.disconnect()
    }
  }, [update])

  const placed = moving?.order ?? ids
  const start = Math.min(first, Math.max(0, rowCount - 1))
  const near = placed.slice(start * columns, last * columns)
  // (the card being dragged is drawn wherever the page is scrolled to: its handle has the pointer.
  // The elements stay in their order meanwhile, each with its place in the grid)
  const cells = moving
    ? ids.filter((id) => id === moving.id || near.includes(id))
    : near
  const place = (id: string) => {
    const at = placed.indexOf(id)
    return { row: Math.floor(at / columns), column: at % columns }
  }
  const from = moving ? Math.min(start, place(moving.id).row) : start
  /** A click that comes before the scroll has settled still reaches its card */
  const passOn = (e: ReactMouseEvent<HTMLElement>) => {
    e.stopPropagation()
    e.currentTarget.style.display = 'none'
    document
      .elementFromPoint(e.clientX, e.clientY)
      ?.dispatchEvent(new MouseEvent('click', e.nativeEvent))
  }
  return (
    <Box
      ref={ref}
      // (the rows are placed here: the browser would scroll the page along with a card it holds on to)
      sx={{ position: 'relative', overflowAnchor: 'none' }}
      style={{ height: Math.max(0, rowCount * step - gap) }}
    >
      {width !== undefined && (
        <ul
          style={{
            margin: 0,
            padding: 0,
            listStyle: 'none',
            position: 'absolute',
            left: 0,
            right: 0,
            top: from * step,
            display: 'grid',
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            gridAutoRows:
              typeof rowHeight === 'number'
                ? height
                : `minmax(${height}px, auto)`,
            gap,
          }}
        >
          {cells.map((id) => (
            <Cell
              key={id}
              id={id}
              {...(moving && {
                row: place(id).row - from + 1,
                column: place(id).column + 1,
              })}
              render={children}
            />
          ))}
        </ul>
      )}
      <Box
        ref={shield}
        aria-hidden
        onClick={passOn}
        sx={{ position: 'absolute', inset: 0, zIndex: 2 }}
        style={{ display: 'none' }}
      />
    </Box>
  )
}

const Cell = memo(function Cell({
  id,
  row,
  column,
  render,
}: {
  id: string
  row?: number
  column?: number
  render: (id: string) => ReactNode
}) {
  // (a card that only changes its place is not rendered again)
  const card = useMemo(() => render(id), [id, render])
  return (
    <li
      data-grid-id={id}
      style={{ minWidth: 0, gridRow: row, gridColumn: column }}
    >
      {card}
    </li>
  )
})
