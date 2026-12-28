import { SLOTS } from './setPlans'
import type { Look } from './teamLooks'
import type { Wearer } from './wearers'

const LOW = Number.NEGATIVE_INFINITY
/** How finely builds are told apart by what they have of a requirement, in shares of it, in so many steps at most */
const FINE = 0.0025
const STEPS = 512
/** ... where they are told apart by another stat too, and the steps of that one at most */
const LANE_STEPS = 64
const LANES = 64
/** Builds of each step, the best by the slopes: the formula tells which is */
const EACH = 3
/** How far below one with more of the requirement a build may be by the slopes */
const NEAR = 0.03
/** The most pieces of a plan's first set, and of its second */
const MOST_A = 4
const MOST_B = 2
const stateOf = (a: number, b: number) => a * (MOST_B + 1) + b
const STATES = stateOf(MOST_A, MOST_B) + 1

/** Builds in the making: what each is worth, has of the requirement and of the other stat, its last row and the one it was made from */
const tableOf = (size: number) => ({
  worth: new Float64Array(size),
  has: new Float64Array(size),
  amount: new Float64Array(size),
  row: new Int32Array(size),
  before: new Int32Array(size),
})
/** With so many slots filled, by the pieces of the plan's sets and what they give: the most the rest gives */
const filledIn = (steps: number) =>
  Array.from({ length: SLOTS }, () => tableOf(STATES * steps))
let filled = filledIn(STEPS)
/** ... with all of them, the best few of each step */
const full = tableOf(Math.max(STEPS, LANES) * EACH)
const bestIn = new Int32Array(Math.max(STEPS, LANES * LANE_STEPS))
const least = new Float64Array(SLOTS)
const leastAmount = new Float64Array(SLOTS)
/** The most the slots from each on may still give: of the requirement, and with it at its price */
const aheadHas = new Float64Array(SLOTS + 1)
const aheadPriced = new Float64Array(SLOTS + 1)

/** A build by a look's slopes: the log damage it adds, and how far it is above a requirement */
interface Trade {
  rows: readonly number[]
  worth: number
  spare: number
}

/**
 * What a look's builds trade between their damage and a requirement (its place, `c`; none: only the
 * damage counts): for each step of it the best few that have so much, by the slopes, from the most of
 * it to the most damage; the other requirements count at the look's prices. `from`: the least of it
 * asked for, and `than`: the log damage to beat with it. `apart`: another stat, by what each row gives
 * of it: then the best few for each `step` of that, all with what is asked for of the requirement.
 */
