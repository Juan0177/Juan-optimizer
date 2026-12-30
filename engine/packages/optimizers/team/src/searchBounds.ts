import type { SearchPieces } from './searchPieces'
import type { Layout, SetPlan } from './setPlans'
import { allSlots, BESIDE, layoutsOf, SLOTS, TWO_SLOTS } from './setPlans'

const NONE = Number.NEGATIVE_INFINITY
/** A requirement's price: the log damage worth giving up for all of its minimum */
const MAX_PRICE = 5
const PRICE_STEPS = 12
/** Shares of two slopes tried to find the best one */
const SHARE_STEPS = 5
const PAIRS = TWO_SLOTS.length

/** What the pieces are worth at some stats: a bound on every build with a plan's sets, piece by piece */
export interface Slope {
  /** The log damage without a piece, what each point of a stat adds, and what each piece does */
  base: number
  byStat: Float64Array
  gains: Float64Array
  /** What each requirement has to spare, as a share of its minimum, and what each piece adds */
  spare: Float64Array
  needGains: Float64Array[]
  /** Whether no stat changes the damage there */
  isFlat: boolean
}

/** A slope and the prices of the requirements: the most a build of a plan can be worth by them */
export interface Bound {
  slope: Slope
  prices: number[]
  bound: number
}

/**
 * What a slope leaves the builds of a set plan: each piece's weight is its gain, the requirements at
 * a price, so the most a build is worth is the heaviest piece in each slot
 */
