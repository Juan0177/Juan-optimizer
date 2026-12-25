import type { PointerEvent, ReactNode, TouchEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { BootstrapTooltip } from '../components/BootstrapTooltip'

/** How long a finger stays on a part to open its tooltip, and how long that then stays (ms) */
const LONG_PRESS = 700
const AFTER_PRESS = 1500
/** How far it can move meanwhile: further, it scrolls (px) */
const PRESS_MOVE = 10

/**
 * A tooltip over each of many parts: put `on` on what holds them, and `element` beside them. One
 * serves them all, made when the pointer first rests on one: a long list has none of its own for
 * every picture.
 */
export function useTips({
  parts,
  contentOf,
  touch = false,
}: {
  /** The parts that have one (a selector) */
  parts: string
  contentOf: (part: HTMLElement) => ReactNode
  /** With a finger too, by a long press */
  touch?: boolean
}) {
  const [tip, setTip] = useState<{ part: HTMLElement; open: boolean }>()
  const waiting = useRef<ReturnType<typeof setTimeout>>()
  const pressed = useRef<{ x: number; y: number }>()
  useEffect(() => () => clearTimeout(waiting.current), [])
  const partAt = (target: EventTarget) =>
    (target as Element).closest<HTMLElement>(parts)
  const close = () => {
    clearTimeout(waiting.current)
    setTip((tip) => (tip?.open ? { ...tip, open: false } : tip))
  }
  const open = (part: HTMLElement, after: number) => {
    clearTimeout(waiting.current)
    waiting.current = setTimeout(() => setTip({ part, open: true }), after)
  }
  const onPointerOver = ({ target, pointerType }: PointerEvent) => {
    // (a touch opens what it touches)
    if (pointerType !== 'mouse') return
    const part = partAt(target)
    if (!part) return close()
    // (from one to the next at once)
    if (!tip?.open || tip.part !== part) open(part, tip?.open ? 0 : 120)
  }
  const element: ReactNode = tip && (
    <BootstrapTooltip
      open={tip.open}
      placement="top"
      disableInteractive
      title={contentOf(tip.part)}
      PopperProps={{ anchorEl: tip.part }}
      TransitionProps={{
        timeout: { enter: 140, exit: 90 },
        onExited: () => setTip((tip) => (tip?.open ? tip : undefined)),
      }}
    >
      <span aria-hidden hidden />
    </BootstrapTooltip>
  )
  return {
    on: {
      onPointerOver,
      // (a finger leaves as it lifts)
      onPointerLeave: ({ pointerType }: PointerEvent) => {
        if (pointerType !== 'touch') close()
      },
      onPointerDown: close,
      ...(touch && {
        onTouchStart: ({ target, touches }: TouchEvent) => {
          const part = partAt(target)
          if (!part) return
          pressed.current = { x: touches[0].clientX, y: touches[0].clientY }
          open(part, LONG_PRESS)
        },
        onTouchMove: ({ touches }: TouchEvent) => {
          const { x, y } = pressed.current ?? { x: 0, y: 0 }
          const { clientX, clientY } = touches[0]
          if (Math.hypot(clientX - x, clientY - y) > PRESS_MOVE) close()
        },
        onTouchEnd: () => {
          clearTimeout(waiting.current)
          waiting.current = setTimeout(close, AFTER_PRESS)
        },
      }),
    },
    element,
  }
}