export const tradesOf = (
  { from: starts, groups, setKeys, weights }: Wearer,
  { base, gains, needGains, plan: { a, b, n }, prices, spare }: Look,
  c: number,
  {
    apart,
    from = LOW,
    than = LOW,
    without,
  }: {
    apart?: { gives: Float64Array; step: number }
    from?: number
    than?: number
    without?: Uint8Array | undefined
  } = {}
): Trade[] => {
  const gives: Float64Array | undefined = needGains[c]
  const amounts = apart?.gives
  weights.set(gains)
  let worthAtStart = base
  for (const [k, price] of prices.entries()) {
    if (k === c || !price) continue
    worthAtStart += price * spare[k]
    const row = needGains[k]
    for (let r = 0; r < weights.length; r++) weights[r] += price * row[r]
  }

  const price = from > LOW ? (prices[c] ?? 0) : 0
  let most = 0
  let mostAmount = 0
  let hasAtStart = spare[c] ?? 0
  for (let s = SLOTS - 1; s >= 0; s--) {
    let lowest = Number.POSITIVE_INFINITY
    let highest = LOW
    let priced = LOW
    let low = Number.POSITIVE_INFINITY
    let high = LOW
    for (let r = starts[s]; r < starts[s + 1]; r++) {
      const has = gives ? gives[r] : 0
      if (has < lowest) lowest = has
      if (has > highest) highest = has
      const worth = weights[r] + price * has
      if (worth > priced) priced = worth
      if (!amounts) continue
      if (amounts[r] < low) low = amounts[r]
      if (amounts[r] > high) high = amounts[r]
    }
    if (highest < lowest) return []
    least[s] = lowest
    hasAtStart += lowest
    most += highest - lowest
    aheadHas[s] = aheadHas[s + 1] + highest - lowest
    aheadPriced[s] = aheadPriced[s + 1] + priced - price * lowest
    if (!amounts) continue
    leastAmount[s] = low
    mostAmount += high - low
  }
  /** What a partial build has to have, and to be worth with that at the price, to go on */
  const leastHas = from - hasAtStart
  const leastWorth =
    than > LOW ? than - worthAtStart + (price ? price * leastHas : 0) : LOW
  const steps = apart ? LANE_STEPS : STEPS
  const step = Math.max(FINE, (most * 1.0001) / (steps - 1))
  /** Steps of the other stat: a lane each */
  const lane = apart
    ? Math.max(apart.step, (mostAmount * 1.0001) / (LANES - 1))
    : 1
  const lanes = apart ? Math.floor(mostAmount / lane) + 1 : 1
  const width = lanes * steps
  if (filled[0].worth.length < STATES * width) filled = filledIn(width)
  const hasOf = (r: number, s: number) => (gives ? gives[r] - least[s] : 0)
  const amountOf = (r: number, s: number) =>
    amounts ? amounts[r] - leastAmount[s] : 0

  /** The rows of a range that no other beats in both (of those that give as much of the other stat) */
  const frontOf = (s: number, first: number, last: number) => {
    bestIn.fill(-1, 0, width)
    for (let r = first; r < last; r++) {
      if (without?.[r]) continue
      const i =
        Math.floor(amountOf(r, s) / lane) * steps +
        Math.floor(hasOf(r, s) / step)
      const now = bestIn[i]
      if (
        now < 0 ||
        weights[r] > weights[now] ||
        (weights[r] === weights[now] && hasOf(r, s) > hasOf(now, s))
      )
        bestIn[i] = r
    }
    const front: number[] = []
    for (let end = width; end > 0; end -= steps) {
      let worth = LOW
      for (let i = end - 1; i >= end - steps; i--) {
        const r = bestIn[i]
        if (r < 0 || !(weights[r] > worth)) continue
        worth = weights[r]
        front.push(r)
      }
    }
    return front
  }
  /** The builds of a state with one more slot filled, by one of `rows` */
  const fill = (s: number, rows: readonly number[], at: number, to: number) => {
    const now = filled[s]
    const next = filled[s + 1]
    for (let end = (at + 1) * width; end > at * width; end -= steps) {
      let highest = LOW
      for (let i = end - 1; i >= end - steps; i--) {
        // (one that has more of both is there)
        if (!(now.worth[i] > highest)) continue
        highest = now.worth[i]
        for (const r of rows) {
          const has = now.has[i] + hasOf(r, s)
          const worth = now.worth[i] + weights[r]
          if (
            has + aheadHas[s + 1] < leastHas ||
            worth + price * has + aheadPriced[s + 1] < leastWorth
          )
            continue
          const amount = now.amount[i] + amountOf(r, s)
          const j =
            to * width +
            Math.floor(amount / lane) * steps +
            Math.floor(has / step)
          if (!(worth > next.worth[j])) continue
          next.worth[j] = worth
          next.has[j] = has
          next.amount[j] = amount
          next.row[j] = r
          next.before[j] = i
        }
      }
    }
  }
  const last = SLOTS - 1
  const finish = (rows: readonly number[], at: number) => {
    const now = filled[last]
    for (let end = (at + 1) * width; end > at * width; end -= steps) {
      let highest = LOW
      for (let i = end - 1; i >= end - steps; i--) {
        if (now.worth[i] === LOW || !(now.worth[i] > highest - NEAR)) continue
        highest = Math.max(highest, now.worth[i])
        for (const r of rows) {
          const has = now.has[i] + hasOf(r, last)
          const worth = now.worth[i] + weights[r]
          if (has < leastHas || worthAtStart + worth < than) continue
          const first =
            (apart
              ? Math.floor((now.amount[i] + amountOf(r, last)) / lane)
              : Math.floor(has / step)) * EACH
          let j = first + EACH - 1
          if (!(worth > full.worth[j])) continue
          for (; j > first && worth > full.worth[j - 1]; j--) {
            full.worth[j] = full.worth[j - 1]
            full.has[j] = full.has[j - 1]
            full.row[j] = full.row[j - 1]
            full.before[j] = full.before[j - 1]
          }
          full.worth[j] = worth
          full.has[j] = has
          full.row[j] = r
          full.before[j] = i
        }
      }
    }
  }

  const mostB = b < 0 ? 0 : MOST_B
  const free = SLOTS - n - mostB
  for (const { worth } of filled) worth.fill(LOW, 0, STATES * width)
  full.worth.fill(LOW)
  filled[0].worth[0] = 0
  filled[0].has[0] = 0
  filled[0].amount[0] = 0
  for (let s = 0; s < SLOTS; s++) {
    const g = s * setKeys.length
    const ofA = a < 0 ? [] : frontOf(s, groups[g + a], groups[g + a + 1])
    const ofB = b < 0 ? [] : frontOf(s, groups[g + b], groups[g + b + 1])
    const ofAll = free ? frontOf(s, starts[s], starts[s + 1]) : []
    if (s === last) {
      if (n) finish(ofA, stateOf(n - 1, mostB))
      if (mostB) finish(ofB, stateOf(n, mostB - 1))
      if (free) finish(ofAll, stateOf(n, mostB))
      break
    }
    for (let i = 0; i <= Math.min(s, n); i++)
      for (let j = 0; j <= Math.min(s - i, mostB); j++) {
        const at = stateOf(i, j)
        const others = s - i - j
        if (others > free) continue
        if (i < n) fill(s, ofA, at, stateOf(i + 1, j))
        if (j < mostB) fill(s, ofB, at, stateOf(i, j + 1))
        if (others < free) fill(s, ofAll, at, at)
      }
  }

  const trades: Trade[] = []
  let highest = LOW
  for (let i = (apart ? lanes : steps) - 1; i >= 0; i--) {
    const first = i * EACH
    for (let j = first; j < first + EACH; j++) {
      const worth = full.worth[j]
      if (worth === LOW || !(worth > highest - NEAR)) break
      const rows = [0, 0, 0, 0, full.row[j]]
      for (let s = last, k = full.before[j]; s > 0; s--) {
        rows[s - 1] = filled[s].row[k]
        k = filled[s].before[k]
      }
      trades.push({
        rows,
        worth: worthAtStart + worth,
        spare: hasAtStart + full.has[j],
      })
    }
    if (!apart) highest = Math.max(highest, full.worth[first])
  }
  return trades
}
