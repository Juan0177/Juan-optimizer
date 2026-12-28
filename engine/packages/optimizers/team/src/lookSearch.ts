import type { PieceRanks } from './pieceRanks'
import { tradesOf } from './pieceTrades'
import type { Layout } from './setPlans'
import { allSlots, layoutsOf, SLOTS } from './setPlans'
import type { Found, Look, Looks } from './teamLooks'
import { logOf } from './teamLooks'
import type { Wearer } from './wearers'
import { statsOfRows } from './wearers'

const LOW = Number.NEGATIVE_INFINITY

/** Points the slopes of a look are taken at: so many, and more while this much is open (log damage) */
const POINTS = 2
const MOST_POINTS = 5
const OPEN = 0.01
/** ... and again for its search, until this little is open: builds this close are as good */
const MORE_POINTS = 4
const MARGIN = 0.003
/** What a search may take: builds scored, and steps to find them */
const BUILDS = 600
const STEPS = 20_000
/** Builds this far below what the slopes promise are not looked for, and those near it first */
const WITHIN = 0.5
const FIRST_SHARE = 0.3
/** How far short of a requirement by the slopes a build may meet it all the same */
const SLACK = 0.002
/** Builds tried that meet a requirement by the slopes, those worth most first */
const MEETING = 16
/** From the best build found, by the slopes there: rows of a slot to change to, changes tried, how much worse they may look, and times */
const NEAR_ROWS = 12
const NEAR_BUILDS = 60
const NEAR_LOSS = 0.02
const NEAR_ROUNDS = 4
/** Higher prices tried when no build found meets the requirements */
const DEARER = [1.03, 1.12, 1.4]

