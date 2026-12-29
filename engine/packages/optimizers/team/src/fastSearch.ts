import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { formulasOf } from './searchFormulas'
import type {
  PreparedProblem,
  Scored,
  SearchedBuilds,
  SearchProblem,
  SeedBuild,
} from './searchProblem'
import { better, missOf, OUTSIDE_RULES, pacer } from './searchProblem'
import type { Layout, SetPlan } from './setPlans'
import {
  allSlots,
  BESIDE,
  layoutsOf,
  NO_SETS,
  planWith,
  SLOTS,
  setPlans,
  TWO_SLOTS,
} from './setPlans'

/** How far a search looks */
interface Reach {
  /** A set plan is looked at when the slope at a good build leaves it this close to the best one */
  planMargin: number
  plans: number
  /** Builds evaluated per set plan, and steps taken to find them */
  builds: number
  steps: number
}
/** About 10 ms: seldom off the best build, by a third of a percent at most in what was measured */
const DRAFT: Reach = {
  planMargin: 0.02,
  plans: 30,
  builds: 2000,
  steps: 60_000,
}
/** About 3 times that: found the best build of every search measured */
const CAREFUL: Reach = {
  planMargin: 0.05,
  plans: 240,
  builds: 50_000,
  steps: 2_000_000,
}
/**
 * A build is tried while its bound is within this of the best one's log damage: the logarithm is
 * not quite concave, so a bound can fall a little short
 */
const MARGIN = 0.002
/** The set plans are ranked again once the best build's log damage grew by this, this many times */
const RANK_GAIN = 0.005
const MAX_RANKS = 4
/** Points a set plan's slope is taken at, each closer to its best build */
const SLOPES = 2
/** The share of the room below a bound searched first, then the rest: the likely builds come first */
const WIDENING = [0.3, 0.6, 1]
/** A build is left out when the slope says it misses a requirement by more than this share of it */
const NEED_MARGIN = 0.002
/** A requirement's price: the log damage worth giving up for all of its minimum */
const MAX_PRICE = 5
const PRICE_STEPS = 12
/** The prices tried to rank the set plans */
const RANK_PRICES = [0, 0.1, 0.2, 0.35, 0.55, 0.8, 1.2, 1.8, 2.7, 4]
/** The builds at higher prices too: they meet a requirement the best price just misses */
const HIGHER_PRICES = [1.03, 1.12, 1.4, 2]
/** A stat's slope is taken over this share of the most a piece gives */
const STEP = 0.15
/** Of the damage no piece changes, what is left out of the logarithm (all of it could leave 0) */
const FIXED_SHARE = 0.999

/** The best builds with other set bonuses given along with the best one */
const OTHERS = 4

const NONE = Number.NEGATIVE_INFINITY

/** The pieces, slot by slot (an empty slot: one without stats), and what they give of the stats read */
function readPieces(
  { arts, values }: SearchedBuilds,
  columnOf: (key: string) => number,
  setId: ReadonlyMap<string, number>
) {
  const pieces: (ICachedArtifact | undefined)[] = []
  /** Where the pieces of each slot start */
  const from = [0]
  for (const [s, slotKey] of allArtifactSlotKeys.entries()) {
    for (const art of arts) if (art.slotKey === slotKey) pieces.push(art)
    if (pieces.length === from[s]) pieces.push(undefined)
    from.push(pieces.length)
  }
  const given = pieces.map((art) => (art ? values(art) : {}))
  /** The stats some piece gives and a formula reads, each with its place among them */
  const live = new Map<string, number>()
  for (const own of given)
    for (const key in own)
      if (own[key] && !live.has(key) && !setId.has(key) && columnOf(key) >= 0)
        live.set(key, live.size)
  const width = live.size
  /** Those of each piece, `width` of them, one piece after the other */
  const stats = new Float64Array(pieces.length * width)
  for (const [i, own] of given.entries())
    for (const key in own) {
      const j = live.get(key)
      if (j !== undefined) stats[i * width + j] = own[key]
    }
  return {
    pieces,
    from,
    sets: Int32Array.from(pieces, (art) => (art ? setId.get(art.setKey)! : -1)),
    live: Int32Array.from(live.keys(), (key) => columnOf(key)),
    width,
    stats,
  }
}

