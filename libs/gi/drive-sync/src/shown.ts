import { countUse, type UseName } from '@genshin-optimizer/gi/usage'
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
  const before = shown
  shown = { ...shown, ...changes }
  count(before, shown)
  for (const listener of listeners) listener()
}
export const showOff = (changes: Partial<Shown> = {}) => {
  shown = OFF
  show(changes)
}

const PROBLEMS: Readonly<Record<Problem, UseName>> = {
  signin: 'drive-signed-out',
  offline: 'drive-offline',
  busy: 'drive-busy',
  missing: 'drive-busy',
  full: 'drive-full',
  gone: 'drive-gone',
  newer: 'drive-newer',
  other: 'drive-error',
}
const SIGN_IN_PROBLEMS: Readonly<
  Record<NonNullable<Shown['signInProblem']>, UseName>
> = {
  denied: 'drive-cancelled',
  scope: 'drive-unticked',
  expired: 'drive-not-connected',
  offline: 'drive-not-connected',
  failed: 'drive-not-connected',
}
/** Counts what comes up, once however long it stays (what the player does: `connection.ts`) */
function count(before: Shown, now: Shown) {
  const { account, news, problem, signInProblem } = now
  if (account && !before.account && problem !== 'signin') countUse('drive-on')
  if (news && news.id !== before.news?.id) countUse('drive-news')
  if (now.questions.length && !before.questions.length) countUse('drive-asked')
  if (now.dialog === 'versions' && before.dialog !== 'versions')
    countUse('drive-versions')
  if (problem && problem !== before.problem) countUse(PROBLEMS[problem])
  if (signInProblem && signInProblem !== before.signInProblem)
    countUse(SIGN_IN_PROBLEMS[signInProblem])
}

const follow = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export const getShown = () => shown
export const useShown = () => useSyncExternalStore(follow, getShown, getShown)
