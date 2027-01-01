import { afterPaint, arrowKey } from '@genshin-optimizer/common/ui'
import type { DragEvent, KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import {
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react'

/** How far the pointer goes before a press is a drag, not a click (px) */
const DRAG_START = 8
/** How far a member can be pulled past the first and last place (px) */
const PAST_END = 10
/** A click that ends a drag comes right after it (ms) */
const CLICK_AFTER = 100
/** How close to the window's top or bottom a drag scrolls the page (px; the site's bar is on top) */
const EDGE = { top: 130, bottom: 90 }
/** How fast it then does at most (px a second) */
const SCROLL_SPEED = 1100
/** How long an order that is not the one let go may still be on its way to it (ms) */
const CATCH_UP = 600

/** Who is at each place (an empty one: undefined) */
export type MemberIds = readonly (string | undefined)[]
type Point = { x: number; y: number }

const reducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const same = (a: MemberIds, b: MemberIds) =>
  a.length === b.length && a.every((id, i) => id === b[i])

/**
 * `ids` with the member `id` moved to the place `to`, those between them moving by one. An empty
 * place stays where it is.
 */
export function moveMember(ids: MemberIds, id: string, to: number): MemberIds {
  const members = ids.filter((member) => member !== undefined)
  const at = ids.slice(0, to).filter((member) => member !== undefined).length
  members.splice(members.indexOf(id), 1)
  members.splice(at, 0, id)
  return ids.map((member) => member && members.shift())
}

/**
 * A team's members, shown in a row, a grid or a list, dragged into another order: with a mouse or a
 * pen by what has `headProps`, with a finger too by what has `gripProps` or `cardProps`, or moved
 * with the arrow keys. A press that goes nowhere stays a click. The new order shows at once, without
 * a render; `onMove` then gets the members in it (false: it can't be). Without it nobody moves.
 */
export function useMemberDrag({
  ids,
  onMove,
}: {
  /** The member at each place: the children of the element with `partyProps`, in this order */
  ids: MemberIds
  onMove?: (members: string[]) => boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const movable = !!onMove && ids.filter(Boolean).length > 1
  const latest = useRef({ ids, onMove, movable })
  latest.current = { ids, onMove, movable }
  const idsKey = ids.join()

  const api = useMemo(() => {
    /** The order shown while it isn't the page's: of a drag, or let go and being saved */
    let shown: MemberIds | undefined
    let press:
      | {
          id: string
          pointerId: number
          start: Point
          at: Point
          /** Its drag was given up, with the pointer still down */
          over?: boolean
        }
      | undefined
    let drag:
      | {
          id: string
          /** The order before it */
          from: MemberIds
          /** From the pointer to the member's corner, in the party */
          grab: Point
          /** Where the member lies at each place it can have */
          spots: Map<number, Point>
          low: Point
          high: Point
        }
      | undefined
    /** Stops following the pointer that is down */
    let unfollow: AbortController | undefined
    let undrag: AbortController | undefined
    /** The click that ends a drag opens nobody */
    let noClick = false
    let clickTimer: ReturnType<typeof setTimeout> | undefined
    let catchUp: ReturnType<typeof setTimeout> | undefined
    const slides = new Map<HTMLElement, Animation>()

    const cards = () => [...(ref.current?.children ?? [])] as HTMLElement[]
    const cardOf = (id: string) =>
      cards()[latest.current.ids.indexOf(id)] as HTMLElement | undefined
    const spotOf = (el: HTMLElement) => ({ x: el.offsetLeft, y: el.offsetTop })

    const order = (next: MemberIds | undefined) => {
      const { ids } = latest.current
      for (const [i, el] of cards().entries()) {
        const id = ids[i]
        el.style.order = next ? `${id ? next.indexOf(id) : i}` : ''
      }
    }
    const stopSlides = () => {
      for (const slide of slides.values()) slide.cancel()
      slides.clear()
    }
    /** Shows an order, each member sliding there from where it is seen now */
    const show = (next: MemberIds | undefined) => {
      const all = cards()
      const before = all.map((el) => el.getBoundingClientRect())
      shown = next
      order(next)
      if (drag) follow()
      else for (const el of all) el.style.transform = ''
      stopSlides()
      if (reducedMotion()) return
      const after = all.map((el) => el.getBoundingClientRect())
      for (const [i, el] of all.entries()) {
        const x = before[i].left - after[i].left
        const y = before[i].top - after[i].top
        if ((!x && !y) || (drag && el === cardOf(drag.id))) continue
        const slide = el.animate?.(
          [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }],
          { duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
        )
        if (slide) slides.set(el, slide)
      }
    }

    /** Puts the dragged member where the pointer has it; where that is in the party */
    const follow = () => {
      const { id, grab, low, high } = drag!
      const box = ref.current!.getBoundingClientRect()
      const el = cardOf(id)
      const { x, y } = press!.at
      const within = (axis: 'x' | 'y', value: number) => {
        const slack = low[axis] === high[axis] ? 0 : PAST_END
        return Math.min(Math.max(value, low[axis] - slack), high[axis] + slack)
      }
      const at = {
        x: within('x', x - box.left + grab.x),
        y: within('y', y - box.top + grab.y),
      }
      if (el) {
        const { x, y } = spotOf(el)
        el.style.transform = `translate(${at.x - x}px, ${at.y - y}px)`
      }
      return at
    }
    /** …and the others around it: it has the place that it is nearest to */
    const hover = () => {
      const at = follow()
      const { id, from, spots } = drag!
      const now = shown!.indexOf(id)
      const far = (place: number) => {
        const { x, y } = spots.get(place)!
        return Math.hypot(x - at.x, y - at.y)
      }
      let to = now
      for (const place of spots.keys()) if (far(place) < far(to)) to = place
      if (to !== now) show(moveMember(from, id, to))
    }

    const begin = () => {
      const { id, start } = press!
      const el = cardOf(id)
      if (!el || !latest.current.movable) return false
      stopSlides()
      const from = shown ?? latest.current.ids
      const spots = new Map<number, Point>()
      // (tried out: with cards of other heights, where it lies depends on who is before it)
      for (const [place, member] of from.entries())
        if (member) {
          order(moveMember(from, id, place))
          spots.set(place, spotOf(el))
        }
      const xs = [...spots.values()].map(({ x }) => x)
      const ys = [...spots.values()].map(({ y }) => y)
      const box = ref.current!.getBoundingClientRect()
      const spot = spots.get(from.indexOf(id))!
      drag = {
        id,
        from,
        spots,
        grab: {
          x: spot.x - (start.x - box.left),
          y: spot.y - (start.y - box.top),
        },
        low: { x: Math.min(...xs), y: Math.min(...ys) },
        high: { x: Math.max(...xs), y: Math.max(...ys) },
      }
      shown = from
      order(from)
      el.toggleAttribute('data-dragged', true)
      ref.current!.toggleAttribute('data-moving', true)
      clearTimeout(clickTimer)
      noClick = true

      undrag = new AbortController()
      const { signal } = undrag
      window.addEventListener(
        'keydown',
        (e) => {
          if (e.key !== 'Escape') return
          end(false)
          if (press) press.over = true
        },
        { signal }
      )
      if (drag.low.y === drag.high.y) return true
      window.addEventListener('scroll', () => hover(), { signal })
      let before = performance.now()
      requestAnimationFrame(function scroll(now) {
        if (signal.aborted) return
        const { y } = press!.at
        const { top, bottom } = ref.current!.getBoundingClientRect()
        const bottomEdge = window.innerHeight - EDGE.bottom
        const past =
          y < EDGE.top && top < EDGE.top
            ? (y - EDGE.top) / EDGE.top
            : y > bottomEdge && bottom > bottomEdge
              ? (y - bottomEdge) / EDGE.bottom
              : 0
        if (past) {
          const seconds = Math.min(0.05, Math.max(0, now - before) / 1000)
          const speed = Math.max(-1, Math.min(1, past)) * SCROLL_SPEED
          window.scrollBy(0, speed * seconds)
        }
        before = now
        requestAnimationFrame(scroll)
      })
      return true
    }

    const save = (next: MemberIds) => {
      const { onMove } = latest.current
      if (!onMove) return show(undefined)
      show(next)
      afterPaint(() =>
        startTransition(() => {
          const saved = onMove(next.filter((id) => id !== undefined))
          // (or it is back where the page still has it)
          if (shown === next && (!saved || same(next, latest.current.ids)))
            show(undefined)
        })
      )
    }

    const end = (keep: boolean) => {
      if (!drag) return
      undrag?.abort()
      const { id, from } = drag
      const next = shown!
      drag = undefined
      cardOf(id)?.removeAttribute('data-dragged')
      ref.current?.removeAttribute('data-moving')
      if (keep && !same(next, from)) save(next)
      // (as it was before: an earlier move still being saved, or the page's own)
      else show(same(from, latest.current.ids) ? undefined : from)
    }

    /** The pointer is up, or the browser took it (to scroll) */
    const release = (keep: boolean) => {
      unfollow?.abort()
      end(keep)
      press = undefined
      clearTimeout(clickTimer)
      clickTimer = setTimeout(() => {
        noClick = false
      }, CLICK_AFTER)
    }

    const capture = () =>
      press && cardOf(press.id)?.setPointerCapture(press.pointerId)

    /** Not in a menu it opened: React passes on what happens there, too */
    const isOn = (e: PointerEvent<HTMLElement> | KeyboardEvent<HTMLElement>) =>
      e.currentTarget.contains(e.target as Node)

    const onPointerDown = (e: PointerEvent<HTMLElement>, id: string) => {
      if (e.button !== 0 || e.ctrlKey || !e.isPrimary || drag || !isOn(e))
        return
      const { pointerId, clientX: x, clientY: y } = e
      press = { id, pointerId, start: { x, y }, at: { x, y } }
      unfollow?.abort()
      unfollow = new AbortController()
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
          { signal: unfollow!.signal }
        )
      on('pointermove', (e) => {
        // (it was let go where the page didn't hear of it)
        if (!(e.buttons & 1)) return release(false)
        if (!press || press.over) return
        press.at = { x: e.clientX, y: e.clientY }
        if (!drag) {
          const { start } = press
          if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_START)
            return
          if (!begin()) return release(false)
          capture()
        }
        hover()
      })
      on('pointerup', () => release(true))
      on('pointercancel', () => release(false))
      // (a finger is first the picture's it is on, which loses it to the member)
      on('lostpointercapture', (e) => {
        if (e.target === cardOf(id)) release(false)
      })
    }

    const onKey = (e: KeyboardEvent<HTMLElement>, id: string, by: number) => {
      if (drag || !isOn(e)) return
      e.preventDefault()
      const now = shown ?? latest.current.ids
      const places = now.flatMap((member, place) => (member ? [place] : []))
      const to = places[places.indexOf(now.indexOf(id)) + by]
      if (to !== undefined) save(moveMember(now, id, to))
    }

    return {
      /** The page has another order */
      changed: () => {
        clearTimeout(catchUp)
        if (!shown) return
        const { ids } = latest.current
        const there = (other: MemberIds) =>
          other.length === ids.length &&
          ids.every((id, i) => (id ? other.includes(id) : !other[i]))
        if (!there(shown)) release(false)
        if (!there(shown) || (!drag && same(shown, ids))) {
          shown = undefined
          return order(undefined)
        }
        // (an earlier move got there first: the one let go last, or still dragged, follows)
        order(shown)
        if (drag) return capture()
        catchUp = setTimeout(() => {
          if (!drag) show(undefined)
        }, CATCH_UP)
      },
      stop: () => {
        unfollow?.abort()
        undrag?.abort()
        press = drag = undefined
        clearTimeout(clickTimer)
        clearTimeout(catchUp)
      },
      onPointerDown,
      onKey,
      onDragStart: (e: DragEvent) => e.preventDefault(),
      onClickCapture: (e: MouseEvent) => {
        if (!noClick) return
        e.preventDefault()
        e.stopPropagation()
      },
    }
  }, [])

  useLayoutEffect(() => api.changed(), [api, idsKey])
  useEffect(() => api.stop, [api])

  return {
    movable,
    /** For the element whose children are the places (a grid or flex box: they are moved by `order`) */
    partyProps: {
      ref,
      ...(movable && {
        // (a picture or a link would be dragged by the browser itself)
        onDragStart: api.onDragStart,
        onClickCapture: api.onClickCapture,
      }),
    },
    /** For a member that is one button: pressed anywhere, moved with Shift and the arrow keys */
    cardProps: useCallback(
      (id: string) =>
        movable
          ? {
              'aria-keyshortcuts': 'Shift+ArrowLeft Shift+ArrowRight',
              onPointerDown: (e: PointerEvent<HTMLElement>) =>
                api.onPointerDown(e, id),
              onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
                const by = { ArrowLeft: -1, ArrowRight: 1 }[arrowKey(e)]
                if (by && e.shiftKey) api.onKey(e, id, by)
              },
            }
          : {},
      [api, movable]
    ),
    /** For a member's `MoveGrip` */
    gripProps: useCallback(
      (id: string) => ({
        disabled: !movable,
        onPointerDown: (e: PointerEvent<HTMLElement>) => {
          e.stopPropagation()
          api.onPointerDown(e, id)
        },
        onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
          const by = {
            ArrowLeft: -1,
            ArrowUp: -1,
            ArrowRight: 1,
            ArrowDown: 1,
          }[arrowKey(e)]
          if (by) api.onKey(e, id, by)
        },
      }),
      [api, movable]
    ),
    /** For the part of a member that a mouse can take it by (a finger scrolls the page there) */
    headProps: useCallback(
      (id: string) =>
        movable
          ? {
              onPointerDown: (e: PointerEvent<HTMLElement>) => {
                if (e.pointerType !== 'touch') api.onPointerDown(e, id)
              },
            }
          : {},
      [api, movable]
    ),
  }
}
