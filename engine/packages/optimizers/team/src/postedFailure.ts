import type { PostedError } from '@genshin-optimizer/common/util'
import { errorFrom, postedError } from '@genshin-optimizer/common/util'
import {
  TeamOptRequirementsUnmet,
  TeamOptSetRulesUnmet,
  TeamOptSettingsError,
  TeamOptSlotsUnfilled,
} from './solveTypes'

/** What stopped a run or a pick, as its worker posts it: the page tells them apart by their class */
export type PostedFailure =
  | ({ type: 'requirements' } & Pick<
      TeamOptRequirementsUnmet,
      'shortfalls' | 'kept' | 'pool'
    >)
  | ({ type: 'sets' } & Pick<
      TeamOptSetRulesUnmet,
      'characterKeys' | 'kept' | 'pool'
    >)
  | ({ type: 'slots' } & Pick<TeamOptSlotsUnfilled, 'slots' | 'pool'>)
  | ({ type: 'error'; isSettings?: boolean } & PostedError)

export function postedFailure(error: unknown): PostedFailure {
  if (error instanceof TeamOptRequirementsUnmet) {
    const { shortfalls, kept, pool } = error
    return { type: 'requirements', shortfalls, kept, pool }
  }
  if (error instanceof TeamOptSetRulesUnmet) {
    const { characterKeys, kept, pool } = error
    return { type: 'sets', characterKeys, kept, pool }
  }
  if (error instanceof TeamOptSlotsUnfilled) {
    const { slots, pool } = error
    return { type: 'slots', slots, pool }
  }
  return {
    type: 'error',
    ...postedError(error),
    isSettings: error instanceof TeamOptSettingsError,
  }
}

export function failureFrom(posted: PostedFailure): Error {
  switch (posted.type) {
    case 'requirements':
      return new TeamOptRequirementsUnmet(
        posted.shortfalls,
        posted.kept,
        posted.pool
      )
    case 'sets':
      return new TeamOptSetRulesUnmet(
        posted.characterKeys,
        posted.kept,
        posted.pool
      )
    case 'slots':
      return new TeamOptSlotsUnfilled(posted.slots, posted.pool)
    case 'error':
      return errorFrom(posted, posted.isSettings ? TeamOptSettingsError : Error)
  }
}
