import {
  EVERY_OTHER_BURST,
  isUnpacedBurst,
  type SimulationResult,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'

type Action = SimulationResult['actions'][number]
type Skipped = NonNullable<SimulationResult['skippedOptionalBursts']>[number]

/** Whether `sim`'s kept span starts with a counted opener (its actions carry `openerIndex`). */
export function hasCountedOpener(
  sim: Pick<SimulationResult, 'start' | 'frames' | 'actions' | 'waits'>
) {
  const { start, frames } = sim
  const end = start + frames
  return (
    sim.actions.some(
      (a) => a.start >= start && a.start < end && a.openerIndex !== undefined
    ) ||
    (sim.waits ?? []).some(
      (w) => w.start >= start && w.start < end && w.openerIndex !== undefined
    )
  )
}

/**
 * Whether a member's Bursts used when ready come in some of the rotations only, never skipped
 * ("E?/Q?", where the Skill isn't ready): that is how often they are used, nothing left to halve
 */
export const burstsComeSeldom = (
  fullBurstActions: readonly Action[],
  rotations: number
) =>
  fullBurstActions.filter((a) => a.openerIndex === undefined).length < rotations

/**
 * A member's Burst cadence in the written rotation's repeats (excluding a counted opener): when
 * `everyNthBursts` already thinned the repeats and cooldown skipped none of the kept Bursts, keep
 * the played cadence instead of dividing `copies / bursts` (which rounds 5/2 or 3/1 up to 3).
 */
export function copyBurstCadence(
  key: CharacterKey,
  fullBurstActions: readonly Action[],
  skipped: readonly Skipped[],
  bursts: number,
  copyCount: number,
  playedCadence?: Partial<Record<CharacterKey, number>>
) {
  const playedEvery = Math.round(playedCadence?.[key] ?? 1)
  if (copyCount === 0) return playedEvery >= 2 ? playedEvery : bursts ? 1 : 0
  const copyActions = fullBurstActions.filter(
    (a) => a.openerIndex === undefined
  )
  const copyOptional = copyActions.filter(isUnpacedBurst).length
  const copyMandatory = copyActions.length - copyOptional
  const copySkipped = skipped.filter((s) => !s.opener)
  const copyCooldownSkipped = copySkipped.filter((s) => !s.cadence).length
  if (
    playedEvery >= 2 &&
    copyCooldownSkipped === 0 &&
    // (none in a whole cycle of it: it falls on the rotations that have something else to play)
    (copyActions.length > 0 ||
      (copyCount < playedEvery && copySkipped.some((s) => s.cadence)))
  )
    return playedEvery
  const copyBursts =
    copyMandatory +
    (copyOptional > 0 &&
    copySkipped.length === 0 &&
    !burstsComeSeldom(fullBurstActions, copyCount)
      ? copyOptional / 2
      : copyOptional)
  return copyBursts ? copyCount / copyBursts : 0
}

/**
 * Whether every second one of a member's Bursts used when ready is to be left out
 * (`EVERY_OTHER_BURST`): the written rotation holds more than one Burst, and all of them played, so
 * no number of rotations tells the half that is counted from the half that is not
 */
export function burstsAlternate(
  key: CharacterKey,
  fullBurstActions: readonly Action[],
  skipped: readonly Skipped[],
  copyCount: number,
  playedCadence?: Partial<Record<CharacterKey, number>>
) {
  const copySkipped = skipped.filter((s) => !s.opener)
  const played = playedCadence?.[key] ?? 1
  if (played === EVERY_OTHER_BURST) return copySkipped.some((s) => s.cadence)
  const copyActions = fullBurstActions.filter(
    (a) => a.openerIndex === undefined
  )
  return (
    Math.round(played) < 2 &&
    !copySkipped.length &&
    copyCount > 0 &&
    copyActions.length > copyCount &&
    copyActions.some(isUnpacedBurst)
  )
}

/**
 * A member's Burst cadence for the calculator's rotation average: the counted rotations over its
 * Bursts, but after a counted opener never rarer than the copies' cadence when it bursts more than
 * once. A gauge holds one Burst's Energy, so an opener without the Burst pays for the first only
 * (Bursts in rotations 2–4 of 4 need a rotation's Energy each, not 4/3 of one).
 */
export function averageBurstEvery(
  bursts: number,
  rotations: number,
  copyCount: number,
  copyCadence: number
) {
  const average = bursts ? rotations / bursts : 0
  return copyCount < rotations && bursts > 1 && copyCadence > 0
    ? Math.min(average, copyCadence)
    : average
}
