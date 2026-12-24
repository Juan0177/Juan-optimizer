import { useEffect, useRef } from 'react'

/** CSS variable holding the room a sticky bottom bar takes, for what floats at the screen's foot */
export const BOTTOM_BAR_VAR = '--go-bottom-bar'

/** `bottom` for what is fixed at the screen's foot: `gap` px above the bottom bar, if any */
export const aboveBottomBar = (gap: number) =>
  `calc(${gap}px + var(${BOTTOM_BAR_VAR}, 0px))`

/** How far up the screen a bar still lifts the floating buttons: a short page's bar sits above its bottom */
const NEAR_BOTTOM = 160

/** The bars shown, the newest last: a dialog's counts before its page's */
const bars: { room: number }[] = []
let shown = ''
function showNewest() {
  const room = bars.length ? `${bars[bars.length - 1].room}px` : ''
  if (room === shown) return
  shown = room
  document.documentElement.style.setProperty(BOTTOM_BAR_VAR, room)
}

/**
 * Marks the element as the page's or dialog's sticky bottom bar while it is mounted (and measured):
 * the room from its top to the screen's bottom, while it is near the bottom (stuck there, or on a
 * short page just above it)
 */
export function useBottomBar<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const bar = { room: 0 }
    bars.push(bar)
    let frame = 0
    const measure = () => {
      frame = 0
      const { top, bottom } = el.getBoundingClientRect()
      const height = window.innerHeight
      bar.room = bottom > height - NEAR_BOTTOM ? Math.ceil(height - top) : 0
      showNewest()
    }
    const schedule = () => {
      frame ||= requestAnimationFrame(measure)
    }
    measure()
    const observer = new ResizeObserver(schedule)
    observer.observe(el)
    observer.observe(document.body)
    // (also the scrolling of a dialog, and the end of its opening)
    window.addEventListener('scroll', schedule, {
      passive: true,
      capture: true,
    })
    window.addEventListener('animationend', schedule, true)
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('scroll', schedule, true)
      window.removeEventListener('animationend', schedule, true)
      window.removeEventListener('resize', schedule)
      bars.splice(bars.indexOf(bar), 1)
      showNewest()
    }
  }, [])
  return ref
}
