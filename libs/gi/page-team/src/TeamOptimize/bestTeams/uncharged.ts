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

/** How long a Stygian fight lasts at most, seconds */
const FIGHT_SECONDS = 120

/**
 * The share of the Energy its Bursts take with which a member loses none of them. It keeps what it
 * gets in the first rotation, without Bursts, and one ready a few seconds late is still played: over
 * a whole fight it makes up for as much as a rotation's share of it
 */
export const enoughEnergy = (rotationSeconds: number): number =>
  Math.max(0.5, 1 - rotationSeconds / FIGHT_SECONDS)

/**
 * A member with the Energy for fewer of its Bursts than this is played with fewer: it is nearer to
 * one every other time than to all of them. Above, only some are late
 */
const ONE_IN_FOUR_LOST = 0.75

/** The rotations from a Burst to the next that come nearest to `pace` Bursts a rotation */
const nearest = (pace: number): number => {
  let n = 1
  while (n < RAREST_BURST && pace < (1 / n + 1 / (n + 1)) / 2 - 1e-9) n++
  return n
}

/** Whether a member has no Energy for the Bursts it is played with */
export const farShort = ({ uncharged }: Pick<BestTeamRow, 'uncharged'>) =>
  !!uncharged?.length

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
 * The members of `short` with no Energy for their Bursts, the shortest first, and what can be done.
 * Each has `pace`: of the Bursts it is played with, those it has the Energy for over a whole fight
 */
function lacking(
  members: readonly CharacterKey[],
  { onField, kqm }: TeamOpt,
  { played, builds, energyRecharge }: KqmResult,
  short: readonly CharacterKey[]
) {
  if (!short.length || !played?.energy || !played.rotationTime) return []
  const keys = [...members]
  const of = <T>(read: (b: NonNullable<(typeof builds)[CharacterKey]>) => T) =>
    Object.fromEntries(
      Object.entries(builds).map(([k, build]) => [k, read(build)])
    )
  const { tracked, averageTargets, opening } = calculateEnergyRecharge(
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
  const enough = enoughEnergy(played.rotationTime)
  return short
    .map((k) => {
      const value = energyRecharge[k]?.value ?? 0
      // (a Burst is played when it is ready, not at its written instant: the average tells)
      const needs = [tracked?.[k]?.required, averageTargets?.[k]].filter(
        (need) => need !== undefined
      )
      const need = needs.length
        ? Math.min(...needs)
        : (energyRecharge[k]?.minimum ?? 0)
      // (over a whole fight: what it got in the first rotation makes up for the rest)
      const pace = Math.min(1, value / need / enough)
      // (rotations it still waits, when its first Burst is due)
      const first = opening?.[k]?.required
      const wait = first ? (1 - Math.min(1, value / first)) / (pace || 1) : 0
      return { k, pace, isShort: pace < ONE_IN_FOUR_LOST, isLate: wait > 0.5 }
    })
    .filter((m) => m.isShort || m.isLate)
    .sort((a, b) => a.pace - b.pace)
}

/** Who has no Energy for the Bursts it was played with (`farShort`) */
export const unchargedOf = (...of: Parameters<typeof lacking>) =>
  lacking(...of).flatMap(({ k, isShort }) => (isShort ? [k] : []))

/**
 * What else is left out after a run that left out `was`, for the member shortest of Energy alone (it
 * changes what the others get): one rotation more between two Bursts, as many as its Energy asks,
 * else only its first one, when that would come nearer to the third rotation than to the second.
 * Undefined: everyone has the Energy, or none can burst any less
 */
export function moreSkipped(
  members: readonly CharacterKey[],
  teamOpt: TeamOpt,
  result: KqmResult,
  short: readonly CharacterKey[],
  was: SkippedBursts | undefined
): SkippedBursts | undefined {
  const cadence = result.played?.energy?.cadence
  for (const { k, pace, isShort } of lacking(members, teamOpt, result, short)) {
    // (no Burst of its whole Energy, only special ones as Varesa's: a cadence leaves none of them out)
    if (cadence?.[k] === 0) continue
    // (at least the cadence asked for before: a run may report the Bursts as played every rotation
    // all the same, and asking for it again would never end)
    const now = Math.max(1, Math.round(cadence?.[k] ?? 1), was?.every[k] ?? 1)
    const late = was?.late ?? []
    if (!isShort) {
      if (now > 1 || late.includes(k)) continue
      return { every: { ...was?.every }, late: [...late, k] }
    }
    if (now >= RAREST_BURST) continue
    const n = Math.min(RAREST_BURST, Math.max(now + 1, nearest(pace / now)))
    return {
      every: { ...was?.every, [k]: n },
      late: late.filter((l) => l !== k),
    }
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

/** Who loses Bursts for want of Energy; where that is not worked out, who is short of it */
export const lostBursts = ({
  erShort,
  uncharged,
}: Pick<BestTeamRow, 'erShort' | 'uncharged'>): CharacterKey[] =>
  uncharged ?? erShort

export const skippedMembers = ({
  skipped,
}: Pick<BestTeamRow, 'skipped'>): CharacterKey[] => [
  ...(Object.keys(skipped?.every ?? {}) as CharacterKey[]),
  ...(skipped?.late ?? []),
]
