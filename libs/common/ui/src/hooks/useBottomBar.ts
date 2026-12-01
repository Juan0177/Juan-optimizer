import { useEffect, useRef } from 'react'

/** CSS variable holding the room a page's sticky bottom bar takes, for the floating buttons */
export const BOTTOM_BAR_VAR = '--go-bottom-bar'

/** `bottom` for a button fixed at the bottom right: `gap` px above the page's bottom bar, if any */
export const aboveBottomBar = (gap: number) =>
  `calc(${gap}px + var(${BOTTOM_BAR_VAR}, 0px))`

/** How far up the screen a bar still lifts the floating buttons: a short page's bar sits above its bottom */
const NEAR_BOTTOM = 160

/**
 * Marks the element as the page's sticky bottom bar while it is mounted (and measured): the room
 * from its top to the screen's bottom, while it is near the bottom (stuck there, or on a short page
 * just above it)
 */
export function useBottomBar<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const root = document.documentElement
    let room = -1
    let frame = 0
    const measure = () => {
      frame = 0
      const { top, bottom } = el.getBoundingClientRect()
      const height = window.innerHeight
      const next = bottom > height - NEAR_BOTTOM ? Math.ceil(height - top) : 0
      if (next === room) return
      room = next
      root.style.setProperty(BOTTOM_BAR_VAR, `${room}px`)
    }
    const schedule = () => {
      frame ||= requestAnimationFrame(measure)
    }
    measure()
    const observer = new ResizeObserver(schedule)
    observer.observe(el)
    observer.observe(document.body)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      root.style.removeProperty(BOTTOM_BAR_VAR)
    }
  }, [])
  return ref
}
