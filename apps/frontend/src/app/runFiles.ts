import type { PageName } from '@genshin-optimizer/gi/usage'
import { useEffect, useSyncExternalStore } from 'react'
import { newerBuild, onNewerBuild } from './updateCheck'

/** The scripts of the workers, which they share (stamped into the page at build time) */
declare const __GO_RUN_FILES__: string[] | undefined

/** Where runs start, and the pages before */
const PAGES: PageName[] = ['teams', 'team', 'team-optimize', 'team-kqm']

/** After the page's own scripts (ms) */
const WAIT_MS = 1500
/** Nothing of a file came for this long: it won't. A slow line may be busy with other files (ms) */
const STALLED_MS = 30_000
const asked = new Set<string>()
let isFetching = false
const isReplaced = () => !!newerBuild()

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

/** One after the other: side by side they would hold up each other, and what the page needs now */
async function fetchAhead(files: string[]) {
  if (isFetching) return
  isFetching = true
  for (const file of files) {
    if (asked.has(file)) continue
    asked.add(file)
    await fetchWhole(file)
      // (Chrome lets a second request for a file wait for the first, unless it is a reload)
      .catch(() => fetchWhole(file, 'reload'))
      .catch(() => asked.delete(file))
  }
  isFetching = false
}

/**
 * Has the workers in the browser's cache before a run starts: they are 0.9 MB, new after every
 * deploy, and a run whose worker doesn't come has to do its work on the page. The site drops the
 * files of earlier builds in time: a tab left open gets its own once a newer build is live.
 */
export function useRunFiles(page: PageName) {
  const isNeeded =
    useSyncExternalStore(onNewerBuild, isReplaced) || PAGES.includes(page)
  useEffect(() => {
    const files = __GO_RUN_FILES__
    if (!files || !isNeeded || isMetered()) return
    const timer = setTimeout(() => fetchAhead(files), WAIT_MS)
    return () => clearTimeout(timer)
  }, [isNeeded, page])
}
