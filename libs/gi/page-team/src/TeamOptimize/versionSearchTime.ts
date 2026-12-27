import { useCallback, useState } from 'react'

/** How long the search for a variant's rotation may take (s) */
export const SEARCH_SECONDS = [30, 60, 120, 300] as const
const STORED = 'kqmVersionSearchSeconds'
const USUAL = 60

/** The time limit last chosen on this device */
export function savedSearchSeconds(): number {
  try {
    const seconds = Number(globalThis.localStorage?.getItem(STORED))
    return SEARCH_SECONDS.some((s) => s === seconds) ? seconds : USUAL
  } catch {
    return USUAL
  }
}

export function useSearchSeconds() {
  const [seconds, setSeconds] = useState(savedSearchSeconds)
  const choose = useCallback((next: number) => {
    setSeconds(next)
    try {
      globalThis.localStorage?.setItem(STORED, `${next}`)
    } catch {
      // storage unavailable
    }
  }, [])
  return [seconds, choose] as const
}
