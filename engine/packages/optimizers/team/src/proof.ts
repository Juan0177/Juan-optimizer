import { kqmProblem } from '@genshin-optimizer/gi/solver'
import { createCeilings } from './ceilings'
import { proofRows } from './proofRows'
import type { Priced, Region, Sum } from './proofWeights'
import { createWeights, NONE, setIn, sumOf } from './proofWeights'
import type { SearchProblem, SeedBuild } from './searchProblem'
import { missOf, pacer } from './searchProblem'
import type { SetPlan } from './setPlans'
import { allSlots, layoutsOf, NO_SETS, SLOTS } from './setPlans'

/**
 * A proof gives up past this many ceilings (a few ms each), fewer when there are fewer builds to
 * search instead, or this many steps through the builds they leave
 */
const MAX_CEILINGS = 1000
const FEWEST_CEILINGS = 200
const BUILDS_PER_CEILING = 1e7
const MAX_STEPS = 5_000_000
/** Ceilings taken over some builds, each nearer the best of them, before they are split */
const ROUNDS = 3
/** Another one has to bring it this much lower, or leave this few of the pieces */
const LOWER_BY = 0.001
const FEWER_ROWS = 0.9
/** So few builds of a plan are tried as they are: sooner done than another ceiling */
const FEW_BUILDS = 20_000
/** A build is better than another past rounding only, and a ceiling is this much off by it at most */
const SAME = 1e-9
const ROUNDING = 1e-10
/** A requirement's price: the log damage worth giving up for all of its minimum */
const MAX_PRICE = 5

interface Bounds {
  damage: Sum
  /** Per requirement what is spare, as a share of its minimum: 0 or more in a build that meets it */
  needs: Sum[]
}

/** Where the highest of some lines is lowest, between `from` and `to` */
function lowest(
  highestAt: (x: number) => { value: number; slope: number },
  from: number,
  to: number
) {
  let falls = { x: from, ...highestAt(from) }
  let rises = { x: to, ...highestAt(to) }
  if (falls.slope >= 0 || !Number.isFinite(rises.value)) return from
  if (rises.slope <= 0 || !Number.isFinite(falls.value)) return to
  for (let i = 0; i < 12; i++) {
    const { value, slope } = falls
    const x =
      (rises.value - rises.slope * rises.x - (value - slope * falls.x)) /
      (slope - rises.slope)
    if (!(x > falls.x && x < rises.x)) break
    const here = { x, ...highestAt(x) }
    if (here.value <= value + slope * (x - falls.x) + 1e-7) return x
    if (here.slope < 0) falls = here
    else rises = here
  }
  return falls.value < rises.value ? falls.x : rises.x
}

const countOf = (rows: Region['rows']) =>
  rows.reduce((n, own) => n + own.length, 0)

/** Plans with a set in common, the most common one first (or each on its own) */
function groupsOf(plans: readonly SetPlan[]): SetPlan[][] {
  const groups: SetPlan[][] = []
  let left = [...plans]
  while (left.length) {
    const inPlans = new Map<number, number>()
    for (const { a, b } of left)
      for (const set of [a, b])
        if (set >= 0) inPlans.set(set, (inPlans.get(set) ?? 0) + 1)
    const [common] = [...inPlans].reduce(
      (x, y) => (y[1] > x[1] ? y : x),
      [-1, 0]
    )
    const has = ({ a, b }: SetPlan) => a === common || b === common
    const group = left.filter(has)
    groups.push(group.length ? group : left)
    left = group.length ? left.filter((plan) => !has(plan)) : []
  }
  return groups.length > 1 ? groups : plans.map((plan) => [plan])
}

/** `build` mixed in with others */
const mixedIn = (
  mix: Region['mix'],
  build: readonly number[],
  share: number
): Region['mix'] => [
  ...mix.map((x) => ({ ...x, share: x.share * (1 - share) })),
  { build, share },
]

