import type {
  BurstChoices,
  BurstEvery,
  BurstPlan,
} from '@genshin-optimizer/engine/optimizers/rotation'
import { singleKeys } from '@genshin-optimizer/engine/optimizers/rotation'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { BurstBoard } from '@genshin-optimizer/gi/rotation-search'
import { isOther, otherPlan } from '@genshin-optimizer/gi/rotation-search'

/**
 * A plan as it was asked for: by how often Bursts are used in it (its plan changes with what is
 * played in their places), by all it changes, or another rotation
 */
export type BurstWay =
  | { every: BurstEvery }
  | { choices: BurstChoices }
  | { other: string }

export const wayOfPlan = (plan: BurstPlan): BurstWay =>
  isOther(plan) ? { other: plan.text } : { every: plan.burstEvery }

/** The plan a way is now; undefined: it can't be played */
export const planOfWay = (
  { wayOf, planOf }: BurstBoard,
  way: BurstWay
): BurstPlan | undefined =>
  'other' in way
    ? otherPlan(way.other)
    : 'every' in way
      ? wayOf(way.every)
      : planOf(way.choices)

/** The plans ways are now, each once */
export function plansOfWays(
  board: BurstBoard,
  ways: readonly BurstWay[]
): BurstPlan[] {
  const plans = new Map<string, BurstPlan>()
  for (const way of ways) {
    const plan = planOfWay(board, way)
    if (plan && !plans.has(plan.key)) plans.set(plan.key, plan)
  }
  return [...plans.values()]
}

/**
 * How often each member's Burst may be used in the ways to compare, as ticked in the table, the
 * last one last. One without a tick uses it as now.
 */
export type BurstTicks = Readonly<
  Partial<Record<CharacterKey, readonly number[]>>
>

/** The ticks with one more, or one less */
export function toggledTick(
  ticks: BurstTicks,
  characterKey: CharacterKey,
  cadence: number
): BurstTicks {
  const { [characterKey]: own = [], ...others } = ticks
  const next = own.includes(cadence)
    ? own.filter((n) => n !== cadence)
    : [...own, cadence]
  return next.length ? { ...others, [characterKey]: next } : others
}

/** The way that is looked at while ticking: each member's last tick. Undefined: there is none */
export function lastTicked(ticks: BurstTicks): BurstEvery | undefined {
  const ticked = Object.entries(ticks) as [CharacterKey, readonly number[]][]
  return ticked.length
    ? Object.fromEntries(ticked.map(([k, own]) => [k, own[own.length - 1]]))
    : undefined
}

/**
 * The ways the ticks make, one per combination of the members' ticks, those that change the fewest
 * Bursts first; none without ticks
 */
export function tickedWays(
  { rows, wayOf }: BurstBoard,
  ticks: BurstTicks,
  keyOf: (plan: BurstPlan) => string
): BurstPlan[] {
  if (!lastTicked(ticks)) return []
  let combinations: BurstEvery[] = [{}]
  for (const { member } of rows) {
    const k = member.characterKey
    const own = ticks[k]
    if (own?.length)
      combinations = combinations.flatMap((every) =>
        own.map((cadence) => ({ ...every, [k]: cadence }))
      )
  }
  const ways = new Map<string, BurstPlan>()
  for (const every of combinations) {
    const plan = wayOf(every)
    if (!plan) continue
    const played = keyOf(plan)
    if (!ways.has(played)) ways.set(played, plan)
  }
  return [...ways.values()].sort(
    (a, b) => singleKeys(a).length - singleKeys(b).length
  )
}
