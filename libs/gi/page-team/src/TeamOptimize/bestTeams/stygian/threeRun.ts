// juanlab: three teams for Stygian Onslaught, the search under way or last ended: it goes on whichever page is open.
// Only types here: the site's bar reads it, without the search's code
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useSyncExternalStore } from 'react'
import type { MadeFrom } from '../keptResult'
import type { ThreeState } from './useThreeTeams'

export interface ThreeRun {
  /** (weak: a database replaced by an import is not held once the search ends) */
  database: WeakRef<ArtCharDatabase>
  /** The language its rotations name the characters in */
  language: string
  cancelled: boolean
  state: ThreeState
  /** What it reads, once it does: a team saved meanwhile is no change to it */
  made?: MadeFrom
}

/** One only: the latest */
let latest: ThreeRun | undefined
const listeners = new Set<() => void>()
const tell = () => {
  for (const listener of [...listeners]) listener()
}

export const latestThree = () => latest
export function beginThree(run: ThreeRun) {
  if (latest) latest.cancelled = true
  latest = run
  tell()
}
export function setThree(run: ThreeRun, state: ThreeState) {
  run.state = state
  if (run === latest) tell()
}
export function stopThree() {
  if (latest?.state.kind !== 'running') return
  latest.cancelled = true
  setThree(latest, { ...latest.state, stopping: true })
}
export function onThree(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const isRunning = () => latest?.state.kind === 'running'
/** Whether a search for the three teams is under way */
export const useThreeRunning = () => useSyncExternalStore(onThree, isRunning)
