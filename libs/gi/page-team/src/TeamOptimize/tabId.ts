/*
 * Each browser tab has an id that outlives a reload. A duplicated tab starts with a copy of the
 * first one's `sessionStorage`, its id included: whoever has an id holds a lock named after it, and
 * a tab that can't have that lock is a copy, which takes an id of its own.
 */
const KEY = 'kqmTab'
/** How long the page before this one may take to let go of the tab's id */
const HANDOVER_MS = 500

let id: string | undefined
let isStarted = false
let release: (() => void) | undefined
const listeners = new Set<() => void>()

const newId = () => Math.random().toString(36).slice(2)
function savedId() {
  try {
    return sessionStorage.getItem(KEY) ?? undefined
  } catch {
    return undefined
  }
}
function take(own: string) {
  id = own
  try {
    sessionStorage.setItem(KEY, own)
  } catch {
    // storage unavailable
  }
  for (const listener of listeners) listener()
}

/** Takes the id once its lock is this page's, until the page is left */
function claim(wanted: string) {
  const { locks } = navigator
  if (!locks) return take(wanted)
  const wait = new AbortController()
  const timer = setTimeout(() => wait.abort(), HANDOVER_MS)
  locks
    .request(`tab:${wanted}`, { signal: wait.signal }, () => {
      clearTimeout(timer)
      take(wanted)
      return new Promise<void>((resolve) => {
        release = resolve
      })
    })
    .catch(() => {
      clearTimeout(timer)
      claim(newId())
    })
}

function start() {
  if (isStarted) return
  isStarted = true
  claim(savedId() ?? newId())
  window.addEventListener('pagehide', () => release?.())
  window.addEventListener('pageshow', ({ persisted }) => {
    if (persisted && id) claim(id)
  })
}

/** This browser tab's id; undefined for a moment, until it is sure that no other tab has it */
export function tabId(): string | undefined {
  start()
  return id
}

/** Calls `listener` when the tab has its id */
export function followTabId(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
