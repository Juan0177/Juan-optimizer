import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import {
  defaultEnergyCalculator,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import { MAX_LOOPS } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'

/** Members whose Burst plays only every Nth rotation (the others every rotation) */
export type BurstEvery = Partial<Record<CharacterKey, number>>

/** Plays of a rotation `measuredEnergy` makes at most to find the cadence it measures */
const CADENCE_PLAYS = 4

/**
 * The Burst cadence a play's Energy has the ER calculator count (an optional "Q?" never skipped
 * counts every 2nd), as runs play a saved one: past `MAX_LOOPS` rotations, every rotation (a "Q?"
 * its cooldown skips that rarely is played so already). Undefined: every member every rotation.
 */
export function burstEveryMeasured(
  keys: readonly CharacterKey[],
  energy: RotationEnergy | undefined
): BurstEvery | undefined {
  const members = withRotationEnergy(
    defaultEnergyCalculator(keys),
    keys,
    energy
  ).members
  const every = Object.fromEntries(
    keys.map((k) => {
      const n = energy?.cadence?.[k] ?? members[k]?.burstEvery ?? 1
      return [k, Math.round(n) <= MAX_LOOPS ? n : 1]
    })
  ) as BurstEvery
  return Object.values(every).some((n) => n !== 1) ? every : undefined
}

/** A cadence with the members set (`fixed`) as they are set; undefined: every rotation */
const withFixed = (
  burstEvery: BurstEvery | undefined,
  fixed: BurstEvery | undefined
): BurstEvery | undefined => {
  const every = { ...burstEvery, ...fixed }
  return Object.values(every).some((n) => n !== 1) ? every : undefined
}

/** The cadence as `everyNthBursts` plays it: every Nth from 2, else every rotation */
const playedPrint = (
  keys: readonly CharacterKey[],
  burstEvery: BurstEvery | undefined
) =>
  JSON.stringify(
    keys.map((k) => {
      const n = Math.round(burstEvery?.[k] ?? 1)
      return n >= 2 ? n : 1
    })
  )

/** Whether two cadences play alike (`playedPrint`: below every 2nd, every rotation) */
export const samePlayedCadence = (
  keys: readonly CharacterKey[],
  a: BurstEvery | undefined,
  b: BurstEvery | undefined
) => playedPrint(keys, a) === playedPrint(keys, b)

/** Whether a play at a cadence measures that same cadence (`fixed`: the members it is set for) */
export const measuresItself = (
  keys: readonly CharacterKey[],
  energy: RotationEnergy | undefined,
  at: BurstEvery | undefined,
  fixed?: BurstEvery
) =>
  !!energy &&
  samePlayedCadence(
    keys,
    withFixed(burstEveryMeasured(keys, energy), fixed),
    at
  )

interface Tried<T> {
  at: BurstEvery | undefined
  result: T
}

/**
 * Members played as written: at the cadence they measured they never burst (the fallback of "E?/Q",
 * ready in the rotations between), so as written they burst as rarely as they measured
 */
const asWritten = (
  keys: readonly CharacterKey[],
  tried: Tried<{ energy?: RotationEnergy }>[]
) =>
  keys.filter((k) =>
    tried.some(
      ({ at, result }) =>
        Math.round(at?.[k] ?? 1) >= 2 &&
        burstEveryMeasured(keys, result.energy)?.[k] === 0
    )
  )

/** The search's next step: the play to keep, or the cadence to play next */
function nextStep<T extends { energy?: RotationEnergy }>(
  keys: readonly CharacterKey[],
  tried: Tried<T>[],
  fixed: BurstEvery | undefined
): { keep: T } | { play: BurstEvery | undefined } {
  const written = asWritten(keys, tried).filter((k) => fixed?.[k] === undefined)
  const set = { ...Object.fromEntries(written.map((k) => [k, 1])), ...fixed }
  const nextOf = ({ result }: Tried<T>) =>
    withFixed(burstEveryMeasured(keys, result.energy), set)
  const last = tried[tried.length - 1]!
  const next = nextOf(last)
  if (samePlayedCadence(keys, next, last.at)) return { keep: last.result }
  const seen = tried.findIndex((t) => samePlayedCadence(keys, t.at, next))
  const before = tried[seen]
  if (before && samePlayedCadence(keys, nextOf(before), before.at))
    return { keep: before.result }
  if (seen >= 0) return { keep: mostBursts(keys, tried.slice(seen), written) }
  if (tried.length >= CADENCE_PLAYS)
    return { keep: mostBursts(keys, tried, written) }
  return { play: next }
}

/**
 * A written rotation's Energy at the Burst cadence it measures when played with it (`play`: the
 * rotation played at a cadence), worked out from the rotation alone: played every rotation first,
 * then at the cadence each play measures, until one measures the cadence it was played with (a
 * member's cadence can change another's: a copy without one's Burst is shorter). A cadence measured
 * before is never the start: fed back, one a play does not measure again stuck or flipped for good
 * (an optional "Q?" written as "Q" stayed every 2nd). Plays measuring each other in a cycle: the
 * one with the most Bursts, kept at its cadence (Energy for every Burst it may play). A member that
 * never bursts at the cadence it measured is played as written (`asWritten`). `fixed`: the members
 * whose cadence is set (a Burst scenario's), played so in every play.
 */
export function measuredEnergy<T extends { energy?: RotationEnergy }>(
  keys: readonly CharacterKey[],
  play: (burstEvery: BurstEvery | undefined) => T | undefined,
  fixed?: BurstEvery
): T | undefined {
  const tried: Tried<T>[] = []
  let at = withFixed(undefined, fixed)
  for (;;) {
    const result = play(at)
    if (!result?.energy) return tried[tried.length - 1]?.result ?? result
    tried.push({ at, result })
    const step = nextStep(keys, tried, fixed)
    if ('keep' in step) return step.keep
    at = step.play
  }
}

/** `measuredEnergy` for plays that run elsewhere (a worker) */
export async function measuredEnergyAsync<
  T extends { energy?: RotationEnergy },
>(
  keys: readonly CharacterKey[],
  play: (burstEvery: BurstEvery | undefined) => Promise<T | undefined>,
  fixed?: BurstEvery
): Promise<T | undefined> {
  const tried: Tried<T>[] = []
  let at = withFixed(undefined, fixed)
  for (;;) {
    const result = await play(at)
    if (!result?.energy) return tried[tried.length - 1]?.result ?? result
    tried.push({ at, result })
    const step = nextStep(keys, tried, fixed)
    if ('keep' in step) return step.keep
    at = step.play
  }
}

/**
 * Of plays that measure each other's cadence, the one with the most Bursts, kept at its cadence
 * (`written`: the members kept as they measure, see `asWritten`)
 */
function mostBursts<T extends { energy?: RotationEnergy }>(
  keys: readonly CharacterKey[],
  tried: Tried<T>[],
  written: readonly CharacterKey[]
): T {
  const bursts = (at: BurstEvery | undefined) =>
    keys.reduce((n, k) => {
      const every = Math.round(at?.[k] ?? 1)
      return n + 1 / (every >= 2 ? every : 1)
    }, 0)
  const { at, result } = tried.reduce((best, t) =>
    bursts(t.at) > bursts(best.at) ? t : best
  )
  const energy = result.energy!
  const measured = burstEveryMeasured(keys, energy)
  const members = { ...energy.members }
  const cadence = energy.cadence ? { ...energy.cadence } : undefined
  for (const key of keys)
    if (
      members[key] &&
      !written.includes(key) &&
      playedPrint([key], measured) !== playedPrint([key], at)
    ) {
      members[key] = { ...members[key], burstEvery: at?.[key] ?? 1 }
      if (cadence) cadence[key] = at?.[key] ?? 1
    }
  return {
    ...result,
    energy: { ...energy, members, ...(cadence && { cadence }) },
  }
}
