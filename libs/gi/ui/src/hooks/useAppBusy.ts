import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'

/* How many things are working now (a page loading, a run): the header's logo shows it */
let busy = 0
/* ...and how many it does not show (`holdDatabases`) */
let held = 0
const listeners = new Set<() => void>()
const emit = () => {
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Whether something is working now (a run): it has the databases it started with, none may change */
export const isAppBusy = () => busy > 0 || held > 0
/** Calls `listener` when the app starts or stops being busy; the returned function stops it */
export const followAppBusy = subscribe

/** While `active`, the app counts as busy (the header logo's ring shows a light orbiting it) */
export function useBusySignal(active = true) {
  // (not while a page is drawn ahead, out of sight)
  useLayoutEffect(() => {
    if (!active) return undefined
    busy++
    emit()
    return () => {
      busy--
      emit()
    }
  }, [active])
}

/**
 * For what works beside the page, or whatever page is shown: the app counts as busy, though the
 * header does not show it, until the returned function is called
 */
export function holdDatabases(): () => void {
  let isOver = false
  held++
  emit()
  return () => {
    if (isOver) return
    isOver = true
    held--
    emit()
  }
}

/** Rendered while something loads (a Suspense fallback): the app counts as busy */
export function BusySignal() {
  useBusySignal()
  return null
}

/**
 * Whether to show the app as busy: only after a moment (a quick load does not flash it), then for
 * at least one orbit; `running` stays on while it fades out
 */
export function useAppBusy() {
  const active = useSyncExternalStore(
    subscribe,
    () => busy > 0,
    () => false
  )
  const [shown, setShown] = useState({ visible: false, running: false })
  const visible = useRef(false)
  const since = useRef(0)
  useEffect(() => {
    if (active) {
      const timer = setTimeout(() => {
        visible.current = true
        since.current = performance.now()
        setShown({ visible: true, running: true })
      }, 150)
      return () => clearTimeout(timer)
    }
    if (!visible.current) return undefined
    const left = Math.max(0, 900 - (performance.now() - since.current))
    const hide = setTimeout(() => {
      visible.current = false
      setShown({ visible: false, running: true })
    }, left)
    const stop = setTimeout(
      () => setShown({ visible: false, running: false }),
      left + 450
    )
    return () => {
      clearTimeout(hide)
      clearTimeout(stop)
    }
  }, [active])
  return shown
}
