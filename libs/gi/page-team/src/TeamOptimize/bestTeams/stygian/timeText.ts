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

/** `m:ss`; a dash when it is not known */
export function timeText(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0)
    return '—'
  const total = whole(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** The whole seconds over the time a boss is to be beaten in; 0 within it */
export const overBy = (seconds: number): number =>
  seconds > BOSS_SECONDS ? whole(seconds) - BOSS_SECONDS : 0
