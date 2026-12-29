import type { PageName } from '@genshin-optimizer/gi/usage'
import { useEffect } from 'react'

/** The scripts of a run's workers, by the page it starts from (stamped into the page at build time) */
declare const __GO_RUN_FILES__: Partial<Record<PageName, string[]>> | undefined

/** After the page's own scripts (ms) */
const WAIT_MS = 1500
/** Nothing of a file came for this long: it won't (ms) */
const STALLED_MS = 10_000
const asked = new Set<string>()

/** On a connection that is metered or very slow, nothing is fetched ahead */
export function isMetered() {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string }
  }
  return !!(connection?.saveData || connection?.effectiveType?.includes('2g'))
}

/** Reads a file to its end: the browser keeps only whole ones. One that stops coming is given up */
async function fetchWhole(file: string, cache?: RequestCache) {
  const stop = new AbortController()
  let late: ReturnType<typeof setTimeout> | undefined
  const wait = () => {
    clearTimeout(late)
    late = setTimeout(() => stop.abort(), STALLED_MS)
  }
  try {
    wait()
    const { body } = await fetch(file, {
      cache,
      signal: stop.signal,
      priority: 'low',
    } as RequestInit)
    const reader = body?.getReader()
    while (reader && !(await reader.read()).done) wait()
  } finally {
    clearTimeout(late)
  }
}

async function fetchAhead(file: string) {
  if (asked.has(file)) return
  asked.add(file)
  await fetchWhole(file)
    // (Chrome lets a second request for a file wait for the first, unless it is a reload)
    .catch(() => fetchWhole(file, 'reload'))
    .catch(() => asked.delete(file))
}

/**
 * Has a run's workers in the browser's cache before it starts: they are 0.9 MB each, new after every
 * deploy, and a run whose worker doesn't come has to do its work on the page
 */
export function useRunFiles(page: PageName) {
  useEffect(() => {
    const files = __GO_RUN_FILES__?.[page]
    if (!files || isMetered()) return
    const timer = setTimeout(() => {
      for (const file of files) void fetchAhead(file)
    }, WAIT_MS)
    return () => clearTimeout(timer)
  }, [page])
}
