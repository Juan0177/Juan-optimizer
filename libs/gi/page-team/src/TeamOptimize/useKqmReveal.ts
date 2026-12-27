import { useCallback, useEffect, useRef } from 'react'
import type { KqmRunState } from './useKqmRun'

/**
 * Brings a KQM page's results into view (`onReveal`): as the page opens on them, and once for each
 * run asked for on it (its early builds, else its result). One from elsewhere, as the variants
 * list's, leaves the page where it is. Gives back what asks for the next ones (`false`: not after
 * all).
 */
export function useKqmReveal(state: KqmRunState, onReveal: () => void) {
  const isAsked = useRef(true)
  const seen = useRef<number | undefined>(undefined)
  const reveal = useRef(onReveal)
  reveal.current = onReveal
  useEffect(() => {
    if (state.type === 'running' && !state.early) return
    const shown =
      state.type === 'running'
        ? state.early
        : state.type === 'done'
          ? state
          : undefined
    const isNew =
      !!shown &&
      (shown.startTime === undefined || shown.startTime !== seen.current)
    const wasAsked = isAsked.current
    isAsked.current = false
    seen.current = shown?.startTime
    if (isNew && wasAsked) reveal.current()
  }, [state])
  return useCallback((isNext = true) => {
    isAsked.current = isNext
  }, [])
}