/** Finds the best builds of a look: the slopes say where they are, the formula how good each is */
export function createLookSearch(ranks: PieceRanks, looks: Looks) {
  const { bestOfPlan, rowsOf, topIn, topWorth, worthOf } = ranks
  const { joinSlopes, pricesOf, takeSlopes, tryRows, weigh } = looks

  /** Slot by slot, the rows a walk goes through, the best first; the shortest lists come first */
  const open: number[][] = allSlots.map(() => [])
  const order = [...allSlots]
  /** What builds have of each requirement up to a slot, and may still get after it */
  const levels = (n: number) =>
    Array.from({ length: SLOTS + 1 }, () => new Float64Array(n))
  let had = levels(0)
  let ahead = levels(0)
  const picked = [0, 0, 0, 0, 0]
  let counted = new Int8Array(0)

  /** Opens the rows of a layout within `within` of its best ones (false: a slot has none) */
  const openRows = (
    { from, sets, weights }: Wearer,
    { needGains, needs, plan, spare }: Look,
    layout: Layout,
    without: Uint8Array | undefined,
    within: number,
    most = Number.POSITIVE_INFINITY
  ) => {
    for (let s = 0; s < SLOTS; s++) {
      const kind = layout.kinds[s]
      const set = kind === 1 ? plan.a : plan.b
      const least = topIn(layout, s) - within
      const list = open[s]
      list.length = 0
      for (let r = from[s]; r < from[s + 1]; r++)
        if (
          weights[r] > least &&
          !without?.[r] &&
          (kind ? sets[r] === set : !layout.takes(plan, sets[r], s))
        )
          list.push(r)
      if (!list.length) return false
      list.sort((x, y) => weights[y] - weights[x])
      if (list.length > most) list.length = most
    }
    order.sort((x, y) => open[x].length - open[y].length || x - y)
    if (had[0].length < needs.length) {
      had = levels(needs.length)
      ahead = levels(needs.length)
    }
    for (let c = 0; c < needs.length; c++) {
      had[0][c] = spare[c]
      for (let d = SLOTS - 1; d >= 0; d--) {
        let highest = LOW
        for (const r of open[order[d]])
          highest = Math.max(highest, needGains[c][r])
        ahead[d][c] = ahead[d + 1][c] + highest
      }
    }
    return true
  }
  /**
   * Goes through the builds of the rows opened, those worth less than the layout's best pieces by
   * under `limit`: `visit` is told how much less, and returns the limit from there on. Those that
   * miss a requirement by more than `slack` are left out.
   */
  const walk = (
    { caps, setKeys, sets, weights }: Wearer,
    { needGains, needs }: Look,
    layout: Layout,
    slack: number,
    budget: { steps: number },
    limit: number,
    visit: (rows: readonly number[], less: number, had: Float64Array) => number
  ) => {
    if (caps) {
      if (counted.length < setKeys.length)
        counted = new Int8Array(setKeys.length)
      counted.fill(0)
    }
    let most = limit
    const go = (d: number, before: number) => {
      const s = order[d]
      next: for (const r of open[s]) {
        const less = before + topIn(layout, s) - weights[r]
        if (less >= most || budget.steps <= 0) return
        budget.steps--
        if (caps && counted[sets[r]] >= caps[sets[r]]) continue
        for (let c = 0; c < needs.length; c++) {
          had[d + 1][c] = had[d][c] + needGains[c][r]
          if (had[d + 1][c] + ahead[d + 1][c] < -slack) continue next
        }
        picked[s] = r
        if (d + 1 === SLOTS) {
          most = visit(picked, less, had[SLOTS])
          continue
        }
        if (caps) counted[sets[r]]++
        go(d + 1, less)
        if (caps) counted[sets[r]]--
      }
    }
    go(0, 0)
  }
  const layoutsByWorth = ({ plan }: Look) =>
    layoutsOf(plan)
      .map((layout) => ({ layout, worth: worthOf(layout) }))
      .filter(({ worth }) => worth > LOW)
      .sort((x, y) => y.worth - x.worth)

  /**
   * The better of `than` and the builds worth most by the slopes among those that meet the
   * requirement that costs most: pieces are whole, so its price alone leaves a gap; and the first of
   * those builds
   */
  const tryMeeting = (
    wearer: Wearer,
    look: Look,
    without: Uint8Array | undefined,
    than: Found | undefined,
    least = LOW
  ) => {
    const c = look.prices.indexOf(Math.max(...look.prices))
    if (!(look.prices[c] > 0)) return { found: than }
    const trades = tradesOf(wearer, look, c, {
      from: -SLACK,
      than: Math.max(least, logOf(than, look)),
      without,
    }).sort((x, y) => y.worth - x.worth)
    let found = than
    for (const { rows, worth } of trades.slice(0, MEETING)) {
      if (worth <= Math.max(least, logOf(found, look))) break
      found = tryRows(wearer, look, rows, found)
    }
    return { found, first: trades[0]?.rows }
  }

  /** A look with slopes of its own, so that they stay as they are in `look` */
  const copyOf = (look: Look): Look => ({
    ...look,
    spare: look.spare.slice(),
    gains: look.gains.slice(),
    needGains: look.needGains.map((row) => row.slice()),
  })
  /**
   * Goes on from the best build found, one piece or two changed at a time, by the slopes at that
   * very build: far from where a look's own were taken they are off by more than builds differ
   */
  const refine = (
    wearer: Wearer,
    look: Look,
    without: Uint8Array | undefined,
    start: Found
  ) => {
    const { from, sets } = wearer
    const { a, b, n } = look.plan
    const near = copyOf(look)
    const { gains, needGains, spare } = near
    let found = start
    for (let round = 0; round < NEAR_ROUNDS; round++) {
      const { rows } = found
      if (!takeSlopes(wearer, near, statsOfRows(wearer, rows))) return found
      /** What a row changes in its slot: the damage, and it with the requirements at their prices */
      const gainOf = (r: number, s: number) => gains[r] - gains[rows[s]]
      const pricedOf = (r: number, s: number) => {
        let sum = gainOf(r, s)
        for (const [c, price] of look.prices.entries())
          sum += price * (needGains[c][r] - needGains[c][rows[s]])
        return sum
      }
      const others = allSlots.map((s) => {
        const list: { r: number; gain: number; priced: number }[] = []
        for (let r = from[s]; r < from[s + 1]; r++) {
          if (r === rows[s] || without?.[r]) continue
          const priced = pricedOf(r, s)
          if (list.length === NEAR_ROWS && priced <= list[NEAR_ROWS - 1].priced)
            continue
          let i = list.length
          for (; i > 0 && list[i - 1].priced < priced; i--);
          list.splice(i, 0, { r, gain: gainOf(r, s), priced })
          if (list.length > NEAR_ROWS) list.pop()
        }
        return list
      })
      const has = needGains.map((row, c) =>
        rows.reduce((sum, r) => sum + row[r], spare[c])
      )
      const isMet = (changes: readonly (readonly [number, number])[]) =>
        has.every((now, c) => {
          let then = now
          for (const [s, r] of changes)
            then += needGains[c][r] - needGains[c][rows[s]]
          return then >= Math.min(-SLACK, now)
        })
      const keepsPlan = (next: readonly number[]) => {
        let ofA = 0
        let ofB = 0
        for (const r of next) {
          if (sets[r] === a) ofA++
          else if (sets[r] === b) ofB++
        }
        return (a < 0 || ofA >= n) && (b < 0 || ofB >= 2)
      }
      const nexts: { rows: number[]; gain: number }[] = []
      const add = (
        gain: number,
        changes: readonly (readonly [number, number])[]
      ) => {
        if (gain < -NEAR_LOSS || !isMet(changes)) return
        const next = [...rows]
        for (const [s, r] of changes) next[s] = r
        if (keepsPlan(next)) nexts.push({ rows: next, gain })
      }
      for (const s of allSlots)
        for (const one of others[s]) {
          add(one.gain, [[s, one.r]])
          for (let t = s + 1; t < SLOTS; t++)
            for (const two of others[t])
              add(one.gain + two.gain, [
                [s, one.r],
                [t, two.r],
              ])
        }
      nexts.sort((x, y) => y.gain - x.gain)
      let better: Found | undefined = found
      for (const next of nexts.slice(0, NEAR_BUILDS))
        better = tryRows(wearer, look, next.rows, better)
      if (!better || better === found) return found
      found = better
    }
    return found
  }

  /** What a look can reach, from slopes at `start`, then nearer and nearer its best build */
  const lookClosely = (
    wearer: Wearer,
    look: Look,
    start: Float64Array,
    without?: Uint8Array
  ) => {
    if (!takeSlopes(wearer, look, start)) return false
    look.at = start
    for (let points = 1; ; points++) {
      const prices = pricesOf(wearer, look, without)
      weigh(wearer, look, prices, without)
      const best = bestOfPlan(look.plan)
      if (!best) return false
      const top = rowsOf(best.layout)
      look.found = tryRows(wearer, look, top, look.found)
      look.prices = prices
      const { first, found } = tryMeeting(wearer, look, without, look.found)
      look.found = found
      if (!look.found || look.found.miss > 0)
        for (const more of DEARER) {
          weigh(
            wearer,
            look,
            prices.map((p) => p * more + (more - 1) * 0.02),
            without
          )
          const next = bestOfPlan(look.plan)
          if (next)
            look.found = tryRows(wearer, look, rowsOf(next.layout), look.found)
        }
      look.bound = look.floor + Math.exp(best.worth)
      const isOpen = best.worth - logOf(look.found, look) > OPEN
      if (points >= (isOpen ? MOST_POINTS : POINTS)) return true
      const near = statsOfRows(wearer, first ?? top)
      if (!joinSlopes(wearer, look, near, prices, without)) return true
    }
  }

  /** The best build of a look, from the best known of it (`start`); `than`: one that it has to beat */
  const search = (
    wearer: Wearer,
    look: Look,
    without: Uint8Array | undefined,
    than: Found | undefined,
    start: Found | undefined
  ): Found | undefined => {
    const { needs, plan } = look
    let found = start
    const least = logOf(than, look)
    const toBeat = () => Math.max(least, logOf(found, look))
    const refined = () =>
      found && !(logOf(found, look) < least - NEAR_LOSS)
        ? refine(wearer, look, without, found)
        : found
    const weighNow = () => {
      const prices = needs.length ? pricesOf(wearer, look, without) : []
      weigh(wearer, look, prices, without)
      return prices
    }
    let prices = weighNow()
    for (let i = 0; i < MORE_POINTS; i++) {
      const best = bestOfPlan(plan)
      if (!best) return found
      const rows = rowsOf(best.layout)
      found = tryRows(wearer, look, rows, found)
      if (best.worth - toBeat() < MARGIN) break
      const near = statsOfRows(wearer, rows)
      const isNearer = joinSlopes(wearer, look, near, prices, without)
      prices = weighNow()
      if (!isNearer) break
    }
    const best = bestOfPlan(plan)
    if (!best) return found
    if (!without)
      look.bound = Math.min(look.bound, look.floor + Math.exp(best.worth))

    look.prices = prices
    found = tryMeeting(wearer, look, without, found, least).found
    let builds = BUILDS
    const budget = { steps: STEPS }
    for (const { layout, worth } of layoutsByWorth(look)) {
      if (worth < toBeat() - MARGIN) break
      found = tryRows(wearer, look, rowsOf(layout), found)
      const left = () => topWorth(layout) - toBeat() + MARGIN
      const within = Math.min(left(), WITHIN)
      if (!(within > 0)) break
      if (!openRows(wearer, look, layout, without, within)) continue
      let done = 0
      for (const share of [FIRST_SHARE, 1]) {
        const limit = () => Math.min(within * share, left())
        walk(wearer, look, layout, SLACK, budget, limit(), (rows, less) => {
          if (less < done) return limit()
          found = tryRows(wearer, look, rows, found)
          return --builds > 0 ? limit() : 0
        })
        if (builds <= 0 || budget.steps <= 0) return refined()
        if (limit() >= left()) break
        done = limit()
      }
    }
    return refined()
  }
  return {
    lookClosely,
    /**
     * Makes the build of a look better from there where the slopes leave open what its best is, if
     * that could do as much as `least`: whether it is another
     */
    refineLook: (
      wearer: Wearer,
      look: Look,
      least: number,
      without?: Uint8Array
    ) => {
      const { bound, floor, found } = look
      if (!found || found.miss || !(bound >= least)) return false
      if (Math.log(bound - floor) - logOf(found, look) <= OPEN) return false
      look.found = refine(wearer, look, without, found)
      return look.found !== found
    },
    /** The best build of a look (`than`: what it has to beat to be of use), `without` some rows */
    searchLook: (
      wearer: Wearer,
      look: Look,
      without?: Uint8Array,
      than?: Found
    ) => {
      const known = look.found?.rows.some((r) => without?.[r])
        ? undefined
        : look.found
      if (without) return search(wearer, copyOf(look), without, than, known)
      look.found = search(wearer, look, without, than, known)
      return look.found
    },
  }
}
export type LookSearch = ReturnType<typeof createLookSearch>
