import { arrowKey } from '@genshin-optimizer/common/ui'
import type { KeyboardEvent, PointerEvent } from 'react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

/** How close to the window's top or bottom a drag scrolls the page (px; the site's bar is on top) */
const EDGE = { top: 130, bottom: 90 }
/** How fast it then does at most (px a second) */
const SCROLL_SPEED = 1100
/** How far the pointer has to go for it (px): a handle can be near the edge where it is */
const DRAG_START = 8

const reducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Where an element lies in `root` (not its box: that moves while a card slides to its place) */
function placeIn(root: HTMLElement | null, el: HTMLElement) {
  let x = el.offsetLeft
  let y = el.offsetTop
  let parent = el.offsetParent
  while (parent instanceof HTMLElement && parent !== root) {
    x += parent.offsetLeft
    y += parent.offsetTop
    parent = parent.offsetParent
  }
  return { x, y }
}

/**
 * Teams moved by a handle: dragged with a mouse, pen or finger, or with the arrow keys, Home and
 * End while it has the focus. The cards are the ones in `ref`'s `VirtualGrid`s; `lists` are those a
 * team can move among. While it is dragged the order it would have is `preview`. `heldId` is the
 * team dragged, or whose handle has the focus: its card has to stay on the page.
 */
export function useTeamDrag({
  on,
  lists,
  move,
  onMoved,
}: {
  /** Whether the cards have handles */
  on: boolean
  lists: readonly (readonly string[])[]
  /** The order (of every team) with `id` moved to `overId`'s place */
  move: (
    order: readonly string[] | undefined,
    id: string,
    overId: string
  ) => string[]
  onMoved: (order: string[], id: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ id: string; preview?: string[] }>()
  const [focusId, setFocusId] = useState<string>()
  const latest = useRef({ lists, move, onMoved, drag })
  latest.current = { lists, move, onMoved, drag }
  const pointer = useRef({ x: 0, y: 0 })
  /** Where a drag began, until the pointer has left it */
  const start = useRef<{ x: number; y: number }>()
  /** The card last moved onto: with cards of different heights it can still be under the pointer */
  const last = useRef<string>()
  /** The card last moved with a key: shown where it went */
  const keyed = useRef<string>()

  const cards = useCallback(
    () => [
      ...(ref.current?.querySelectorAll<HTMLElement>('[data-grid-id]') ?? []),
    ],
    []
  )

  const hover = useCallback(() => {
    const { drag, lists, move } = latest.current
    const box = ref.current?.getBoundingClientRect()
    if (!drag || !box) return
    const list = lists.find((ids) => ids.includes(drag.id))
    const x = pointer.current.x - box.left
    const y = pointer.current.y - box.top
    const over = cards().find((el) => {
      const { x: left, y: top } = placeIn(ref.current, el)
      return (
        x >= left &&
        x <= left + el.offsetWidth &&
        y >= top &&
        y <= top + el.offsetHeight
      )
    })?.dataset['gridId']
    if (over === last.current) return
    last.current = over
    if (!over || over === drag.id || !list?.includes(over)) return
    setDrag({ id: drag.id, preview: move(drag.preview, drag.id, over) })
  }, [cards])

  const end = useCallback((keep: boolean) => {
    const { drag, onMoved } = latest.current
    if (keep && drag?.preview) onMoved(drag.preview, drag.id)
    setDrag(undefined)
  }, [])

  const dragId = drag?.id
  useEffect(() => {
    if (!dragId) return undefined
    const cancel = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') end(false)
    }
    window.addEventListener('keydown', cancel)
    let before = performance.now()
    let frame = requestAnimationFrame(function scroll(now) {
      const { y } = pointer.current
      const past = start.current
        ? 0
        : y < EDGE.top
          ? (y - EDGE.top) / EDGE.top
          : y > window.innerHeight - EDGE.bottom
            ? (y - window.innerHeight + EDGE.bottom) / EDGE.bottom
            : 0
      if (past) {
        const seconds = Math.min(0.05, Math.max(0, now - before) / 1000)
        const speed = Math.max(-1, Math.min(1, past)) * SCROLL_SPEED
        window.scrollBy(0, speed * seconds)
        hover()
      }
      before = now
      frame = requestAnimationFrame(scroll)
    })
    return () => {
      window.removeEventListener('keydown', cancel)
      cancelAnimationFrame(frame)
    }
  }, [dragId, end, hover])

  // each card slides from where it was to its new place
  const places = useRef(new Map<string, { x: number; y: number }>())
  const sliding = useRef(false)
  if (drag?.preview) sliding.current = true
  useLayoutEffect(() => {
    if (!on) {
      places.current.clear()
      return
    }
    const before = places.current
    const slide = sliding.current && !reducedMotion()
    if (!drag) sliding.current = false
    places.current = new Map(
      cards().map((el) => {
        const id = el.dataset['gridId']!
        const now = placeIn(ref.current, el)
        if (id === keyed.current) {
          keyed.current = undefined
          el.scrollIntoView?.({ block: 'nearest' })
        }
        const was = before.get(id)
        if (slide && was && (was.x !== now.x || was.y !== now.y))
          el.animate?.(
            [
              {
                transform: `translate(${was.x - now.x}px, ${was.y - now.y}px)`,
              },
              { transform: 'none' },
            ],
            { duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
          )
        return [id, now]
      })
    )
  })

  const handleProps = useCallback(
    (id: string) => ({
      onFocus: () => setFocusId(id),
      onBlur: () => setFocusId((now) => (now === id ? undefined : now)),
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button !== 0 || !e.isPrimary) return
        e.currentTarget.setPointerCapture(e.pointerId)
        pointer.current = { x: e.clientX, y: e.clientY }
        start.current = pointer.current
        last.current = id
        setDrag({ id })
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        if (latest.current.drag?.id !== id || !e.isPrimary) return
        pointer.current = { x: e.clientX, y: e.clientY }
        const from = start.current
        if (
          from &&
          Math.hypot(e.clientX - from.x, e.clientY - from.y) > DRAG_START
        )
          start.current = undefined
        hover()
      },
      onPointerUp: (e: PointerEvent<HTMLElement>) => {
        if (latest.current.drag?.id === id && e.isPrimary) end(true)
      },
      onPointerCancel: () => end(false),
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        const { lists, move, onMoved, drag } = latest.current
        const list = lists.find((ids) => ids.includes(id))
        if (!list || drag) return
        const at = list.indexOf(id)
        const to = {
          ArrowUp: at - 1,
          ArrowLeft: at - 1,
          ArrowDown: at + 1,
          ArrowRight: at + 1,
          Home: 0,
          End: list.length - 1,
        }[arrowKey(e)]
        if (to === undefined) return
        e.preventDefault()
        const over = list[to]
        if (over === undefined || over === id) return
        sliding.current = true
        keyed.current = id
        onMoved(move(undefined, id, over), id)
      },
    }),
    [end, hover]
  )

  return {
    ref,
    dragId,
    heldId: dragId ?? focusId,
    preview: drag?.preview,
    handleProps,
  }
}
