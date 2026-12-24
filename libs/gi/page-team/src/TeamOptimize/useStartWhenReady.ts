import { startTransition, useCallback, useEffect, useState } from 'react'

/**
 * Starts a run, at once when the page has caught up with what was just saved (`ready`), else as
 * soon as it has: what a change makes the page work out first counts in the run. It is dropped if
 * the page then says it can't start (`can`).
 */
export function useStartWhenReady({
  ready,
  can,
  start,
}: {
  /** (asked after the page's own effects: they may save something too) */
  ready: () => boolean
  can: boolean
  start: () => void
}) {
  const [asked, setAsked] = useState(false)
  useEffect(() => {
    if (!asked || !ready()) return
    setAsked(false)
    if (can) start()
  })
  const ask = useCallback(() => {
    if (ready()) start()
    else startTransition(() => setAsked(true))
  }, [ready, start])
  return [asked, ask] as const
}