export function createSearchBounds(
  { from, sets }: SearchPieces,
  setCount: number
) {
  const count = from[SLOTS]
  const weights = new Float64Array(count)
  /** Each slot's heaviest piece */
  const top = new Int32Array(SLOTS)
  /** Per set and slot: its heaviest piece (-1: none), and how much less than the slot's it weighs */
  const setTop = new Int32Array(setCount * SLOTS).fill(-1)
  const setLess = new Float64Array(setCount * SLOTS).fill(NONE)
  /** The bound by the weights there are now, whatever the sets */
  let most = 0

  /**
   * The pieces of one set in one slot are side by side: where each run of them ends, its place in
   * `setTop` (-1: no set's), and where the runs of each slot start
   */
  const ends: number[] = []
  const places: number[] = []
  const runsFrom = [0]
  for (let s = 0; s < SLOTS; s++) {
    for (let i = from[s]; i < from[s + 1]; i++) {
      if (i > from[s] && sets[i] === sets[i - 1]) ends[ends.length - 1]++
      else {
        ends.push(i + 1)
        places.push(sets[i] < 0 ? -1 : sets[i] * SLOTS + s)
      }
    }
    runsFrom.push(ends.length)
  }
  const findTops = (base: number) => {
    most = base
    let i = 0
    for (let s = 0; s < SLOTS; s++) {
      let heaviest = NONE
      let pick = i
      for (let r = runsFrom[s]; r < runsFrom[s + 1]; r++) {
        const end = ends[r]
        let weight = weights[i]
        let own = i
        for (i++; i < end; i++)
          if (weights[i] > weight) {
            weight = weights[i]
            own = i
          }
        if (weight > heaviest) {
          heaviest = weight
          pick = own
        }
        const at = places[r]
        if (at < 0) continue
        setTop[at] = own
        setLess[at] = weight
      }
      top[s] = pick
      most += heaviest
      for (let r = runsFrom[s]; r < runsFrom[s + 1]; r++)
        if (places[r] >= 0) setLess[places[r]] -= heaviest
    }
  }
  /**
   * Weighs the pieces into `own`: by what each adds to the log damage (or not) and to each
   * requirement at its price. Returns what a build has of these without a piece.
   */
  const weighInto = (
    own: Float64Array,
    { base, gains, spare, needGains }: Slope,
    prices: readonly number[],
    withDamage = true
  ) => {
    if (withDamage) own.set(gains)
    else own.fill(0)
    let sum = withDamage ? base : 0
    for (let c = 0; c < prices.length; c++) {
      const price = prices[c]
      if (!price) continue
      sum += price * spare[c]
      const row = needGains[c]
      for (let i = 0; i < count; i++) own[i] += price * row[i]
    }
    return sum
  }
  /** Weighs the pieces: what is asked of a plan or a layout from then on goes by these weights */
  const weigh = (slope: Slope, prices: readonly number[], withDamage = true) =>
    findTops(weighInto(weights, slope, prices, withDamage))

  /** What `layout` weighs less than the heaviest piece in each slot */
  const lessIn = ({ a, b }: SetPlan, layout: Layout) => {
    let less = 0
    for (let i = 0; i < layout.a.length; i++)
      less += setLess[a * SLOTS + layout.a[i]]
    for (let i = 0; i < layout.b.length; i++)
      less += setLess[b * SLOTS + layout.b[i]]
    return less
  }
  const setIn = ({ a, b }: SetPlan, { kinds }: Layout, s: number) =>
    kinds[s] === 1 ? a : kinds[s] === 2 ? b : -1
  /** A slot's heaviest piece in a layout */
  const topIn = (plan: SetPlan, layout: Layout, s: number) => {
    const set = setIn(plan, layout, s)
    return set < 0 ? top[s] : setTop[set * SLOTS + s]
  }
  /** The most a build with a plan's sets in a layout's slots can be worth */
  const boundIn = (plan: SetPlan, layout: Layout) => most + lessIn(plan, layout)
  /** The layout with a plan's heaviest build (`undefined`: the plan has no build) */
  const bestLayout = (plan: SetPlan) => {
    let best: Layout | undefined
    let least = NONE
    for (const layout of layoutsOf(plan)) {
      const less = lessIn(plan, layout)
      if (less > least) {
        least = less
        best = layout
      }
    }
    return best
  }
  /** A plan's build with the most weight (`undefined`: it has none) */
  const heaviest = (plan: SetPlan): number[] | undefined => {
    const layout = bestLayout(plan)
    return layout && allSlots.map((s) => topIn(plan, layout, s))
  }

  /** Per set and pair of slots: what its best 2 pieces there weigh less, and the best 2 beside them */
  const twoLess = new Float64Array(setCount * PAIRS)
  const besideLess = new Float64Array(setCount * PAIRS)
  const weighPairs = () => {
    for (let set = 0; set < setCount; set++) {
      const at = set * PAIRS
      for (let p = 0; p < PAIRS; p++) {
        const [x, y] = TWO_SLOTS[p]
        twoLess[at + p] = setLess[set * SLOTS + x] + setLess[set * SLOTS + y]
      }
      for (let p = 0; p < PAIRS; p++) {
        let least = NONE
        for (const q of BESIDE[p]) least = Math.max(least, twoLess[at + q])
        besideLess[at + p] = least
      }
    }
  }
  /** What a plan's heaviest build weighs less (of two sets: by `weighPairs`) */
  const lessOf = ({ a, n, b }: SetPlan) => {
    if (a < 0) return 0
    const at = a * SLOTS
    if (n === 4) {
      // (all but the slot where its piece weighs the least)
      let least = setLess[at]
      let others = 0
      for (let s = 1; s < SLOTS; s++) {
        const less = setLess[at + s]
        others += Math.max(less, least)
        least = Math.min(less, least)
      }
      return others
    }
    if (b < 0) {
      let first = NONE
      let second = NONE
      for (let s = 0; s < SLOTS; s++) {
        const less = setLess[at + s]
        if (less > first) {
          second = first
          first = less
        } else if (less > second) second = less
      }
      return first + second
    }
    let least = NONE
    for (let p = 0; p < PAIRS; p++)
      least = Math.max(
        least,
        twoLess[a * PAIRS + p] + besideLess[b * PAIRS + p]
      )
    return least
  }
  /** The most a build of each plan can be worth: for many plans, faster than layout by layout */
  const boundsOf = (plans: readonly SetPlan[]) => {
    if (plans.some(({ b }) => b >= 0)) weighPairs()
    return (plan: SetPlan) => most + lessOf(plan)
  }

  /**
   * The prices that bound `plan` tightest, one requirement at a time: each build's bound is a line
   * over the price, the highest one counts, so the lowest point is where a line that falls (its
   * build misses the requirement) crosses one that rises. The pieces are left weighed by them.
   */
  const tightest = (plan: SetPlan, slope: Slope): Bound => {
    const { spare, needGains } = slope
    const needs = spare.length
    const prices = Array.from(spare, () => 0)
    let bound = NONE
    const weighAll = () => {
      weigh(slope, prices)
      const layout = bestLayout(plan)
      bound = layout ? boundIn(plan, layout) : NONE
      return layout
    }
    const lineAt = (c: number, price: number) => {
      prices[c] = price
      const layout = weighAll()
      let rise = spare[c]
      if (layout)
        for (const s of allSlots) rise += needGains[c][topIn(plan, layout, s)]
      return { rise, start: bound - price * rise }
    }
    if (!needs) weighAll()
    for (let round = 0; round < Math.min(needs, 2); round++)
      for (let c = 0; c < needs; c++) {
        let falls = lineAt(c, 0)
        if (!(falls.rise < 0) || bound === NONE) continue
        let rises = lineAt(c, MAX_PRICE)
        if (!(rises.rise > 0)) continue
        for (let i = 0; i < PRICE_STEPS; i++) {
          const price = (falls.start - rises.start) / (rises.rise - falls.rise)
          const line = lineAt(c, price)
          if (bound <= falls.start + price * falls.rise + 1e-9) break
          if (line.rise < 0) falls = line
          else rises = line
        }
      }
    return { slope, prices, bound }
  }

  /** The weights by the first of two slopes, and what the second one's have more */
  const first = new Float64Array(count)
  const more = new Float64Array(count)
  /**
   * Puts as much of the slope `y` into `x` as bounds `plan` tightest: past a stat's cap or before it,
   * each slope alone takes the other side's builds for better than they are. The share of `y` is
   * found as a price is. Returns the heaviest build then, those with less and with more of `y`, and
   * the share of `less` where the best build is likely between those two (`undefined`: one of the
   * slopes alone bounds the plan tightest).
   */
  const mix = (plan: SetPlan, x: Bound, y: Bound) => {
    const base = weighInto(first, x.slope, x.prices)
    const rises = weighInto(more, y.slope, y.prices) - base
    for (let i = 0; i < count; i++) more[i] -= first[i]
    const lineAt = (share: number) => {
      for (let i = 0; i < count; i++) weights[i] = first[i] + share * more[i]
      findTops(base + share * rises)
      const layout = bestLayout(plan)!
      const build = allSlots.map((s) => topIn(plan, layout, s))
      const rise = build.reduce((sum, i) => sum + more[i], rises)
      const bound = boundIn(plan, layout)
      return { share, build, rise, bound, start: bound - share * rise }
    }
    let low = lineAt(0)
    if (!(low.rise < 0)) return undefined
    let high = lineAt(1)
    if (!(high.rise > 0)) {
      Object.assign(x, y)
      return undefined
    }
    let best = high.bound < low.bound ? high : low
    for (let i = 0; i < SHARE_STEPS; i++) {
      const share = (low.start - high.start) / (high.rise - low.rise)
      if (!(share > low.share && share < high.share)) break
      const line = lineAt(share)
      if (line.bound < best.bound) best = line
      if (line.bound <= low.start + share * low.rise + 1e-6) break
      if (line.rise < 0) low = line
      else high = line
    }
    const { share, bound, build } = best
    const into = (own: Float64Array, other: Float64Array) => {
      for (let i = 0; i < own.length; i++) own[i] += share * (other[i] - own[i])
    }
    x.slope.base += share * (y.slope.base - x.slope.base)
    into(x.slope.byStat, y.slope.byStat)
    into(x.slope.gains, y.slope.gains)
    into(x.slope.spare, y.slope.spare)
    for (const [c, row] of x.slope.needGains.entries()) {
      into(row, y.slope.needGains[c])
      x.prices[c] += share * (y.prices[c] - x.prices[c])
    }
    x.slope.isFlat &&= y.slope.isFlat
    x.bound = bound
    return {
      build,
      less: low.build,
      more: high.build,
      lessShare: high.rise / (high.rise - low.rise),
    }
  }

  return {
    boundIn,
    boundsOf,
    heaviest,
    mix,
    setIn,
    tightest,
    topIn,
    weigh,
    weights,
  }
}

export type SearchBounds = ReturnType<typeof createSearchBounds>
