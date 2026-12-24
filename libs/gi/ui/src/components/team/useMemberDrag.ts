import type {
  CSSProperties,
  DragEvent,
  KeyboardEvent,
  MouseEvent,
  PointerEvent,
} from 'react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

/** How far the pointer goes before a press is a drag, not a click (px) */
const DRAG_START = 8
/** How far a member can be pulled past the ends of the row (px) */
const PAST_END = 10
/** A click that ends a drag comes right after it (ms) */
const CLICK_AFTER = 100

const childrenOf = (row: HTMLElement | null) =>
  [...(row?.children ?? [])] as HTMLElement[]

const reducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * `order` (who is at each place) with the member at the place `from` moved to `to`, those between
 * them moving by one. `places` are the ones with a member: an empty place stays where it is.
 */
export function moveMember(
  order: readonly number[],
  places: readonly number[],
  from: number,
  to: number
): number[] {
  const members = places.map((place) => order[place])
  members.splice(
    places.indexOf(to),
    0,
    ...members.splice(places.indexOf(from), 1)
  )
  const next = [...order]
  for (const [i, place] of places.entries()) next[place] = members[i]
  return next
}

/**
 * A row of a team's four places whose members can be dragged into another order, with a mouse, a
 * pen or a finger (sideways: up and down still scrolls the page), or moved with Shift and the arrow
 * keys. A press that goes nowhere stays a click. `onMove` gets who (by the old place) is now at each
 * place; without it nobody moves.
 */
