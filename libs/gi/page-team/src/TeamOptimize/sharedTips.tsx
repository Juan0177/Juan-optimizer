import { SuspenseTooltip } from '@genshin-optimizer/common/ui'
import type { FocusEvent, MouseEvent, PointerEvent, ReactNode } from 'react'
import { createContext, useEffect, useState } from 'react'

type Read = () => ReactNode

/** Before the first tooltip, and how soon after one the next comes at once (ms): as MUI's */
const ENTER = 100
const NEXT = 800
/** How long a tapped one stays (ms), on a screen with no pointer to hover with */
const TAPPED = 2600

const tipOf = (target: EventTarget) =>
  (target as Element).closest?.('[data-tip]') ?? undefined
const isFocusShown = (el: Element) => {
  try {
    return el.matches(':focus-visible')
  } catch {
    return true
  }
}

/**
 * One tooltip for all the marks of a drawing. A tooltip of its own for each of hundreds takes far
 * longer to draw than the marks do, and draws each twice.
 */
export function createSharedTips(isTouch: boolean) {
  const reads = new WeakMap<Element, Read>()
  let shown: Element | undefined
  let aimed: Element | undefined
  let closedAt = Number.NEGATIVE_INFINITY
  let timer: ReturnType<typeof setTimeout> | undefined
  let tell: (() => void) | undefined

  const show = (el: Element) => {
    aimed = el
    shown = el
    tell?.()
  }
  const close = () => {
    clearTimeout(timer)
    aimed = undefined
    if (!shown) return
    shown = undefined
    closedAt = Date.now()
    tell?.()
  }
  const enter = (el: Element | undefined) => {
    if (el === aimed) return
    if (!el) return close()
    clearTimeout(timer)
    aimed = el
    if (shown || Date.now() - closedAt < NEXT) return show(el)
    timer = setTimeout(() => show(el), ENTER)
  }
  /** A mark clicked: its tooltip for a moment on a touch screen, where nothing hovers */
  const tap = (e: MouseEvent) => {
    const el = tipOf(e.currentTarget)
    if (!isTouch || !el) return
    clearTimeout(timer)
    show(el)
    timer = setTimeout(close, TAPPED)
  }
  return {
    tap,
    /** On a mark: what its tooltip says, read once it opens */
    of: (read: Read) => ({
      ref: (el: Element | null) => {
        if (el) reads.set(el, read)
      },
      'data-tip': '',
      onClick: tap,
    }),
    /** On what holds the marks */
    area: isTouch
      ? {}
      : {
          onPointerOver: (e: PointerEvent) => enter(tipOf(e.target)),
          onPointerLeave: close,
          onFocus: (e: FocusEvent) => {
            const el = tipOf(e.target)
            if (el && el === e.target && isFocusShown(el)) enter(el)
          },
          onBlur: close,
        },
    shown: () => shown,
    read: (el: Element) => reads.get(el),
    close,
    follow: (listener: () => void) => {
      tell = listener
      return () => {
        clearTimeout(timer)
        tell = undefined
      }
    },
  }
}
export type SharedTips = ReturnType<typeof createSharedTips>
export const SharedTipsContext = createContext<SharedTips | undefined>(
  undefined
)

/** The tooltip itself: drawn once, by whoever draws the marks (what it says follows them) */
export function SharedTip({ tips }: { tips: SharedTips }) {
  const [tip, setTip] = useState<{ at?: Element; read?: Read; open: boolean }>({
    open: false,
  })
  useEffect(
    () =>
      tips.follow(() => {
        const at = tips.shown()
        setTip((last) =>
          at
            ? { at, read: tips.read(at), open: true }
            : last.open
              ? { ...last, open: false }
              : last
        )
      }),
    [tips]
  )
  useEffect(() => {
    if (!tip.open || !tip.at) return
    if (!tip.at.isConnected) return tips.close()
    const read = tips.read(tip.at)
    if (read !== tip.read) setTip({ ...tip, read })
  })
  return (
    <SuspenseTooltip
      arrow
      disableInteractive
      open={tip.open}
      onClose={tips.close}
      title={tip.read?.() ?? ''}
      PopperProps={{ anchorEl: tip.at }}
    >
      <span hidden />
    </SuspenseTooltip>
  )
}
