import type { SimulationResult } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'

type Action = SimulationResult['actions'][number]
type Skipped = NonNullable<SimulationResult['skippedOptionalBursts']>[number]

/** A Burst used when ready ("Q?", "Q/N3") with no cadence of its own written ("Q?[every=2]") */
export const isUnpacedBurst = (a: Action) =>
  (a.optional || /\?$/.test(a.text)) && !a.every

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
    (copyActions.length > 0 || copySkipped.some((s) => s.cadence))
  )
    return playedEvery
  const copyBursts =
    copyMandatory +
    (copyOptional > 0 && copyCooldownSkipped === 0
      ? copyOptional / 2
      : copyOptional)
  return copyBursts ? copyCount / copyBursts : 0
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
