import {
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'

/** A value outside React's state: what reads it renders at once, whatever the page is busy with */
export interface Live<T> {
  get: () => T
  set: (value: T) => void
  subscribe: (listener: () => void) => () => void
}

export function createLive<T>(initial: T): Live<T> {
  let current = initial
  const listeners = new Set<() => void>()
  return {
    get: () => current,
    set(value) {
      if (Object.is(current, value)) return
      current = value
      for (const listener of listeners) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export const useLive = <T>(live: Live<T>): T =>
  useSyncExternalStore(live.subscribe, live.get, live.get)

/** A `Live` of this component's own */
export function useNewLive<T>(initial: () => T): Live<T> {
  const [live] = useState(() => createLive(initial()))
  return live
}

/** After this long without another pick, the rest of the page follows */
const CALM_MS = 300
/** …at the latest this long after that, however busy the page is */
const CALM_LATEST_MS = 900

const whenIdle = (run: () => void): (() => void) => {
  if (typeof requestIdleCallback === 'undefined') {
    const timer = setTimeout(run, 50)
    return () => clearTimeout(timer)
  }
  const id = requestIdleCallback(run, { timeout: CALM_LATEST_MS })
  return () => cancelIdleCallback(id)
}

/**
 * `apply` for the parts of the page that are costly to draw (the timeline, the rotation, the
 * charts): only for the last value of a row of picks, once they stop, when the browser is idle.
 * `cancel` drops the one waiting.
 */
export function useWhenCalm<T = void>(apply: (value: T) => void) {
  const latest = useRef(apply)
  latest.current = apply
  const stop = useRef<() => void>()
  const cancel = useCallback(() => {
    stop.current?.()
    stop.current = undefined
  }, [])
  useEffect(() => cancel, [cancel])
  const settle = useCallback(
    (value: T) => {
      cancel()
      const timer = setTimeout(() => {
        stop.current = whenIdle(() => {
          stop.current = undefined
          startTransition(() => latest.current(value))
        })
      }, CALM_MS)
      stop.current = () => clearTimeout(timer)
    },
    [cancel]
  )
  return { settle, cancel }
}
