import { useSyncExternalStore } from 'react'

/*
 * The variants panel's state, outside the page's results (a result coming in remakes them): open
 * for a family (its original's id), so it stays open on another of its pages (after deleting the
 * one shown) and not on an unrelated one
 */
let panelFor: string | undefined
const listeners = new Set<() => void>()

export function setPanelFor(rootId: string | undefined) {
  panelFor = rootId
  for (const listener of listeners) listener()
}

export function usePanelFor() {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange)
      return () => {
        listeners.delete(onChange)
      }
    },
    () => panelFor
  )
}