export function useMemberDrag({
  filled,
  onMove,
}: {
  /** Which places have a member */
  filled: readonly boolean[]
  onMove?: (order: number[]) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ from: number; order: number[] }>()
  const places = filled.flatMap((has, place) => (has ? [place] : []))
  const movable = !!onMove && places.length > 1
  // (events can come faster than renders: what they go by is here)
  const now = useRef<typeof drag>()
  const latest = useRef({ places, onMove })
  latest.current = { places, onMove }
  const press = useRef<{
    from: number
    el: HTMLElement
    x: number
    y: number
    dx: number
  }>()
  /** Stops following the pointer that is down */
  const unfollow = useRef<AbortController>()
  /** Where each place is in the row (px) */
  const lefts = useRef<number[]>([])
  /** Where each one was last shown, for sliding from there */
  const shown = useRef(new Map<HTMLElement, number>())
  /** The click that ends a drag opens nobody */
  const noClick = useRef(false)
  const clickTimer = useRef<ReturnType<typeof setTimeout>>()

  const show = useCallback((next: typeof drag) => {
    now.current = next
    setDrag(next)
  }, [])

  /** The dragged member where the pointer has it; where that is in the row */
  const follow = useCallback(() => {
    const { from } = now.current!
    const { places } = latest.current
    const left = Math.min(
      Math.max(
        lefts.current[from] + (press.current?.dx ?? 0),
        lefts.current[places[0]] - PAST_END
      ),
      lefts.current[places[places.length - 1]] + PAST_END
    )
    const el = childrenOf(ref.current)[from]
    if (el) el.style.transform = `translateX(${left - el.offsetLeft}px)`
    return left
  }, [])

  const end = useCallback(
    (keep: boolean) => {
      const moved = now.current
      press.current = undefined
      if (!moved) return
      const el = childrenOf(ref.current)[moved.from]
      if (el) el.style.transform = ''
      show(undefined)
      if (keep && moved.order.some((from, place) => from !== place))
        latest.current.onMove?.(moved.order)
    },
    [show]
  )

  /** The pointer is up, or the browser took it (to scroll) */
  const release = (keep: boolean) => {
    unfollow.current?.abort()
    end(keep)
    clearTimeout(clickTimer.current)
    clickTimer.current = setTimeout(() => {
      noClick.current = false
    }, CLICK_AFTER)
  }

  const dragging = !!drag
  useEffect(() => {
    if (!dragging) return undefined
    const cancel = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') end(false)
    }
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [dragging, end])
  useEffect(
    () => () => {
      unfollow.current?.abort()
      clearTimeout(clickTimer.current)
    },
    []
  )

  // the others slide to their new places, and the one let go into its own
  useLayoutEffect(() => {
    const before = shown.current
    if (!drag && !before.size) return
    const still = reducedMotion()
    const after = new Map<HTMLElement, number>()
    for (const [i, el] of childrenOf(ref.current).entries()) {
      if (i === drag?.from) {
        after.set(el, follow())
        continue
      }
      const left = el.offsetLeft
      const was = before.get(el)
      if (was !== undefined && was !== left && !still)
        el.animate?.(
          [{ transform: `translateX(${was - left}px)` }, { transform: 'none' }],
          { duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
        )
      after.set(el, left)
    }
    shown.current = drag ? after : new Map()
  })

  const move = (e: globalThis.PointerEvent) => {
    // (it was let go where the page didn't hear of it)
    if (!(e.buttons & 1)) return release(false)
    const down = press.current
    if (!down) return
    const { from, el } = down
    down.dx = e.clientX - down.x
    if (!now.current) {
      if (Math.hypot(down.dx, e.clientY - down.y) < DRAG_START) return
      el.setPointerCapture(e.pointerId)
      clearTimeout(clickTimer.current)
      noClick.current = true
      lefts.current = childrenOf(ref.current).map((el) => el.offsetLeft)
      show({ from, order: filled.map((_, place) => place) })
    }
    const left = follow()
    const { order } = now.current!
    shown.current.set(el, left)
    const far = (place: number) => Math.abs(lefts.current[place] - left)
    const at = order.indexOf(from)
    const to = latest.current.places.reduce(
      (near, place) => (far(place) < far(near) ? place : near),
      at
    )
    if (to !== at)
      show({ from, order: moveMember(order, latest.current.places, at, to) })
  }

  const onPointerDown = (e: PointerEvent<HTMLElement>, from: number) => {
    if (e.button !== 0 || e.ctrlKey || !e.isPrimary) return
    const { currentTarget: el, pointerId, clientX: x, clientY: y } = e
    press.current = { from, el, x, y, dx: 0 }
    unfollow.current?.abort()
    unfollow.current = new AbortController()
    // (on the window: a quick one is off the member before its first move)
    const on = (
      type:
        | 'pointermove'
        | 'pointerup'
        | 'pointercancel'
        | 'lostpointercapture',
      then: (e: globalThis.PointerEvent) => void
    ) =>
      window.addEventListener(
        type,
        (e) => {
          if (e.pointerId === pointerId) then(e)
        },
        { signal: unfollow.current!.signal }
      )
    on('pointermove', move)
    on('pointerup', () => release(true))
    on('pointercancel', () => release(false))
    // (a finger is first the picture's it is on, which loses it to the member)
    on('lostpointercapture', (e) => {
      if (e.target === el) release(false)
    })
  }

  const placeStyle = (index: number): CSSProperties | undefined =>
    drag && { order: drag.order.indexOf(index) }

  return {
    /** For the row, the places its children */
    partyProps: {
      ref,
      ...(movable && {
        style: { touchAction: 'pan-y pinch-zoom' } as const,
        // (a picture would be dragged by the browser itself)
        onDragStart: (e: DragEvent) => e.preventDefault(),
        onClickCapture: (e: MouseEvent) => {
          if (!noClick.current) return
          e.preventDefault()
          e.stopPropagation()
        },
      }),
    },
    placeStyle,
    memberProps: (index: number) =>
      movable
        ? {
            style: placeStyle(index),
            'data-dragged': drag?.from === index ? '' : undefined,
            'aria-keyshortcuts': 'Shift+ArrowLeft Shift+ArrowRight',
            onPointerDown: (e: PointerEvent<HTMLElement>) =>
              onPointerDown(e, index),
            onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
              const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
              if (!by || !e.shiftKey || now.current) return
              e.preventDefault()
              const to = places[places.indexOf(index) + by]
              if (to === undefined) return
              shown.current = new Map(
                childrenOf(ref.current).map((el) => [el, el.offsetLeft])
              )
              onMove(
                moveMember(
                  filled.map((_, place) => place),
                  places,
                  index,
                  to
                )
              )
            },
          }
        : {},
  }
}
