import type { PieceRanks } from './pieceRanks'
import type { SetPlan } from './setPlans'
import type { Wearer } from './wearers'
import { statsOfRows } from './wearers'
import type { Arms } from './wholeTeam'

const LOW = Number.NEGATIVE_INFINITY
/** What a requirement costs at most per share missed, in log damage, and the steps to find it */
const MAX_PRICE = 5
const PRICE_STEPS = 10

/**
 * A weapon and sets for a member beside its teammates, and what each of its pieces adds there to
 * the log of the damage: by the slopes of the team's formula, a bound as far as it bends down
 */
export interface Look {
  kind: number
  arms: Arms
  plan: SetPlan
  /** The team's stats without the member's pieces, its sets counted */
  fixed: Float64Array
  /** The damage none of its pieces adds to */
  floor: number
  /** What the damage counts times, and what the teammates gain by its own (their requirements) */
  scale: number
  relief: number
  /** The member's requirements, and how far each is from met without pieces */
  needs: Arms['needs']
  spare: Float64Array
  /** The log damage above the floor without pieces, and what each row adds to it and to `spare` */
  base: number
  gains: Float64Array
  needGains: readonly Float64Array[]
  /** The requirements' prices that bound it tightest */
  prices: readonly number[]
  /** The own stats the slopes were taken at */
  at: Float64Array
  /** The most damage a build in these sets can do, by the slopes */
  bound: number
  found?: Found
}
/** A build of a look, its damage as the look counts it and what it misses of the requirements */
export interface Found {
  rows: readonly number[]
  damage: number
  miss: number
}

/** Whether a build is better: one that misses less first */
export const beats = (a: Found, b: Found | undefined) =>
  !b ||
  a.miss < b.miss - 1e-12 ||
  (a.miss <= b.miss + 1e-12 && a.damage > b.damage)

/** The log damage a build adds above a look's floor, if it meets the requirements */
export const logOf = (f: Found | undefined, { floor }: Look) =>
  f && !f.miss && f.damage > floor ? Math.log(f.damage - floor) : LOW

/** How far a value is above a requirement, in shares of it */
export const spareOf = (
  { at, min, scale }: Arms['needs'][number],
  values: ArrayLike<number>
) => (values[at] - min) / scale

