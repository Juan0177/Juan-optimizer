import { isOutOfMemory, noteOutOfMemory } from '@genshin-optimizer/common/util'
import type {
  TeamOptEmptySlot,
  TeamOptPoolCauses,
  TeamOptShortfall,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  TeamOptCancelled,
  TeamOptRequirementsUnmet,
  TeamOptSetRulesUnmet,
  TeamOptSettingsError,
  TeamOptSlotsUnfilled,
  TeamOptWorkerUnavailable,
} from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RunWhy } from '@genshin-optimizer/gi/usage'

export type MemberShortfalls = Partial<Record<CharacterKey, TeamOptShortfall[]>>

/** What stopped a run or a rotation search, for `RunProblem` to say */
export type RunFailure =
  /** Slots no artifact fills */
  | {
      type: 'slots'
      slots: Partial<Record<CharacterKey, TeamOptEmptySlot[]>>
      pool?: TeamOptPoolCauses
    }
  /** Members no build of their artifacts keeps to the allowed sets */
  | {
      type: 'sets'
      characterKeys: CharacterKey[]
      kept?: MemberShortfalls
      pool?: TeamOptPoolCauses
    }
  /** Minimums no build reaches */
  | {
      type: 'requirements'
      shortfalls: MemberShortfalls
      kept?: MemberShortfalls
      pool?: TeamOptPoolCauses
    }
  /** Settings no run can follow: which, and what to change */
  | { type: 'settings'; message: string }
  /** Nothing to play: of the rotation written, or of those a search makes up */
  | { type: 'unplayable'; isWritten?: boolean }
  /** Nothing the player set: the site, the connection or the browser */
  | { type: 'broken'; why: 'load' | 'memory' | 'other'; detail: string }

const NOTHING_TO_PLAY = /^The written rotation has no actions to play/
const NOT_LOADED =
  /dynamically imported module|module script failed|importScripts|failed to fetch|load failed|networkerror|could not load|did not start|worker failed|unable to preload/i

/** The same, as the site's usage counts name it */
export const whyOf = (failure: RunFailure): RunWhy =>
  failure.type === 'broken' ? failure.why : failure.type

const messageOf = (error: unknown): string => {
  const message = (error as { message?: unknown } | undefined)?.message
  if (typeof message === 'string') return message
  // (a worker whose file does not load ends with an event that says nothing)
  return typeof Event !== 'undefined' && error instanceof Event
    ? ''
    : String(error)
}

/** One nobody knows the reason of */
export const unknownFailure = (detail: string): RunFailure => ({
  type: 'broken',
  why: 'other',
  detail,
})

export function runFailureOf(error: unknown): RunFailure {
  if (error instanceof TeamOptSlotsUnfilled)
    return { type: 'slots', slots: error.slots, pool: error.pool }
  if (error instanceof TeamOptSetRulesUnmet)
    return {
      type: 'sets',
      characterKeys: error.characterKeys,
      kept: error.kept,
      pool: error.pool,
    }
  if (error instanceof TeamOptRequirementsUnmet)
    return {
      type: 'requirements',
      shortfalls: error.shortfalls,
      kept: error.kept,
      pool: error.pool,
    }
  const detail = messageOf(error).replace(/^(Uncaught )?(\w*Error: )+/, '')
  if (error instanceof TeamOptSettingsError)
    return { type: 'settings', message: detail }
  if (NOTHING_TO_PLAY.test(detail))
    return { type: 'unplayable', isWritten: true }
  return {
    type: 'broken',
    why: isOutOfMemory(detail)
      ? 'memory'
      : !detail || NOT_LOADED.test(detail)
        ? 'load'
        : 'other',
    detail,
  }
}

/**
 * `runFailureOf`, with what broke by itself logged: the site's error counts read the log. After one
 * for which there was too little memory the next runs take less.
 */
export function loggedFailure(error: unknown): RunFailure {
  const failure = runFailureOf(error)
  if (failure.type === 'broken' && !(error instanceof TeamOptCancelled)) {
    if (failure.why === 'memory') noteOutOfMemory()
    console.error(error)
  }
  return failure
}

/** Throws the error again, unless a worker is missing: the run then goes on on the page */
export function needsWorker(error: unknown, isCancelled = false) {
  if (isCancelled || !(error instanceof TeamOptWorkerUnavailable)) throw error
  console.warn('Team optimize runs on the page:', error)
}

/** Which failures say most of why several rotations had no builds: those that stop any of them first */
const SAYS_MOST: RunFailure['type'][] = [
  'settings',
  'slots',
  'sets',
  'requirements',
  'unplayable',
  'broken',
]

/** Of what stopped each of several tries, the last of those that say most */
export const mainFailure = (
  failures: readonly RunFailure[]
): RunFailure | undefined =>
  SAYS_MOST.flatMap((type) =>
    failures.filter((f) => f.type === type).slice(-1)
  )[0]
