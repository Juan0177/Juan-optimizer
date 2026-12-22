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
const MAX_SCROLL = 18

const reducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * Teams moved by a handle: dragged with a mouse, pen or finger, or with the arrow keys, Home and
 * End while it has the focus. The cards are the children of `ref` with a `data-team-id`; `lists`
 * are the ones a team can move among. While it is dragged the order it would have is `preview`,
 * for the cards' CSS `order`: their elements stay where they are, so the handle keeps the pointer.
 */
export function useTeamDrag({
  lists,
  move,
  onMoved,
}: {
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
  const latest = useRef({ lists, move, onMoved, drag })
  latest.current = { lists, move, onMoved, drag }
  const pointer = useRef({ x: 0, y: 0 })
  /** The card last moved onto: with cards of different heights it can still be under the pointer */
  const last = useRef<string>()

  const cards = useCallback(
    () => [
      ...(ref.current?.querySelectorAll<HTMLElement>('[data-team-id]') ?? []),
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
    // (offsets, not the cards' boxes: those move while a card slides to its place)
    const over = cards().find(
      (el) =>
        x >= el.offsetLeft &&
        x <= el.offsetLeft + el.offsetWidth &&
        y >= el.offsetTop &&
        y <= el.offsetTop + el.offsetHeight
    )?.dataset['teamId']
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
    let frame = requestAnimationFrame(function scroll() {
      const { y } = pointer.current
      const past =
        y < EDGE.top
          ? (y - EDGE.top) / EDGE.top
          : y > window.innerHeight - EDGE.bottom
            ? (y - window.innerHeight + EDGE.bottom) / EDGE.bottom
            : 0
      if (past) {
        window.scrollBy(0, Math.max(-1, Math.min(1, past)) * MAX_SCROLL)
        hover()
      }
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
    const before = places.current
    const slide = sliding.current && !reducedMotion()
    if (!drag) sliding.current = false
    places.current = new Map(
      cards().map((el) => {
        const id = el.dataset['teamId']!
        const now = { x: el.offsetLeft, y: el.offsetTop }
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

  const handleProps = (id: string) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || !e.isPrimary) return
      e.currentTarget.setPointerCapture(e.pointerId)
      pointer.current = { x: e.clientX, y: e.clientY }
      last.current = id
      setDrag({ id })
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (latest.current.drag?.id !== id || !e.isPrimary) return
      pointer.current = { x: e.clientX, y: e.clientY }
      hover()
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      if (latest.current.drag?.id === id && e.isPrimary) end(true)
    },
    onPointerCancel: () => end(false),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const list = lists.find((ids) => ids.includes(id))
      if (!list || latest.current.drag) return
      const at = list.indexOf(id)
      const to = {
        ArrowUp: at - 1,
        ArrowLeft: at - 1,
        ArrowDown: at + 1,
        ArrowRight: at + 1,
        Home: 0,
        End: list.length - 1,
      }[e.key]
      if (to === undefined) return
      e.preventDefault()
      const over = list[to]
      if (over === undefined || over === id) return
      sliding.current = true
      onMoved(move(undefined, id, over), id)
    },
  })

  return { ref, dragId, preview: drag?.preview, handleProps }
}