/** Looks at a member with a weapon and sets: what its pieces are worth, at some point */
export function createLooks(ranks: PieceRanks, columns: () => number) {
  const { bestOfPlan, keepsRules, rank, rowsOf } = ranks
  /** The team's stats, for a formula */
  let point = new Float64Array(0)

  /** The formulas with these own stats beside a look's teammates */
  const valuesWith = (
    { live, width }: Wearer,
    { arms, fixed }: Pick<Look, 'arms' | 'fixed'>,
    own: Float64Array | undefined
  ) => {
    point.set(fixed)
    if (own) for (let j = 0; j < width; j++) point[live[j]] += own[j]
    return arms.valuesAt(point)
  }

  const createLook = (
    wearer: Wearer,
    others: Float64Array,
    { arms, kind, plan }: Pick<Look, 'kind' | 'arms' | 'plan'>,
    scale: number
  ): Look => {
    const { average, m, rows, setColumns } = wearer
    if (point.length < columns()) point = new Float64Array(columns())
    const fixed = new Float64Array(point.length)
    fixed.set(others)
    for (let k = 0; k < arms.fixed.length; k++) fixed[k] += arms.fixed[k]
    for (const column of setColumns) fixed[column] = 0
    if (plan.a >= 0) fixed[setColumns[plan.a]] = plan.n
    if (plan.b >= 0) fixed[setColumns[plan.b]] = 2
    const needs = arms.needs.filter(({ by }) => by === m)
    return {
      kind,
      arms,
      plan,
      fixed,
      // (just below what no piece adds to, so that its log is one)
      floor: valuesWith(wearer, { arms, fixed }, undefined)[0] * 0.999,
      scale,
      relief: 0,
      needs,
      spare: new Float64Array(needs.length),
      base: 0,
      gains: new Float64Array(rows.length),
      needGains: needs.map(() => new Float64Array(rows.length)),
      prices: [],
      at: average,
      bound: Number.POSITIVE_INFINITY,
    }
  }

  /** What each row adds, by the slopes at some own stats: whether there are any */
  const takeSlopes = (wearer: Wearer, look: Look, own: Float64Array) => {
    const { live, m, rows, stats, width } = wearer
    const { arms, fixed, floor, gains, needGains, needs, spare } = look
    point.set(fixed)
    for (let j = 0; j < width; j++) point[live[j]] += own[j]
    const out = arms.slopesAt(point, m)
    const count = out.length / (1 + width)
    const above = out[0] - floor
    const log = Math.log(above)
    if (!Number.isFinite(log)) return false
    look.base = log
    gains.fill(0)
    for (let j = 0; j < width; j++) {
      const slope = out[count + j] / above
      if (!slope || !Number.isFinite(slope)) continue
      look.base -= slope * own[j]
      for (let r = 0, q = j; r < rows.length; r++, q += width)
        gains[r] += slope * stats[q]
    }
    for (const [c, need] of needs.entries()) {
      const row = needGains[c].fill(0)
      spare[c] = spareOf(need, out)
      for (let j = 0; j < width; j++) {
        const slope = out[count + need.at * width + j] / need.scale
        if (!slope) continue
        spare[c] -= slope * own[j]
        for (let r = 0, q = j; r < rows.length; r++, q += width)
          row[r] += slope * stats[q]
      }
    }
    return true
  }

  /** Ranks the rows by what they add, with what they add to the requirements at `prices` */
  const weigh = (
    wearer: Wearer,
    { base, gains, needGains, plan, spare }: Look,
    prices: readonly number[],
    without: Uint8Array | undefined
  ) => {
    const { weights } = wearer
    weights.set(gains)
    let from = base
    for (const [c, price] of prices.entries()) {
      if (!price) continue
      from += price * spare[c]
      const row = needGains[c]
      for (let r = 0; r < weights.length; r++) weights[r] += price * row[r]
    }
    rank(wearer, plan, from, without)
  }

  /**
   * The lowest point of what the best build is worth along a line (it is convex, a build's worth a
   * straight line in it): where the builds that fall cross those that rise
   */
  const lowestOn = (
    lineAt: (
      x: number
    ) => { value: number; rise: number; start: number } | undefined,
    last: number,
    near: number
  ) => {
    let falls = lineAt(0)
    if (!falls || !(falls.rise < 0)) return 0
    let rises = lineAt(last)
    if (!rises || !(rises.rise > 0)) return rises ? last : 0
    let x = 0
    for (let i = 0; i < PRICE_STEPS; i++) {
      x = (falls.start - rises.start) / (rises.rise - falls.rise)
      const line = lineAt(x)
      if (!line || line.value <= falls.start + x * falls.rise + near) break
      if (line.rise < 0) falls = line
      else rises = line
    }
    return x
  }

  /** The prices of its requirements that bound a look tightest */
  const pricesOf = (
    wearer: Wearer,
    look: Look,
    without: Uint8Array | undefined
  ) => {
    const { needGains, plan, spare } = look
    const prices = look.needs.map(() => 0)
    for (let round = 0; round < Math.min(prices.length, 2); round++)
      for (let c = 0; c < prices.length; c++) {
        const lineAt = (price: number) => {
          prices[c] = price
          weigh(wearer, look, prices, without)
          const best = bestOfPlan(plan)
          if (!best) return undefined
          let rise = spare[c]
          for (const r of rowsOf(best.layout)) rise += needGains[c][r]
          return { value: best.worth, rise, start: best.worth - price * rise }
        }
        // (missed at every price: at the highest)
        lowestOn(lineAt, MAX_PRICE, 1e-9)
      }
    return prices
  }

  const missIn = ({ needs }: Look, values: ArrayLike<number>) => {
    let miss = 0
    for (const need of needs) {
      if (!(values[need.at] >= need.min)) miss -= spareOf(need, values)
    }
    return miss
  }
  const total = new Float64Array(64)
  /** The better of a build and `than` */
  const tryRows = (
    wearer: Wearer,
    look: Look,
    rows: readonly number[],
    than: Found | undefined
  ): Found | undefined => {
    const values = valuesWith(
      wearer,
      look,
      statsOfRows(wearer, rows, total.subarray(0, wearer.width))
    )
    const found = { rows, damage: values[0], miss: missIn(look, values) }
    return beats(found, than) && keepsRules(wearer, rows)
      ? { ...found, rows: [...rows] }
      : than
  }

  /**
   * The slopes at `own` joined to those a look has, in the shares that bound it tightest: where the
   * damage bends (a CRIT Rate past its cap), those of one point alone promise far too much
   */
  const joinSlopes = (
    wearer: Wearer,
    look: Look,
    own: Float64Array,
    prices: readonly number[],
    without: Uint8Array | undefined
  ) => {
    const { weights } = wearer
    const { at, base, gains, needGains, plan, spare } = look
    const was = {
      gains: gains.slice(),
      needGains: needGains.map((row) => row.slice()),
      spare: spare.slice(),
    }
    if (!takeSlopes(wearer, look, own)) {
      look.base = base
      gains.set(was.gains)
      for (const [c, row] of was.needGains.entries()) needGains[c].set(row)
      spare.set(was.spare)
      return false
    }
    // (the weights at each share: `from`, and `more` times the share)
    const from = was.gains.slice()
    let fromBase = base
    const more = gains.map((gain, r) => gain - was.gains[r])
    let moreBase = look.base - base
    for (const [c, price] of prices.entries()) {
      if (!price) continue
      fromBase += price * was.spare[c]
      moreBase += price * (spare[c] - was.spare[c])
      for (let r = 0; r < weights.length; r++) {
        from[r] += price * was.needGains[c][r]
        more[r] += price * (needGains[c][r] - was.needGains[c][r])
      }
    }
    const lineAt = (share: number) => {
      for (let r = 0; r < weights.length; r++)
        weights[r] = from[r] + share * more[r]
      rank(wearer, plan, fromBase + share * moreBase, without)
      const best = bestOfPlan(plan)
      if (!best) return undefined
      let rise = moreBase
      for (const r of rowsOf(best.layout)) rise += more[r]
      return { value: best.worth, rise, start: best.worth - share * rise }
    }
    const share = lowestOn(lineAt, 1, 1e-6)
    const mix = (to: Float64Array, had: Float64Array) => {
      for (let i = 0; i < to.length; i++)
        to[i] = share * to[i] + (1 - share) * had[i]
    }
    look.base = share * look.base + (1 - share) * base
    mix(gains, was.gains)
    for (const [c, row] of was.needGains.entries()) mix(needGains[c], row)
    mix(spare, was.spare)
    look.at = own.slice()
    mix(look.at, at)
    return share > 1e-6
  }

  return {
    createLook,
    joinSlopes,
    pricesOf,
    takeSlopes,
    tryRows,
    valuesWith,
    weigh,
  }
}
export type Looks = ReturnType<typeof createLooks>
