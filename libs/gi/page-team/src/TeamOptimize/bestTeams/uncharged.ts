// juanlab: find the best teams, the Bursts a member has no Energy for: left out, as nobody waits for them
import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import {
  automaticEnergyCalculator,
  calculateEnergyRecharge,
} from '@genshin-optimizer/engine/energy'
import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import type { BurstEvery } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import type { TFunction } from 'i18next'
import type { BestTeamRow } from './searchRows'

/** The Bursts left out for want of Energy, over those of a first rotation from none */
export interface SkippedBursts {
  /** Members who burst in one of every N rotations (2 or more) */
  every: BurstEvery
  /** Members whose Burst is not ready in the second rotation either, only that once */
  late: CharacterKey[]
}

/** A Burst is played at least this often: one still short of Energy then is said to be */
export const RAREST_BURST = 4

/**
 * Energy Recharge needed over what a member has, up to which its Burst is played all the same: a
 * tenth of its cost is a particle or two, a moment's wait
 */
const NEAR = 1 / 0.9

/** Whether a member lacks more Energy than a moment's wait gives */
export const farShort = (
  row: Pick<BestTeamRow, 'erShort' | 'result'>
): boolean =>
  row.erShort.some((k) => {
    const energy = row.result.energyRecharge[k]
    return !energy || energy.minimum > energy.value * NEAR
  })

/**
 * A rotation's Energy with the first Burst of the fight of `late` members left out: what they need is
 * then to have the next ones
 */
export function withoutFirstBursts(
  energy: RotationEnergy,
  late: readonly CharacterKey[]
): RotationEnergy {
  const { opening, timeline } = energy
  if (!late.length) return energy
  const waiting = new Set(late)
  const isFirst = (characterKey: CharacterKey) => waiting.delete(characterKey)
  return {
    ...energy,
    ...(opening && {
      opening: opening.filter(
        ({ characterKey, castTime, seconds }) =>
          !(late.includes(characterKey) && castTime - seconds < 1e-6)
      ),
    }),
    ...(timeline?.opening && {
      timeline: {
        ...timeline,
        opening: {
          ...timeline.opening,
          events: timeline.opening.events.filter(
            (event) =>
              !(
                event.kind === 'burst' &&
                event.amount > 0 &&
                isFirst(event.character)
              )
          ),
        },
      },
    }),
  }
}

/**
 * What else is left out after a run that left out `was`, for the member shortest of Energy alone (it
 * changes what the others get): only its first Burst when the ones after it are paid for, else one
 * rotation more between two (as many as the average Energy asks at least). Undefined: nobody is short
 * by more than a moment's wait (`NEAR`), or none can burst any less
 */
export function moreSkipped(
  members: readonly CharacterKey[],
  { onField, kqm }: TeamOpt,
  { played, builds, energyRecharge }: KqmResult,
  short: readonly CharacterKey[],
  was: SkippedBursts | undefined
): SkippedBursts | undefined {
  if (!short.length || !played?.energy || !played.rotationTime) return undefined
  const keys = [...members]
  const of = <T>(read: (b: NonNullable<(typeof builds)[CharacterKey]>) => T) =>
    Object.fromEntries(
      Object.entries(builds).map(([k, build]) => [k, read(build)])
    )
  const { tracked, averageTargets } = calculateEnergyRecharge(
    keys,
    automaticEnergyCalculator(
      keys,
      kqm?.energyCalculator,
      played.rotationTime,
      onField ?? keys[0]!,
      kqm?.constellations,
      played.energy
    ),
    of((b) => b.weapon.key),
    of((b) => b.weapon.refinement),
    of((b) => b.sets)
  )
  const needs = (k: CharacterKey, need: number | undefined) =>
    (need ?? 0) / (energyRecharge[k]?.value || 1)
  const next = short
    .filter((k) => needs(k, energyRecharge[k]?.minimum) > NEAR)
    .sort(
      (a, b) =>
        needs(b, energyRecharge[b]?.minimum) -
        needs(a, energyRecharge[a]?.minimum)
    )
  for (const k of next) {
    // (at least the cadence asked for before: a run may report the Bursts as played every rotation
    // all the same, and asking for it again would never end)
    const now = Math.max(
      1,
      Math.round(played.energy.cadence?.[k] ?? 1),
      was?.every[k] ?? 1
    )
    const late = (was?.late ?? []).filter((l) => l !== k)
    if (
      now < 2 &&
      late.length === (was?.late ?? []).length &&
      needs(k, tracked?.[k]?.required ?? Number.POSITIVE_INFINITY) <= NEAR
    )
      return { every: { ...was?.every }, late: [...late, k] }
    if (now >= RAREST_BURST) continue
    const asked = Math.ceil(now * needs(k, averageTargets?.[k]))
    const n = Math.min(RAREST_BURST, Math.max(now + 1, asked))
    return { every: { ...was?.every, [k]: n }, late }
  }
  return undefined
}

/** Whether two runs leave out the same Bursts */
export const sameSkipped = (
  a: SkippedBursts | undefined,
  b: SkippedBursts | undefined
): boolean => {
  const every = (s: SkippedBursts | undefined) =>
    Object.entries(s?.every ?? {})
      .filter(([, n]) => (n ?? 1) > 1)
      .sort(([x], [y]) => x.localeCompare(y))
      .join()
  const late = (s: SkippedBursts | undefined) =>
    [...(s?.late ?? [])].sort().join()
  return every(a) === every(b) && late(a) === late(b)
}

/** What is left out, a line for each member; none: [] */
export const skippedLines = (
  t: TFunction,
  { skipped }: Pick<BestTeamRow, 'skipped'>,
  nameOf: (k: CharacterKey) => string
): string[] => [
  ...Object.entries(skipped?.every ?? {}).map(([k, n]) =>
    t('juanlab:bestTeams.skipEvery', { name: nameOf(k as CharacterKey), n })
  ),
  ...(skipped?.late ?? []).map((k) =>
    t('juanlab:bestTeams.skipLate', { name: nameOf(k) })
  ),
]

export const skippedMembers = ({
  skipped,
}: Pick<BestTeamRow, 'skipped'>): CharacterKey[] => [
  ...(Object.keys(skipped?.every ?? {}) as CharacterKey[]),
  ...(skipped?.late ?? []),
]
