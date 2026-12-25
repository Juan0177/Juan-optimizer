import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

/** Rows kept ready above and below the screen (px), so a quick scroll meets no gap */
const OVERSCAN = 600

/**
 * A grid of cards of one height that holds only the rows near the screen: a list of thousands
 * opens, sorts and scrolls like a short one, and the scrollbar shows its true length. `children`
 * renders one card (a stable callback: a card is then not rendered again by scrolling).
 * `rowHeight` by the cards' width: a row still grows with a card that needs more (large text).
 */
export function VirtualGrid({
  ids,
  minWidth,
  rowHeight,
  gap = 12,
  moving,
  children,
}: {
  ids: readonly string[]
  /** As many columns as fit cards of at least this width (`Infinity`: one) */
  minWidth: number
  rowHeight: number | ((cardWidth: number) => number)
  gap?: number
  /** The card being dragged, and the order the list would have if it were let go now */
  moving?: { id: string; order: readonly string[] }
  children: (id: string) => ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number>()
  const [{ first, last }, setRows] = useState({ first: 0, last: 0 })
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
  const rowCount = Math.ceil(ids.length / columns)
  const count = useRef(ids.length)
  count.current = ids.length

  const update = useCallback(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.clientWidth)
    const { columns, step } = layout(el.clientWidth)
    const { top } = el.getBoundingClientRect()
    const above = Math.max(0, Math.floor((-top - OVERSCAN) / step))
    // (one of several grids, all of it above the screen: none of its rows)
    const first = above * columns < count.current ? above : 0
    const last =
      first < above
        ? 0
        : Math.max(
            first,
            Math.ceil((window.innerHeight - top + OVERSCAN) / step)
          )
    setRows((rows) =>
      rows.first === first && rows.last === last ? rows : { first, last }
    )
  }, [layout])

  useLayoutEffect(() => {
    update()
    // (of the page or a dialog: whatever scrolls)
    document.addEventListener('scroll', update, {
      passive: true,
      capture: true,
    })
    window.addEventListener('resize', update)
    // (what is above it may grow or shrink too)
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(update)
    if (ref.current) observer?.observe(ref.current)
    observer?.observe(document.body)
    return () => {
      document.removeEventListener('scroll', update, { capture: true })
      window.removeEventListener('resize', update)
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
