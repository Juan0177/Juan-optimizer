import type { Layout, SetPlan } from './setPlans'
import { allSlots, layoutsOf, SLOTS } from './setPlans'
import type { Wearer } from './wearers'

const LOW = Number.NEGATIVE_INFINITY
/** How many builds are tried at most for one that a member's set rules allow */
const RULE_STEPS = 4000

/**
 * The best pieces of a member for a choice of sets, by what each row counts for (`weights`): in each
 * slot the best of each set and the best of all, or where its set rules do not allow those together,
 * the best that they do.
 */
export function createPieceRanks(wearers: readonly Wearer[]) {
  const widest = Math.max(1, ...wearers.map(({ setKeys }) => setKeys.length))
  /** Slot by slot, the best row of each set (-1: none) */
  const bestOf = new Int32Array(SLOTS * widest)
  const bestWeight = new Float64Array(SLOTS * widest)
  /** Where in those the best of each slot is (-1: it has no piece left) */
  const bestAt = new Int32Array(SLOTS)
  /** By slot, the best row of any set, of the plan's first and of its second */
  const top = new Int32Array(SLOTS * 3)
  const topWeight = new Float64Array(SLOTS * 3)
  /** What a build counts for before its pieces */
  let base = 0

  const findBest = (
    { groups, setKeys, weights }: Wearer,
    without: Uint8Array | undefined
  ) => {
    const n = setKeys.length
    for (let s = 0; s < SLOTS; s++) {
      let at = -1
      let most = LOW
      for (let g = s * n; g < s * n + n; g++) {
        let best = -1
        let weight = LOW
        for (let r = groups[g]; r < groups[g + 1]; r++) {
          if (!(weights[r] > weight) || without?.[r]) continue
          weight = weights[r]
          best = r
        }
        bestOf[g] = best
        bestWeight[g] = weight
        if (weight > most) {
          most = weight
          at = g
        }
      }
      bestAt[s] = at
    }
  }
  const setTop = (to: number, at: number) => {
    top[to] = at < 0 ? -1 : bestOf[at]
    topWeight[to] = at < 0 ? LOW : bestWeight[at]
  }

  // --- with set rules
  let ruled: { wearer: Wearer; plan: SetPlan } | undefined
  type Build = { rows: readonly number[]; worth: number }
  const allowed = new Map<Layout, Build | undefined>()
  /** In each slot the best piece of each set, the best first */
  const ranked: number[][] = allSlots.map(() => [])
  let isRanked = false
  const rankSets = ({ setKeys, weights }: Wearer) => {
    isRanked = true
    const n = setKeys.length
    for (let s = 0; s < SLOTS; s++)
      ranked[s] = Array.from(bestOf.subarray(s * n, s * n + n))
        .filter((r) => r >= 0)
        .sort((x, y) => weights[y] - weights[x])
  }
  const setsWorn = [0, 0, 0, 0, 0]
  /** Whether a member's set rules allow these rows together */
  const keepsRules = ({ keeps, sets }: Wearer, rows: readonly number[]) => {
    if (!keeps) return true
    for (let s = 0; s < SLOTS; s++)
      setsWorn[s] = rows[s] < 0 ? -1 : sets[rows[s]]
    return keeps(setsWorn)
  }
  const counted = new Int8Array(widest)
  const findAllowed = (
    { plan, wearer }: NonNullable<typeof ruled>,
    layout: Layout
  ): Build | undefined => {
    const { caps, sets, weights } = wearer
    const { kinds } = layout
    const rows = kinds.map((kind, s) => top[s * 3 + kind])
    if (rows.includes(-1)) return undefined
    if (keepsRules(wearer, rows)) return { rows, worth: topWorth(layout) }
    if (!isRanked) rankSets(wearer)
    counted.fill(0)
    let worth = base
    const free: number[] = []
    for (const [s, kind] of kinds.entries()) {
      if (!kind) {
        free.push(s)
        continue
      }
      worth += weights[rows[s]]
      counted[sets[rows[s]]]++
    }
    /** The most the free slots from each on can add */
    const ahead = [...free, 0].map(() => 0)
    for (let i = free.length - 1; i >= 0; i--)
      ahead[i] = ahead[i + 1] + weights[ranked[free[i]][0]]
    let best: Build | undefined
    let steps = RULE_STEPS
    const fill = (i: number, had: number) => {
      if (i === free.length) {
        if (!(best && had <= best.worth) && keepsRules(wearer, rows))
          best = { rows: [...rows], worth: had }
        return
      }
      for (const r of ranked[free[i]]) {
        if (steps-- <= 0) return
        if (best && had + weights[r] + ahead[i + 1] <= best.worth) return
        const set = sets[r]
        if (counted[set] >= caps![set] || layout.takes(plan, set, free[i]))
          continue
        counted[set]++
        rows[free[i]] = r
        fill(i + 1, had + weights[r])
        counted[set]--
      }
    }
    fill(0, worth)
    return best
  }
  const allowedIn = (by: NonNullable<typeof ruled>, layout: Layout) => {
    if (!allowed.has(layout)) allowed.set(layout, findAllowed(by, layout))
    return allowed.get(layout)
  }

  /** The best pieces for another plan, by the weights ranked last */
  const replan = (wearer: Wearer, plan: SetPlan) => {
    const n = wearer.setKeys.length
    for (let s = 0; s < SLOTS; s++) {
      setTop(s * 3, bestAt[s])
      setTop(s * 3 + 1, plan.a < 0 ? -1 : s * n + plan.a)
      setTop(s * 3 + 2, plan.b < 0 ? -1 : s * n + plan.b)
    }
    ruled = wearer.keeps && { wearer, plan }
    allowed.clear()
  }
  /** Ranks a member's rows by its `weights`, for a plan; the rows `without` left out */
  const rank = (
    wearer: Wearer,
    plan: SetPlan,
    from: number,
    without: Uint8Array | undefined
  ) => {
    base = from
    isRanked = false
    findBest(wearer, without)
    replan(wearer, plan)
  }

  /** What the best piece of each slot of a layout come to, allowed together or not */
  const topWorth = ({ kinds }: Layout) => {
    let sum = base
    for (let s = 0; s < SLOTS; s++) sum += topWeight[s * 3 + kinds[s]]
    return sum
  }
  const topIn = ({ kinds }: Layout, s: number) => topWeight[s * 3 + kinds[s]]
  const worthOf = (layout: Layout) =>
    ruled ? (allowedIn(ruled, layout)?.worth ?? LOW) : topWorth(layout)
  /** The best rows of a layout (-1: none) */
  const rowsOf = (layout: Layout): readonly number[] =>
    (ruled && allowedIn(ruled, layout)?.rows) ||
    layout.kinds.map((kind, s) => top[s * 3 + kind])
  /** The best layout of the plan ranked for (none: too few pieces, or none allowed) */
  const bestOfPlan = (plan: SetPlan) => {
    let best: Layout | undefined
    let worth = LOW
    for (const layout of layoutsOf(plan)) {
      const sum = worthOf(layout)
      if (sum > worth) {
        worth = sum
        best = layout
      }
    }
    return best && { layout: best, worth }
  }
  /** The best rows of a plan by the weights ranked last, allowed together or not (none: too few) */
  const likeliestOf = (plan: SetPlan) => {
    let best: Layout | undefined
    let worth = LOW
    for (const layout of layoutsOf(plan)) {
      const sum = topWorth(layout)
      if (sum > worth) {
        worth = sum
        best = layout
      }
    }
    return (
      best && { worth, rows: best.kinds.map((kind, s) => top[s * 3 + kind]) }
    )
  }
  return {
    bestOfPlan,
    keepsRules,
    likeliestOf,
    rank,
    replan,
    rowsOf,
    topIn,
    topWorth,
    worthOf,
  }
}
export type PieceRanks = ReturnType<typeof createPieceRanks>
