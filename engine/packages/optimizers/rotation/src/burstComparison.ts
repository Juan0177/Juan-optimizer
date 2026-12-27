import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { BurstPlan } from './burstPlans'
import { singleKeys } from './burstPlans'
import type { RotationScore } from './rotationCandidate'
import { rotationWorth } from './rotationWorth'

/*
 * Which of a rotation's Burst plans to find builds for. Those take seconds each; a play with builds
 * that are there takes milliseconds, and tells about what a plan comes to. So every plan that
 * changes one member gets builds, and of the combinations those that may be the best.
 */

/** What is known of a rotation's Burst plans so far, by their keys */
export interface BurstResults {
  /** The DPS of those with builds of their own (none has the Energy Recharge it needs: null) */
  dps: ReadonlyMap<string, number | null>
  /** What the plans are worth, all played with the builds of `anchor` */
  worth: ReadonlyMap<string, number>
  /** The plan whose builds those are; undefined: none has any yet */
  anchor: string | undefined
}

/**
 * What plans are worth, all played with the builds `base` was: their DPS, less what the Energy
 * Recharge they need costs those builds (`prices`; none: it is not counted). A need past what builds
 * reach costs what the most of it does: a plan's own builds may need less (a weapon that gives
 * Energy)
 */
export function burstWorth(
  base: RotationScore,
  funds: Pick<Parameters<typeof rotationWorth>[1], 'prices' | 'funded'>
): (score: RotationScore) => number {
  const { dps, most } = rotationWorth(base, funds)
  return (score) =>
    dps({
      ...score,
      er: Object.fromEntries(
        (Object.entries(score.er) as [CharacterKey, number][]).map(
          ([k, need]) => [k, Math.min(need, most(k))]
        )
      ),
    })
}

/**
 * About what each plan comes to with builds of its own: what it is worth beside the anchor, and,
 * where the changes it makes have builds one by one, how far off that was for each of them
 */
export function burstEstimates(
  plans: readonly BurstPlan[],
  { dps, worth, anchor }: BurstResults
): Map<string, number> {
  const base = anchor === undefined ? undefined : dps.get(anchor)
  const own = anchor === undefined ? undefined : worth.get(anchor)
  const estimates = new Map<string, number>()
  if (base == null || own === undefined) return estimates
  const plain = (key: string) => {
    const value = worth.get(key)
    return value === undefined ? undefined : base + value - own
  }
  const offBy = (key: string) => {
    const exact = dps.get(key)
    const estimate = plain(key)
    return exact == null || estimate === undefined ? 0 : exact - estimate
  }
  for (const plan of plans) {
    const estimate = plain(plan.key)
    if (estimate === undefined) continue
    const singles = singleKeys(plan)
    estimates.set(
      plan.key,
      singles.length < 2
        ? estimate
        : singles.reduce((sum, key) => sum + offBy(key), estimate)
    )
  }
  return estimates
}

export interface NextPlanOptions {
  /** The members no builds have enough Energy Recharge for with the rotation as it is */
  short?: readonly CharacterKey[]
  /** The plans asked for, the first one first */
  asked?: readonly string[]
  /** No others */
  onlyAsked?: boolean
  /** How many more combinations may get builds unasked… */
  more: number
  /** …while they are expected this close to the best, a share of its DPS */
  near: number
  /** The plans builds are being found for, where that goes on for several at once */
  going?: ReadonlySet<string>
}

/**
 * The plan to find builds for next, undefined when no other may be the best: one asked for; the
 * rotation as it is; then whichever is expected to come to the most, a combination once each of its
 * changes has builds. Until one plan has any (`anchor`), those that change `short` members' Bursts
 * come first. With several at once (`going`), combinations wait for every change of one member and
 * are chosen by those alone, so which one ends first makes no difference.
 */
export function nextBurstPlan(
  plans: readonly BurstPlan[],
  results: BurstResults,
  { short = [], asked = [], onlyAsked, more, near, going }: NextPlanOptions
): BurstPlan | undefined {
  const { dps, anchor } = results
  const isOpen = (key: string) => !dps.has(key) && !going?.has(key)
  const byKey = new Map(plans.map((plan) => [plan.key, plan]))
  for (const key of asked) {
    const plan = byKey.get(key)
    if (plan && isOpen(key)) return plan
  }
  if (onlyAsked) return undefined
  const open = plans.filter((plan) => isOpen(plan.key))
  const isSingle = (plan: BurstPlan) => singleKeys(plan).length < 2
  const current = open.find((plan) => !plan.key)
  if (current) return current
  if (anchor === undefined) {
    const isMet = ({ choices }: BurstPlan) => short.every((k) => choices[k])
    return (
      open.find((plan) => isMet(plan) && isSingle(plan)) ??
      open.find(
        (plan) =>
          more > 0 && isMet(plan) && singleKeys(plan).length === short.length
      ) ??
      open.find(isSingle)
    )
  }
  const estimates = burstEstimates(plans, results)
  const expected = (plan: BurstPlan) =>
    estimates.get(plan.key) ?? Number.NEGATIVE_INFINITY
  const singles = plans.filter(isSingle)
  const best = Math.max(
    0,
    ...(going ? singles : plans).map(({ key }) => dps.get(key) ?? 0)
  )
  const areKnown = (keys: readonly string[]) =>
    keys.every((key) => !byKey.has(key) || dps.has(key))
  const allKnown = areKnown(singles.map(({ key }) => key))
  const mayWin = (plan: BurstPlan) =>
    more > 0 &&
    expected(plan) > best * (1 - near) &&
    (going ? allKnown : areKnown(singleKeys(plan)))
  return open
    .filter((plan) => isSingle(plan) || mayWin(plan))
    .reduce<BurstPlan | undefined>(
      (a, b) => (a && expected(a) >= expected(b) ? a : b),
      undefined
    )
}
