import type { ReactNode } from 'react'
import { createElement } from 'react'

// React 18's own type, the one behind its Suspense (from React 19.2 on: `Activity`)
const OFFSCREEN = Symbol.for('react.offscreen') as unknown as string

/**
 * While `hidden`, its children are rendered in the browser's idle moments, a piece at a time: a
 * click never waits for them. They take no room and none of their layout effects run until they
 * are shown (`useEffect` does run: what acts on the page or listens to it belongs in a layout
 * effect). Showing them keeps what is there: only the layout is left to do.
 */
export function Offscreen({
  hidden,
  children,
}: {
  hidden: boolean
  children: ReactNode
}) {
  return createElement(
    OFFSCREEN,
    { mode: hidden ? 'hidden' : 'visible' },
    children
  )
}
