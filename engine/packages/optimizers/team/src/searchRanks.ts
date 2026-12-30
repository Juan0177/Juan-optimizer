import type { SearchBounds, Slope } from './searchBounds'
import type { SearchStats } from './searchStats'
import { NEED_MARGIN } from './searchWalk'
import type { SetPlan } from './setPlans'

const NONE = Number.NEGATIVE_INFINITY
/** The prices of the requirements tried */
const PRICES = [0, 0.1, 0.2, 0.35, 0.55, 0.8, 1.2, 1.8, 2.7, 4]
/** Two requirements are asked for together in these shares: what no build gets enough of is out */
const BOTH_SHARES = [0.25, 0.5, 0.75]
/** A bonus worth this much more at the usual stats than at a good build's counts as there */
const HIDDEN_BONUS = 0.03
/** A plan worth this much more than its slopes say, with the most of a stat, is looked at from there */
const BENT = 0.001

/** A set plan and what its builds seem to reach at the most */
export interface RankedPlan {
  plan: SetPlan
  /** Its place among the plans */
  p: number
  bound: number
}

/** `hidden`: whether bonuses are looked for that the slope at a good build does not show */
export function createSearchRanks(
  {
    average,
    columnOf,
    fullestIn,
    log,
    mins,
    needs,
    read: { live },
    scales,
    slopeAt,
    stand,
    sum,
  }: SearchStats,
  bounds: SearchBounds,
  plans: readonly SetPlan[],
  hidden: boolean
) {
  /** What no build may lack: each requirement, and shares of each two of them */
  const asked = mins.flatMap((_, c) => [
    mins.map((_, i) => (i === c ? 1 : 0)),
    ...mins
      .slice(c + 1)
      .flatMap((_, d) =>
        BOTH_SHARES.map((share) =>
          mins.map((_, i) =>
            i === c ? share : i === c + 1 + d ? 1 - share : 0
          )
        )
      ),
  ])
  /** The plans' log damage at the pieces' average */
  let usual: number[] | undefined
  /** The builds with the most of a stat (HP, ATK, DEF: by the percentage), and the plans' log damage */
  const extremes: { build: number[]; total: Float64Array; logs?: number[] }[] =
    []
  if (hidden) {
    const flat = ['hp', 'atk', 'def']
      .filter((stat) => columnOf(`${stat}_`) >= 0)
      .map(columnOf)
    for (const [j, build] of fullestIn.entries())
      if (!flat.includes(live[j])) extremes.push({ build, total: sum(build) })
  }
  const lineOf = ({ base, gains }: Slope, build: readonly number[]) =>
    build.reduce((sum, i) => sum + gains[i], base)
  const needOf = (prices: readonly number[], needed: readonly number[]) => {
    let sum = 0
    for (let c = 0; c < needs; c++) sum += prices[c] * needed[c]
    return sum
  }

  /**
   * The plans with a build that may meet the requirements, the one with the highest bound first: from
   * `home`'s slope at `total`, each with its own set bonuses, at the price of the requirements that
   * bounds it tightest. Or, when none has any, a build that comes `close` (`undefined`: no damage).
   */
  const rank = (
    total: Float64Array,
    home: SetPlan
  ): { ranked: RankedPlan[]; close?: number[] } | undefined => {
    const slope = slopeAt(total, home)
    if (!slope) return undefined
    const here = stand(total, home).slice()
    const logHere = log(here[0])
    const lines = extremes.map((extreme) => {
      extreme.logs ??= plans.map((plan) => log(stand(extreme.total, plan)[0]))
      return lineOf(slope, extreme.build)
    })
    usual ??= plans.map((plan) => log(stand(average, plan)[0]))
    const usualHome = log(stand(average, home)[0])
    let left = plans.map((plan, p) => {
      const there = stand(total, plan)
      let bonus = log(there[0]) - logHere
      // (one the build at `total` has no use for, with a stat at its cap, may free pieces)
      const usually = usual![p] - usualHome
      if (usually - bonus > HIDDEN_BONUS) bonus = usually
      const grows = Math.exp(bonus) - 1
      const needed = mins.map(
        (_, c) => (there[c + 1] - here[c + 1]) / scales[c]
      )
      // (what the most of a stat brings beyond the slope: a bonus by it, or a threshold)
      const beyond = extremes.reduce(
        (most, { logs }, e) => Math.max(most, logs![p] - lines[e] - bonus),
        0
      )
      return { plan, p, bonus: bonus + beyond, grows, needed, bound: -NONE }
    })
    for (const prices of asked) {
      bounds.weigh(slope, prices, false)
      const boundOf = bounds.boundsOf(plans)
      const spareIn = ({ plan, needed }: (typeof left)[number]) =>
        boundOf(plan) + needOf(prices, needed)
      const meet = left.filter((r) => spareIn(r) >= -NEED_MARGIN)
      if (!meet.length) {
        const [closest] = left.sort((x, y) => spareIn(y) - spareIn(x))
        return { ranked: [], close: closest && bounds.heaviest(closest.plan) }
      }
      left = meet
    }
    if (plans.length === 1) return { ranked: left }
    const { prices: own } = bounds.tightest(home, slope)
    const tried = [
      own,
      ...mins.flatMap((_, c) =>
        PRICES.map((price) => own.map((p, i) => (i === c ? price : p)))
      ),
    ]
    for (const prices of tried) {
      bounds.weigh(slope, prices)
      const boundOf = bounds.boundsOf(plans)
      for (const r of left) {
        const bound = boundOf(r.plan) + needOf(prices, r.needed)
        if (bound + r.bonus >= r.bound) continue
        // (a bonus to the teammates' damage stays whatever the pieces: added, not multiplied)
        const added = r.grows + Math.exp(bound - logHere)
        r.bound = Math.min(
          r.bound,
          Math.max(
            bound + r.bonus,
            added > 0 ? logHere + Math.log(added) : NONE
          )
        )
      }
    }
    return {
      ranked: left
        .filter(({ bound }) => bound > NONE)
        .sort((x, y) => y.bound - x.bound),
    }
  }

  /** The most of a stat, where that is worth more to the plan at `p` than its slope says */
  const bentAt = (slope: Slope, p: number): Float64Array | undefined => {
    let most = BENT
    let at: Float64Array | undefined
    for (const { build, total, logs } of extremes) {
      const more = logs![p] - lineOf(slope, build)
      if (more > most) {
        most = more
        at = total
      }
    }
    return at
  }

  return { rank, bentAt }
}