/**
 * A member's best build, near enough, in milliseconds. With the set bonuses fixed, the damage its
 * artifacts move is a product of sums of stats: its logarithm is (nearly) concave, so the slope at
 * one good build bounds what every other build can reach, a requirement counted at the price that
 * bounds it tightest. Only builds whose bound beats the best one known are tried, set plan by set
 * plan. Not a proof (`provenBest` is one), but it misses the best build rarely, and by little:
 * `careful` looks further, for an answer to keep.
 *
 * `above`: a damage already reached: builds below it may be left unsearched. `wanted`: how many set
 * plans to find the best build of, the best plans there are (`others`: theirs, the best first; of
 * one, the builds seen on the way). `undefined` when the damage has no slope to follow.
 *
 * With `around`: `undefined` too when that build misses a requirement or has a piece the member may
 * not take.
 */
export async function fastSearch(
  problem: SearchProblem | PreparedProblem,
  above = NONE,
  careful = false,
  wanted = 1
): Promise<(SeedBuild & { others: SeedBuild[] }) | undefined> {
  const { arts } = problem
  if (!arts.length) return undefined
  const reach = careful ? CAREFUL : DRAFT
  const pace = pacer()
  const { bare, columnOf, mins, valuesAt, ...formulas } =
    'formulas' in problem ? problem.formulas : formulasOf(problem)
  const scales = mins.map((min) => Math.max(Math.abs(min), 1))
  const needs = mins.length
  const setKeys = [...new Set<string>(arts.map((a) => a.setKey))]
  const setColumns = setKeys.map(columnOf)
  const allowed = problem.rules?.(setKeys)
  const { pieces, from, sets, live, width, stats } = readPieces(
    problem,
    columnOf,
    new Map(setKeys.map((key, i) => [key, i]))
  )
  const count = pieces.length
  // (the damage no piece changes, a support's teammates': a constant next to a product is not
  // concave once in a logarithm)
  const fixed = Math.max(0, formulas.fixed) * FIXED_SHARE
  const log = (damage: number) => Math.log(damage - fixed)
  const logAbove = above > fixed ? log(above) : NONE

  const steps = new Float64Array(width)
  const average = new Float64Array(width)
  /** The most of each stat the slots can give: no build has more of any */
  const fullest = new Float64Array(width)
  for (const s of allSlots)
    for (let j = 0; j < width; j++) {
      let most = NONE
      for (let i = from[s]; i < from[s + 1]; i++) {
        const value = stats[i * width + j]
        steps[j] = Math.max(steps[j], Math.abs(value) * STEP)
        average[j] += value / (from[s + 1] - from[s])
        most = Math.max(most, value)
      }
      fullest[j] += most
    }

  /** The stats of a build's pieces */
  const sum = (build: readonly number[], total = new Float64Array(width)) => {
    total.fill(0)
    for (const i of build)
      for (let j = 0, at = i * width; j < width; j++, at++)
        total[j] += stats[at]
    return total
  }
  const given = new Float64Array(width)
  /** What the formulas read: the stats given, and the pieces of each set */
  const point = bare.slice()
  const wear = (set: number, n: number) => {
    if (set >= 0 && setColumns[set] >= 0) point[setColumns[set]] += n
  }
  const give = (total: Float64Array) => {
    point.set(bare)
    for (let j = 0; j < width; j++) point[live[j]] = total[j]
  }
  interface Found {
    build: number[]
    scored: Scored
  }
  let best: Found | undefined
  /** A build's log damage, if it meets the requirements */
  const reached = ({ scored }: Found) =>
    scored.miss === 0 ? log(scored.value) : NONE
  /** Log damage to beat: the best build's, once it meets the requirements (of the last plan `wanted`) */
  let known = logAbove
  /** The better of `build` and `than` (and the best one of all: `best`) */
  const offer = (build: readonly number[], than: Found | undefined) => {
    give(sum(build, given))
    for (const i of build) wear(sets[i], 1)
    const values = valuesAt(point)
    const scored: Scored = { value: values[0], miss: 0 }
    for (let c = 0; c < needs; c++)
      scored.miss += missOf(values[c + 1], mins[c])
    if (than && !better(scored, than.scored)) return than
    if (allowed && !allowed(build.map((i) => sets[i]))) {
      scored.miss += OUTSIDE_RULES
      if (than && !better(scored, than.scored)) return than
    }
    const found = { build: [...build], scored }
    if (!best || better(scored, best.scored)) {
      best = found
      if (wanted === 1) known = Math.max(known, reached(found))
    }
    return found
  }

  /** The formulas at `total`, with a plan's set bonuses */
  const stand = (total: Float64Array, { a, n, b }: SetPlan) => {
    give(total)
    wear(a, n)
    wear(b, 2)
    return valuesAt(point)
  }
  /** The set bonuses a build has */
  const planOf = (build: readonly number[]): SetPlan => {
    const counts = new Map<number, number>()
    for (const i of build)
      if (sets[i] >= 0) counts.set(sets[i], (counts.get(sets[i]) ?? 0) + 1)
    const [first, second] = [...counts]
      .filter(([, n]) => n >= 2)
      .sort(([, x], [, y]) => y - x)
    return first?.[1] >= 4
      ? { a: first[0], n: 4, b: -1 }
      : { a: first?.[0] ?? -1, n: first ? 2 : 0, b: second?.[0] ?? -1 }
  }
  const around = problem.around?.map(({ id }) =>
    pieces.findIndex((art) => art?.id === id)
  )
  const own = around
    ? planOf(around)
    : problem.sets && planWith(problem.sets, setKeys)
  if (problem.sets && !own) return undefined
  const plans = own
    ? [own]
    : setPlans({
        setKeys,
        slotsWith: setKeys.map(
          (_, set) => new Set(allSlots.filter((s) => holds(set, s)))
        ),
        // (with set rules, a set no formula reads can still be one they ask for)
        counts: (set) => !!allowed || setColumns[set] >= 0,
        valuesOf: (plan) => stand(average, plan).slice(),
        allowed,
      })
  function holds(set: number, s: number) {
    for (let i = from[s]; i < from[s + 1]; i++) if (sets[i] === set) return true
    return false
  }

  // --- the slope of the log damage and of the requirements, at some stats with a plan's sets
  const needSlopes = new Float64Array(needs)
  /** Whether no stat changes the damage there */
  let isFlat = true
  /** The bound of a build without artifacts, and how far each requirement is there */
  let base = 0
  const spare = new Float64Array(needs)
  /** What each piece adds to the bound, and to each requirement */
  const gains = new Float64Array(count)
  const needGains = mins.map(() => new Float64Array(count))
  /** Where the slope there is now was taken */
  let slopeAt: { total: Float64Array; plan: SetPlan } | undefined
  const takeSlope = (total: Float64Array, plan: SetPlan) => {
    if (slopeAt?.total === total && slopeAt.plan === plan) return true
    slopeAt = undefined
    const here = stand(total, plan).slice()
    const logHere = log(here[0])
    if (!Number.isFinite(logHere)) return false
    slopeAt = { total, plan }
    base = logHere
    isFlat = true
    weighed = undefined
    for (let c = 0; c < needs; c++)
      spare[c] = (here[c + 1] - mins[c]) / scales[c]
    gains.fill(0)
    for (const row of needGains) row.fill(0)
    for (let j = 0; j < width; j++) {
      const k = live[j]
      const at = total[j]
      const step = steps[j]
      point[k] = at + step
      const above = valuesAt(point)
      let rise = log(above[0])
      for (let c = 0; c < needs; c++) needSlopes[c] = above[c + 1]
      // (both ways, unless the build has less of the stat than the step)
      const both = at >= step
      point[k] = at - step
      const below = both ? valuesAt(point) : here
      rise -= both ? log(below[0]) : logHere
      point[k] = at
      const span = both ? 2 * step : step
      const slope = Number.isFinite(rise) ? rise / span : 0
      if (slope) {
        isFlat = false
        base -= slope * at
        for (let i = 0, q = j; i < count; i++, q += width)
          gains[i] += slope * stats[q]
      }
      for (let c = 0; c < needs; c++) {
        const perStat = (needSlopes[c] - below[c + 1]) / (span * scales[c])
        if (!perStat) continue
        spare[c] -= perStat * at
        const row = needGains[c]
        for (let i = 0, q = j; i < count; i++, q += width)
          row[i] += perStat * stats[q]
      }
    }
    return true
  }

  // --- the bounds: each piece's gain at the requirements' prices, the heaviest in each slot
  const weights = new Float64Array(count)
  const top = new Int32Array(SLOTS)
  /** Per set and slot: its heaviest piece (-1: none), and how much less than the slot's it weighs */
  const setTop = new Int32Array(setKeys.length * SLOTS)
  const setLess = new Float64Array(setKeys.length * SLOTS)
  /** The bound at the last prices weighed, whatever the sets */
  let most = 0
  /** The prices last weighed by the slope there is now */
  let weighed: readonly number[] | undefined
  const weigh = (prices: readonly number[]) => {
    if (weighed?.every((price, c) => price === prices[c])) return
    weighed = [...prices]
    weights.set(gains)
    most = base
    for (let c = 0; c < needs; c++) {
      const price = prices[c]
      if (!price) continue
      most += price * spare[c]
      const row = needGains[c]
      for (let i = 0; i < count; i++) weights[i] += price * row[i]
    }
    setTop.fill(-1)
    setLess.fill(NONE)
    for (let s = 0; s < SLOTS; s++) {
      let pick = from[s]
      for (let i = from[s]; i < from[s + 1]; i++) {
        const weight = weights[i]
        if (weight > weights[pick]) pick = i
        if (sets[i] < 0) continue
        const at = sets[i] * SLOTS + s
        if (weight > setLess[at]) {
          setLess[at] = weight
          setTop[at] = i
        }
      }
      top[s] = pick
      most += weights[pick]
      for (let at = s; at < setLess.length; at += SLOTS)
        setLess[at] -= weights[pick]
    }
  }
  /** What `layout` weighs less than the heaviest piece in each slot */
  const lessIn = ({ a, b }: SetPlan, layout: Layout) => {
    let less = 0
    for (let i = 0; i < layout.a.length; i++)
      less += setLess[a * SLOTS + layout.a[i]]
    for (let i = 0; i < layout.b.length; i++)
      less += setLess[b * SLOTS + layout.b[i]]
    return less
  }
  const layoutFor = (plan: SetPlan) => {
    let layout: Layout | undefined
    let least = NONE
    const layouts = layoutsOf(plan)
    for (let i = 0; i < layouts.length; i++) {
      const less = lessIn(plan, layouts[i])
      if (less > least) {
        least = less
        layout = layouts[i]
      }
    }
    return layout
  }
  /** Per set and pair of slots: what its best 2 pieces there weigh less, and the best 2 beside them */
  const twoLess = new Float64Array(setKeys.length * TWO_SLOTS.length)
  const besideLess = new Float64Array(setKeys.length * TWO_SLOTS.length)
  /** Fills them by the last prices weighed */
  const weighPairs = () => {
    const n = TWO_SLOTS.length
    for (let set = 0; set < setKeys.length; set++) {
      for (let p = 0; p < n; p++) {
        const [x, y] = TWO_SLOTS[p]
        twoLess[set * n + p] =
          setLess[set * SLOTS + x] + setLess[set * SLOTS + y]
      }
      for (let p = 0; p < n; p++) {
        let least = NONE
        for (const q of BESIDE[p]) least = Math.max(least, twoLess[set * n + q])
        besideLess[set * n + p] = least
      }
    }
  }
  /** `boundOf`, of a plan with 2-piece bonuses by those tables */
  const boundOfPairs = (plan: SetPlan) => {
    const { a, n, b } = plan
    if (n !== 2) return boundOf(plan)
    let least = NONE
    for (let p = 0; p < TWO_SLOTS.length; p++) {
      const own = twoLess[a * TWO_SLOTS.length + p]
      const less = b < 0 ? own : own + besideLess[b * TWO_SLOTS.length + p]
      if (less > least) least = less
    }
    return most + least
  }
  /** The most a build of `plan` can be worth, by the last slope and prices */
  const boundOf = (plan: SetPlan) => {
    const layout = layoutFor(plan)
    return layout ? most + lessIn(plan, layout) : NONE
  }
  const setIn = ({ a, b }: SetPlan, layout: Layout, s: number) =>
    layout.a.includes(s) ? a : layout.b.includes(s) ? b : -1
  /** The build with the most weight in each slot */
  const heaviest = (plan: SetPlan) => {
    const layout = layoutFor(plan)
    return (
      layout &&
      allSlots.map((s) => {
        const set = setIn(plan, layout, s)
        return set < 0 ? top[s] : setTop[set * SLOTS + s]
      })
    )
  }
  /**
   * The prices that bound `plan` tightest, one requirement at a time: each build's bound is a line
   * over the price, the highest one counts, so the lowest point is where a line that falls (its
   * build misses the requirement) crosses one that rises
   */
  const pricesOf = (plan: SetPlan) => {
    const prices = mins.map(() => 0)
    const lineAt = (c: number, price: number) => {
      prices[c] = price
      weigh(prices)
      let rise = spare[c]
      for (const i of heaviest(plan) ?? []) rise += needGains[c][i]
      const value = boundOf(plan)
      return { value, rise, start: value - price * rise }
    }
    for (let round = 0; round < Math.min(needs, 2); round++)
      for (let c = 0; c < needs; c++) {
        let falls = lineAt(c, 0)
        if (!(falls.rise < 0) || falls.value === NONE) continue
        let rises = lineAt(c, MAX_PRICE)
        if (!(rises.rise > 0)) continue
        for (let i = 0; i < PRICE_STEPS; i++) {
          const price = (falls.start - rises.start) / (rises.rise - falls.rise)
          const line = lineAt(c, price)
          if (line.value <= falls.start + price * falls.rise + 1e-9) break
          if (line.rise < 0) falls = line
          else rises = line
        }
      }
    return prices
  }

  interface Look {
    plan: SetPlan
    /** Where the slope is taken, and the prices there */
    total: Float64Array
    prices: number[]
    bound: number
    /** The best of its builds tried */
    found: Found
  }
  /** The tightest bound on `plan`'s builds, its slope taken nearer and nearer its best one */
  const lookAt = (
    plan: SetPlan,
    start: Float64Array,
    slopes = SLOPES
  ): Look | undefined => {
    let total = start
    let tightest: Look | undefined
    let found: Found | undefined
    for (let i = 0; i < slopes; i++) {
      if (!takeSlope(total, plan)) break
      const prices = pricesOf(plan)
      weigh(prices)
      const build = heaviest(plan)
      if (!build) return undefined
      const bound = boundOf(plan)
      found = offer(build, found)
      if (prices.some((price) => price > 0) || found.scored.miss)
        for (const higher of HIGHER_PRICES) {
          weigh(prices.map((price) => price * higher + (higher - 1) * 0.02))
          found = offer(heaviest(plan)!, found)
        }
      if (!tightest || bound < tightest.bound)
        tightest = { plan, total, prices, bound, found }
      tightest.found = found
      if (tightest.bound < known - MARGIN) return tightest
      const previous = total
      total = sum(build).map((v, k) => (v + previous[k]) / 2)
    }
    return tightest
  }

  /** Per slot searched: what the requirements have before it, and can still get */
  const met = Array.from({ length: SLOTS + 1 }, () => new Float64Array(needs))
  const ahead = Array.from({ length: SLOTS + 1 }, () => new Float64Array(needs))
  const gainAhead = new Float64Array(SLOTS + 1)
  const picked = allSlots.map(() => 0)
  /** Tries the builds of a plan its bound leaves, the likeliest first; whether it got to all */
  const tryBuilds = (look: Look): boolean => {
    const { plan, total, prices } = look
    /** Log damage to beat for this plan: its own best build's too */
    const own = reached(look.found)
    let toBeat = Math.max(known, own)
    if (look.bound < toBeat - MARGIN) return true
    takeSlope(total, plan)
    // (no piece changes the damage, not even past a threshold: all its builds do the same)
    if (own > NONE && isFlat && !(log(stand(fullest, plan)[0]) > own))
      return true
    weigh(prices)
    let buildsLeft = reach.builds
    let stepsLeft = reach.steps
    const layouts = layoutsOf(plan)
      .map((layout) => ({ layout, bound: most + lessIn(plan, layout) }))
      .filter(({ bound }) => bound > NONE)
      .sort((x, y) => y.bound - x.bound)
    for (const { layout, bound } of layouts) {
      const room = () => bound - toBeat + MARGIN
      const whole = room()
      if (!(whole > 0)) break
      const lists = allSlots
        .map((s) => {
          const set = setIn(plan, layout, s)
          const least =
            weights[set < 0 ? top[s] : setTop[set * SLOTS + s]] - whole
          const list: number[] = []
          for (let i = from[s]; i < from[s + 1]; i++)
            if (
              weights[i] > least &&
              // (a set's piece in a free slot before its last one: the build of another layout)
              (set < 0
                ? !(sets[i] >= 0 && layout.takes(plan, sets[i], s))
                : sets[i] === set)
            )
              list.push(i)
          return { s, list: list.sort((x, y) => weights[y] - weights[x]) }
        })
        .sort((x, y) => x.list.length - y.list.length)
      if (!lists[0].list.length) continue
      const mostOf = (own: Float64Array, list: readonly number[]) =>
        list.reduce((most, i) => Math.max(most, own[i]), NONE)
      for (let d = SLOTS - 1; d >= 0; d--) {
        gainAhead[d] = gainAhead[d + 1] + mostOf(gains, lists[d].list)
        for (let c = 0; c < needs; c++)
          ahead[d][c] = ahead[d + 1][c] + mostOf(needGains[c], lists[d].list)
      }
      for (let c = 0; c < needs; c++) met[0][c] = spare[c]
      let limit = 0
      let searched = 0
      const go = (d: number, lost: number, gain: number) => {
        const { s, list } = lists[d]
        next: for (const i of list) {
          const loses = lost + weights[list[0]] - weights[i]
          if (loses >= limit || buildsLeft <= 0 || stepsLeft <= 0) return
          stepsLeft--
          // (its own bound: what it has beyond the requirements is worth nothing)
          const gained = gain + gains[i]
          if (base + gained + gainAhead[d + 1] < toBeat - MARGIN) continue
          for (let c = 0; c < needs; c++) {
            met[d + 1][c] = met[d][c] + needGains[c][i]
            if (met[d + 1][c] + ahead[d + 1][c] < -NEED_MARGIN) continue next
          }
          picked[s] = i
          if (d + 1 < SLOTS) {
            go(d + 1, loses, gained)
            continue
          }
          if (loses < searched) continue
          buildsLeft--
          if (wanted > 1) {
            look.found = offer(picked, look.found)
            toBeat = Math.max(toBeat, reached(look.found))
          } else {
            offer(picked, best)
            toBeat = known
          }
          limit = Math.min(limit, room())
        }
      }
      for (const share of WIDENING) {
        // (without a build that meets the requirements yet: near the bound first)
        limit = Math.min(Number.isFinite(whole) ? whole * share : share, room())
        go(0, 0, 0)
        if (buildsLeft <= 0 || stepsLeft <= 0) return false
        if (limit >= room()) break
        searched = limit
      }
    }
    return true
  }
  /** Tries a plan's builds around its best one: the slope there bounds its neighbours tightest */
  const tryAround = (look: Look) => {
    const near = lookAt(look.plan, sum(look.found.build))
    if (!near) return
    if (!better(near.found.scored, look.found.scored)) near.found = look.found
    tryBuilds(near)
    look.found = near.found
  }
  /**
   * From the best build to a better one around it, as long as there is any: its own slope bounds its
   * neighbours tightest
   */
  const climb = () => {
    for (let from: Found | undefined; best && best !== from; ) {
      from = best
      const look = lookAt(planOf(from.build), sum(from.build), 1)
      if (look) tryBuilds(look)
    }
  }

  // --- from the pieces' average to a good build, then the plans by what the slope there leaves them
  /**
   * The plans, the one with the highest bound first: from `home`'s slope at `total`, each with its
   * own set bonuses, at the price of the requirements that bounds it tightest
   */
  const rank = (
    total: Float64Array,
    home: SetPlan
  ): { plan: SetPlan; bound: number }[] | undefined => {
    if (plans.length === 1)
      return [{ plan: plans[0], bound: Number.POSITIVE_INFINITY }]
    if (!takeSlope(total, home)) return undefined
    const own = pricesOf(home)
    const here = stand(total, home).slice()
    const logHere = log(here[0])
    const ranked = plans.map((plan) => {
      const there = stand(total, plan)
      const bonus = log(there[0]) - logHere
      return {
        plan,
        bonus,
        grows: Math.exp(bonus) - 1,
        needs: mins.map((_, c) => (there[c + 1] - here[c + 1]) / scales[c]),
        bound: Number.POSITIVE_INFINITY,
      }
    })
    const tried = [
      own,
      ...mins.flatMap((_, c) =>
        RANK_PRICES.map((price) => own.map((p, i) => (i === c ? price : p)))
      ),
    ]
    for (const prices of tried) {
      weigh(prices)
      weighPairs()
      for (const r of ranked) {
        let bound = boundOfPairs(r.plan)
        for (let c = 0; c < needs; c++) bound += prices[c] * r.needs[c]
        if (bound + r.bonus >= r.bound) continue
        // (a bonus to the teammates' damage stays whatever the pieces: added, not multiplied)
        const added = r.grows + Math.exp(bound - logHere)
        bound = Math.max(
          bound + r.bonus,
          added > 0 ? logHere + Math.log(added) : NONE
        )
        if (bound < r.bound) r.bound = bound
      }
    }
    return ranked
      .filter(({ bound }) => bound > NONE)
      .sort((x, y) => y.bound - x.bound)
  }
  const seedOf = ({ build, scored }: Found): SeedBuild => ({
    arts: build.map((i) => pieces[i]).filter((a) => a !== undefined),
    value: scored.value,
    feasible: scored.miss === 0,
  })
  if (around) {
    if (around.includes(-1) || offer(around, undefined).scored.miss)
      return undefined
    climb()
    return best && { ...seedOf(best), others: [] }
  }
  const first = rank(average, plans[0] ?? NO_SETS)?.[0]
  if (!first) return undefined
  lookAt(first.plan, average)
  const looks: Look[] = []
  /** The plans looked at, the one with the best build first */
  const byFound = () =>
    [...looks].sort((x, y) => (better(x.found.scored, y.found.scored) ? -1 : 1))
  /** With several plans wanted: the last of them is what another has to beat */
  const beatLast = () => {
    const last = wanted > 1 && byFound()[wanted - 1]
    if (last) known = Math.max(known, reached(last.found))
  }
  const looked = new Set<SetPlan>()
  let start = average
  let ranked: NonNullable<ReturnType<typeof rank>> = []
  let ranks = 0
  let rankedAt = known
  while (looked.size < Math.max(reach.plans, wanted)) {
    // (from a poor build, too many plans look possible: again from each better one)
    if (!ranks || (ranks < MAX_RANKS && !(known - rankedAt < RANK_GAIN))) {
      if (best) start = sum(best.build)
      ranked = rank(start, best ? planOf(best.build) : first.plan) ?? ranked
      rankedAt = known
      ranks++
    }
    const next = ranked.find(({ plan }) => !looked.has(plan))
    if (!next || next.bound < known - reach.planMargin) break
    looked.add(next.plan)
    await pace()
    const look = lookAt(next.plan, start)
    if (look) looks.push(look)
    beatLast()
  }
  looks.sort((x, y) => y.bound - x.bound)
  for (const look of looks) {
    await pace()
    if (!tryBuilds(look) && wanted > 1) tryAround(look)
    beatLast()
  }
  if (wanted > 1) byFound().slice(0, wanted).forEach(tryAround)
  else climb()
  return (
    best && {
      ...seedOf(best),
      others: byFound()
        .slice(0, wanted > 1 ? wanted : OTHERS)
        .map(({ found }) => seedOf(found)),
    }
  )
}
