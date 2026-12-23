import type { Ceiling } from './ceilings'
import type { ProofRows } from './proofRows'
import type { Layout, SetPlan } from './setPlans'
import { allSlots, BESIDE, layoutsOf, SLOTS, TWO_SLOTS } from './setPlans'

/** Set plans searched together, with the rows their better builds can have */
export interface Region {
  plans: SetPlan[]
  /** Slot by slot, then what the two set bonuses can be */
  rows: number[][]
  /** Where the next ceiling is taken: builds, and how much of each */
  mix: { build: readonly number[]; share: number }[]
}
/** What a build adds up to at most, over its rows */
export type Sum = Pick<Ceiling, 'base' | 'gains'>
/** Sums, and how much each counts */
export type Priced = readonly (readonly [Sum, number])[]

export const NONE = Number.NEGATIVE_INFINITY

/** The set a layout asks for in a slot (-1: any) */
export const setIn = ({ a, b }: SetPlan, layout: Layout, s: number) =>
  layout.a.includes(s) ? a : layout.b.includes(s) ? b : -1

export const sumOf = ({ base, gains }: Sum, build: readonly number[]) =>
  build.reduce((sum, i) => sum + (i < 0 ? NONE : gains[i]), base)

/** What rows weigh, by the last `weigh`: how heavy builds get, set plan by set plan */
export function createWeights({
  ceilingRows: { stats },
  sets,
  setColumns,
  bonusRows,
}: ProofRows) {
  const weights = new Float64Array(stats.length)
  let base = 0
  /** The heaviest row per slot, all of them together, and the heaviest per slot of a set */
  const top = new Float64Array(SLOTS)
  let free = 0
  const setTop = new Float64Array(setColumns.length * SLOTS)
  /**
   * How much less two of a set's pieces weigh than any, by the pair of slots they are in, and with
   * the best other pair for that. Worked out when asked for, once per `weigh`.
   */
  const twoLess = new Float64Array(setColumns.length * TWO_SLOTS.length)
  const besideLess = new Float64Array(twoLess.length)
  const knownAt = new Int32Array(setColumns.length)
  let time = 0
  const pairsOf = (set: number) => {
    const from = set * TWO_SLOTS.length
    if (knownAt[set] === time) return from
    knownAt[set] = time
    for (const [p, [x, y]] of TWO_SLOTS.entries())
      twoLess[from + p] =
        setTop[set * SLOTS + x] - top[x] + setTop[set * SLOTS + y] - top[y]
    for (const [p, others] of BESIDE.entries()) {
      let least = NONE
      for (const q of others)
        if (twoLess[from + q] > least) least = twoLess[from + q]
      besideLess[from + p] = least
    }
    return from
  }

  const weigh = (rows: Region['rows'], sums: Priced) => {
    base = 0
    weights.fill(0)
    for (const [sum, price] of sums) {
      if (!price) continue
      base += sum.base * price
      for (let i = 0; i < weights.length; i++)
        weights[i] += sum.gains[i] * price
    }
    top.fill(NONE)
    setTop.fill(NONE)
    for (const s of allSlots)
      for (const i of rows[s]) {
        const weight = weights[i]
        if (weight > top[s]) top[s] = weight
        const at = sets[i] * SLOTS + s
        if (weight > setTop[at]) setTop[at] = weight
      }
    free = top.reduce((sum, weight) => sum + weight, 0)
    time++
  }
  const layoutTop = (plan: SetPlan, layout: Layout) => {
    let sum = 0
    for (let s = 0; s < SLOTS; s++) {
      const set = setIn(plan, layout, s)
      sum += set < 0 ? top[s] : setTop[set * SLOTS + s]
    }
    return sum
  }
  /** What a plan's builds weigh without their pieces (both ways around hold: the lower one) */
  const bonusTop = (plan: SetPlan) =>
    base + Math.min(...bonusRows(plan).map(([a, b]) => weights[a] + weights[b]))
  /** What a plan's builds weigh at most */
  const planTop = (plan: SetPlan) => {
    const { a, n, b } = plan
    // (a slot without rows)
    if (free === NONE) return NONE
    if (a < 0) return free + bonusTop(plan)
    let less = NONE
    if (n === 4) {
      for (let s = 0; s < SLOTS; s++) {
        let own = 0
        for (let t = 0; t < SLOTS; t++)
          if (t !== s) own += setTop[a * SLOTS + t] - top[t]
        if (own > less) less = own
      }
    } else {
      const from = pairsOf(a)
      const other = b < 0 ? -1 : pairsOf(b)
      for (let p = 0; p < TWO_SLOTS.length; p++) {
        const own = twoLess[from + p] + (b < 0 ? 0 : besideLess[other + p])
        if (own > less) less = own
      }
    }
    return free + less + bonusTop(plan)
  }
  /** The heaviest build of the heaviest plan, and what it weighs */
  const heaviest = ({ plans, rows }: Region) => {
    let plan = plans[0]
    let value = NONE
    for (const p of plans) {
      const own = planTop(p)
      if (own > value) {
        value = own
        plan = p
      }
    }
    const layout = layoutsOf(plan).reduce((x, y) =>
      layoutTop(plan, y) > layoutTop(plan, x) ? y : x
    )
    const build = allSlots.map((s) => {
      const set = setIn(plan, layout, s)
      return rows[s].reduce(
        (x, i) =>
          (set < 0 || sets[i] === set) && (x < 0 || weights[i] > weights[x])
            ? i
            : x,
        -1
      )
    })
    const bonus = bonusRows(plan).reduce((x, y) =>
      weights[y[0]] + weights[y[1]] < weights[x[0]] + weights[x[1]] ? y : x
    )
    return { value, build: [...build, ...bonus] }
  }
  /** The pieces some build of `beat` or more can have */
  const rowsLeft = ({ plans, rows }: Region, beat: number) => {
    const least = new Float64Array(SLOTS).fill(Number.POSITIVE_INFINITY)
    const setLeast = new Float64Array(setTop.length).fill(
      Number.POSITIVE_INFINITY
    )
    for (const plan of plans) {
      const bonus = bonusTop(plan)
      for (const layout of layoutsOf(plan)) {
        const spare = bonus + layoutTop(plan, layout) - beat
        if (!(spare >= 0)) continue
        for (const s of allSlots) {
          const set = setIn(plan, layout, s)
          if (set < 0) least[s] = Math.min(least[s], top[s] - spare)
          else {
            const at = set * SLOTS + s
            setLeast[at] = Math.min(setLeast[at], setTop[at] - spare)
          }
        }
      }
    }
    return allSlots.map((s) =>
      rows[s].filter(
        (i) =>
          weights[i] >= least[s] || weights[i] >= setLeast[sets[i] * SLOTS + s]
      )
    )
  }
  return { weights, weigh, bonusTop, planTop, heaviest, rowsLeft }
}
