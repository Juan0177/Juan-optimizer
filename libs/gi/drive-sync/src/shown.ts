import { useSyncExternalStore } from 'react'
import type { SignInAnswer } from './answer'
import type { Account, DriveProblem } from './drive'
import type { Question } from './sync'

/** What the last round could not do */
export type Problem =
  | DriveProblem
  /** The copy in Drive was deleted */
  | 'gone'
  /** Another device has a newer version of the site */
  | 'newer'

/** What another device changed, as it was taken in here */
export interface News {
  id: number
  from: string
  /** Much of what was here is gone with it, or something changed here gave way to it */
  isMuchGone: boolean
  isReplaced: boolean
}

/** The sync as the page shows it */
export interface Shown {
  /** The account connected (none: the sync is off) */
  account?: Account
  isConnecting: boolean
  signInProblem?: SignInAnswer['problem'] | 'offline'
  isSyncing: boolean
  problem?: Problem
  /** Something is to be taken in, once the player is not in the middle of something */
  isWaiting: boolean
  questions: readonly Question[]
  /** When the last round went well */
  syncedAt?: number
  news?: News
  dialog?: 'questions' | 'versions'
}

const OFF: Shown = {
  isConnecting: false,
  isSyncing: false,
  isWaiting: false,
  questions: [],
}
let shown = OFF
const listeners = new Set<() => void>()

export function show(changes: Partial<Shown>) {
  shown = { ...shown, ...changes }
  for (const listener of listeners) listener()
}
export const showOff = (changes: Partial<Shown> = {}) => {
  shown = OFF
  show(changes)
}

const follow = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export const getShown = () => shown
export const useShown = () => useSyncExternalStore(follow, getShown, getShown)
