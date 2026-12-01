import { useSyncExternalStore } from 'react'

/**
 * How a result is shown: compact cards (the builds side by side, no art), its tiles (art, builds), or
 * the simple theorycrafting sheet
 */
export type ResultView = 'compact' | 'tiles' | 'sheet'

const VIEW_KEY = 'teamOpt.resultView'
const listeners = new Set<() => void>()
let cached: ResultView | undefined

// (the key once held only 'sheet', tiles being the default: nothing stored is now compact)
function load(): ResultView {
  try {
    const stored = globalThis.localStorage?.getItem(VIEW_KEY)
    return stored === 'sheet' || stored === 'tiles' ? stored : 'compact'
  } catch {
    return 'compact'
  }
}

const read = () => {
  cached ??= load()
  return cached
}

function setResultView(view: ResultView) {
  cached = view
  try {
    if (view === 'compact') globalThis.localStorage?.removeItem(VIEW_KEY)
    else globalThis.localStorage?.setItem(VIEW_KEY, view)
  } catch {
    // (restricted storage: kept for this visit)
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (e: StorageEvent) => {
    if (e.key !== VIEW_KEY && e.key !== null) return
    cached = load()
    listener()
  }
  globalThis.window?.addEventListener?.('storage', onStorage)
  return () => {
    listeners.delete(listener)
    globalThis.window?.removeEventListener?.('storage', onStorage)
  }
}

/** The player's result view, kept in this browser for every team */
export function useResultView(): [ResultView, (view: ResultView) => void] {
  return [useSyncExternalStore(subscribe, read, () => 'compact'), setResultView]
}