/**
 * The best build worth `floor` or more, and that there is no better one; `best` is left out when no
 * build is. `seed`: a good build already known.
 *
 * Every build is ruled out that a ceiling (`createCeilings`) leaves below the best one known. The
 * first ones are over all builds, their set bonuses as two more slots, and each is taken nearer the
 * best builds the last one left. What they do not rule out is split where the ceiling is the
 * loosest, by set or by a slot's main stat, for ceilings over each part. The last few are tried.
 * `undefined` when that takes too much work (`effort`: the share of the usual limits), or the formulas
 * are of a kind it does not know.
 */
export async function provenBest(
  problem: SearchProblem,
  floor: number,
  seed?: SeedBuild,
  effort = 1
): Promise<{ best?: SeedBuild } | undefined> {
  const given = proofRows(problem)
  if (!given) return undefined
  const { graph, mins, ceilingRows, bySlot, pieces, sets, setColumns } = given
  const { allowed, plans, bonusRows, planOf } = given
  const { stats, width } = ceilingRows
  const pace = pacer()
  const maxCeilings =
    effort *
    Math.min(
      MAX_CEILINGS,
      FEWEST_CEILINGS +
        bySlot.reduce((n, own) => n * own.length, 1) / BUILDS_PER_CEILING
    )
  const maxSteps = effort * MAX_STEPS
  const { weights, weigh, bonusTop, planTop, heaviest, rowsLeft } =
    createWeights(given)

  // --- the best build known
  let best = seed?.feasible && seed.value >= floor ? seed : undefined
  const beat = () => (best ? best.value + Math.abs(best.value) * SAME : floor)
  /** (nothing to beat yet: no ceiling rules out a build) */
  const logOf = (damage: number) =>
    damage > 0 ? Math.log(damage) - ROUNDING : NONE
  let logBeat = logOf(beat())
  const { valuesAt } = kqmProblem({
    graph,
    nTerms: graph.outputs.length,
    mins: [],
    scales: [],
  })
  const point = new Float64Array(graph.columns.length)
  const tryBuild = (build: readonly number[]) => {
    point.fill(0)
    for (const i of build) {
      const row = stats[i]
      for (let k = 0; k < point.length; k++) point[k] += row[k]
      if (setColumns[sets[i]] >= 0) point[setColumns[sets[i]]]++
    }
    const values = valuesAt(point)
    if (!(values[0] >= beat())) return
    if (mins.some((min, c) => missOf(values[c + 1], min))) return
    if (allowed && !allowed(build.map((i) => sets[i]))) return
    const own = build.map((i) => pieces[i])
    best = { arts: own, value: values[0], feasible: true }
    logBeat = logOf(beat())
  }

  // --- ceilings: the damage's, and what each requirement has to spare
  const ceilingsOf = createCeilings(graph, ceilingRows)
  let ceilings = 0
  const unbounded = ({ base, gains }: Sum) =>
    !(base < Number.POSITIVE_INFINITY) ||
    gains.includes(Number.POSITIVE_INFINITY)
  const worthless = ({ base, gains }: Sum) =>
    base === NONE || gains.includes(NONE)
  const centerOf = (mix: Region['mix'], s: number) => {
    const center = new Float64Array(width)
    for (const { build, share } of mix)
      for (let k = 0; k < width; k++) center[k] += stats[build[s]][k] * share
    return center
  }
  /** The ceilings at the middle of a region's mix (`undefined`: some build has none) */
  const boundsOf = ({ rows, mix }: Region): Bounds | undefined => {
    ceilings++
    const [damage, ...needs] = ceilingsOf(
      rows.map((own, s) => ({ rows: own, center: centerOf(mix, s) }))
    )
    if (unbounded(damage)) return undefined
    return {
      damage,
      needs: needs.map(({ base, gains, linear }, c) => {
        const min = mins[c]
        if (linear) {
          const scale = Math.max(Math.abs(min), SAME)
          return {
            base: (base - min) / scale,
            gains: gains.map((gain) => gain / scale),
          }
        }
        const need = { base: base - Math.log(min), gains }
        // (or no minimum to speak of: nothing it says about a build)
        return unbounded(need)
          ? { base: 0, gains: new Float64Array(gains.length) }
          : need
      }),
    }
  }
  const priced = (
    { damage, needs }: Bounds,
    prices: readonly number[]
  ): Priced => [
    [damage, 1],
    ...needs.map((need, c) => [need, prices[c]] as const),
  ]
  /** The ceiling at the prices that leave a region's highest lowest, one requirement at a time */
  const cheapest = (region: Region, bounds: Bounds): Priced => {
    const prices = mins.map(() => 0)
    for (const c of prices.keys())
      prices[c] = lowest(
        (price) => {
          prices[c] = price
          weigh(region.rows, priced(bounds, prices))
          const { value, build } = heaviest(region)
          return { value, slope: sumOf(bounds.needs[c], build) }
        },
        0,
        MAX_PRICE
      )
    return priced(bounds, prices)
  }
  const bonusSlots = (plans: readonly SetPlan[]) =>
    [0, 1].map((side) => [
      ...new Set(
        plans.flatMap((plan) =>
          bonusRows(plan)
            // (of one plan: either way around is the same)
            .slice(0, plans.length > 1 ? 2 : 1)
            .map((rows) => rows[side])
        )
      ),
    ])
  /** Leaves a region the plans and rows of builds that some sums, weighed last, leave at `least` */
  const keepPlans = (region: Region, least: number) => {
    region.plans = region.plans.filter((plan) => {
      const most = planTop(plan)
      return most > NONE && most >= least
    })
    return region.plans.length > 0
  }
  const keepRows = (region: Region) => {
    region.rows = [...rowsLeft(region, logBeat), ...bonusSlots(region.plans)]
  }
  /** Whether a region has one plan left, with few enough builds to try them all */
  const fewIn = ({ plans: [plan, ...others], rows }: Region) =>
    !others.length &&
    layoutsOf(plan).reduce(
      (sum, layout) =>
        sum +
        allSlots.reduce((n, s) => {
          const set = setIn(plan, layout, s)
          return (
            n *
            (set < 0
              ? rows[s].length
              : rows[s].reduce((n, i) => (sets[i] === set ? n + 1 : n), 0))
          )
        }, 1),
      0
    ) <= FEW_BUILDS

  /**
   * Leaves a region the builds that may be better than the best one, by a few ceilings. Returns the
   * last one and how loose it is by slot, unless no plan is left (or a build has no ceiling).
   */
  const narrow = async (
    region: Region
  ): Promise<{ sums: Priced; loose: number[] } | undefined> => {
    let last = Number.POSITIVE_INFINITY
    for (let round = 1; ; round++) {
      await pace()
      const bounds = boundsOf(region)
      if (!bounds) return undefined
      for (const need of bounds.needs) {
        weigh(region.rows, [[need, 1]])
        if (!keepPlans(region, -SAME)) return undefined
      }
      // (builds worth nothing at all: only less than one that is worth something)
      if (logBeat === NONE && worthless(bounds.damage)) return undefined
      const sums = cheapest(region, bounds)
      weigh(region.rows, sums)
      const { value, build } = heaviest(region)
      if (value > NONE) tryBuild(build.slice(0, SLOTS))
      if (!keepPlans(region, logBeat)) return undefined
      const before = countOf(region.rows)
      keepRows(region)
      if (
        round >= ROUNDS ||
        ceilings >= maxCeilings ||
        fewIn(region) ||
        (last - value < LOWER_BY && countOf(region.rows) > before * FEWER_ROWS)
      )
        return {
          sums,
          // (in the middle of the mix it is the formula itself)
          loose: region.rows.map((_, s) =>
            region.mix.reduce(
              (sum, { build, share }) =>
                sum + share * bounds.damage.gains[build[s]],
              0
            )
          ),
        }
      last = value
      region.mix = mixedIn(region.mix, build, 2 / (round + 2))
    }
  }

  /** Tries the builds of a plan that a ceiling leaves; whether it got to all of them */
  let steps = 0
  const tryBuilds = async ({ plans: [plan], rows }: Region, sums: Priced) => {
    weigh(rows, sums)
    const bonus = bonusTop(plan)
    for (const layout of layoutsOf(plan)) {
      await pace()
      const lists = allSlots
        .map((s) => {
          const set = setIn(plan, layout, s)
          return {
            s,
            list: rows[s]
              .filter((i) =>
                // (a set's piece in a free slot before its last one: the build of another layout)
                set < 0 ? !layout.takes(plan, sets[i], s) : sets[i] === set
              )
              .sort((x, y) => weights[y] - weights[x]),
          }
        })
        .sort((x, y) => x.list.length - y.list.length)
      if (!lists[0].list.length) continue
      const ahead = new Float64Array(SLOTS + 1)
      for (let d = SLOTS - 1; d >= 0; d--)
        ahead[d] = ahead[d + 1] + weights[lists[d].list[0]]
      const build = allSlots.map(() => 0)
      const go = (d: number, weight: number) => {
        const { s, list } = lists[d]
        for (const i of list) {
          const own = weight + weights[i]
          if (own + ahead[d + 1] < logBeat || steps > maxSteps) return
          steps++
          build[s] = i
          if (d + 1 < SLOTS) go(d + 1, own)
          else tryBuild(build)
        }
      }
      go(0, bonus)
    }
    return steps <= maxSteps
  }

  /** A region in parts, split where its ceiling is the loosest (`undefined`: nothing to split) */
  const partsOf = (
    { plans, rows }: Region,
    loose: readonly number[]
  ): Pick<Region, 'plans' | 'rows'>[] | undefined => {
    const mainStatOf = (i: number) => pieces[i].mainStatKey
    const [slot] = allSlots
      .filter((s) =>
        rows[s].some((i) => mainStatOf(i) !== mainStatOf(rows[s][0]))
      )
      .sort((s, t) => loose[t] - loose[s])
    if (plans.length > 1 && !(loose[slot] > loose[SLOTS] + loose[SLOTS + 1]))
      return groupsOf(plans).map((plans) => ({ plans, rows }))
    if (slot === undefined) return undefined
    return [...new Set(rows[slot].map(mainStatOf))].map((mainStat) => ({
      plans,
      rows: rows.map((own, s) =>
        s === slot ? own.filter((i) => mainStatOf(i) === mainStat) : own
      ),
    }))
  }
  /** Whether every build of a region is ruled out or tried (`above`: a ceiling over it) */
  const search = async (region: Region, above?: Priced): Promise<boolean> => {
    if (above && fewIn(region)) return tryBuilds(region, above)
    if (ceilings >= maxCeilings) return false
    const narrowed = await narrow(region)
    if (!narrowed) return !region.plans.length
    const { sums, loose } = narrowed
    const parts = partsOf(region, loose)
    if (!parts) return tryBuilds(region, sums)
    const left = parts.flatMap((own) => {
      const part: Region = { ...own, mix: region.mix }
      weigh(part.rows, sums)
      if (!keepPlans(part, logBeat)) return []
      const { value, build } = heaviest(part)
      part.mix = mixedIn(region.mix, build, 1 / 2)
      keepRows(part)
      return [{ value, part }]
    })
    for (const { part } of left.sort((x, y) => y.value - x.value))
      if (!(await search(part, sums))) return false
    return true
  }

  // --- all plans at once: those with 4 pieces of a set, and the others
  const home = new Set(seed?.arts.map((art) => art.id))
  const homeRows = allSlots.map(
    (s) => bySlot[s].find((i) => home.has(pieces[i].id)) ?? bySlot[s][0]
  )
  const { a, n: most, b } = planOf(homeRows)
  for (const n of [4, 2] as const) {
    const own = plans.filter((plan) => (plan.n === 4) === (n === 4))
    if (!own.length) continue
    const [bonus] = bonusRows(n === 2 || most === 4 ? { a, n, b } : NO_SETS)
    const region: Region = {
      plans: own,
      rows: [...bySlot, ...bonusSlots(own)],
      mix: [{ build: [...homeRows, ...bonus], share: 1 }],
    }
    if (!(await search(region))) return undefined
  }
  return { best }
}
