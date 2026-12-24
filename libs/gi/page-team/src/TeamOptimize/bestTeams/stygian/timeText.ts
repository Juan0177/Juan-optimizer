// juanlab: three teams for Stygian Onslaught, a boss's time in words
import { BOSS_SECONDS } from './types'

/**
 * Whole seconds, rounded as Team optimize shows a fight's time; just over the limit is a second over
 * it (else it would read as the limit, and as too long)
 */
const whole = (seconds: number) =>
  seconds > BOSS_SECONDS
    ? Math.max(BOSS_SECONDS + 1, Math.round(seconds))
    : Math.round(seconds)

const known = (seconds: number | undefined): seconds is number =>
  seconds !== undefined && Number.isFinite(seconds) && seconds >= 0

const minutes = (total: number) =>
  `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`

/** A boss's time, `m:ss`; a dash when it is not known */
export const timeText = (seconds: number | undefined): string =>
  known(seconds) ? minutes(whole(seconds)) : '—'

/** The sum of the bosses' times as `timeText` shows them; a dash when one is not known */
export const totalText = (times: readonly (number | undefined)[]): string =>
  times.length && times.every(known)
    ? minutes(times.reduce((sum, seconds) => sum + whole(seconds), 0))
    : '—'

/** The whole seconds over the time a boss is to be beaten in; 0 within it */
export const overBy = (seconds: number): number =>
  seconds > BOSS_SECONDS ? whole(seconds) - BOSS_SECONDS : 0
