import type { Bound } from './searchBounds'
import { createSearchBounds } from './searchBounds'
import type {
  PreparedProblem,
  Scored,
  SearchProblem,
  SeedBuild,
} from './searchProblem'
import { better, OUTSIDE_RULES, pacer } from './searchProblem'
import type { RankedPlan } from './searchRanks'
import { createSearchRanks } from './searchRanks'
import { createSearchStats } from './searchStats'
import { createSearchWalk, MARGIN } from './searchWalk'
import type { SetPlan } from './setPlans'
import { allSlots, NO_SETS, planWith, setPlans } from './setPlans'

/** How far a search looks */
interface Reach {
  /**
   * A set plan is looked at when the slope at a good build leaves it this close to the best one, by
   * its bonus: one of 4 pieces can depend on the stats, one of 2 adds to them. For pieces that
   * multiply the damage by e or more, less for others (`marginOf`)
   */
  fourMargin: number
  twoMargin: number
  plans: number
  /** Builds evaluated per set plan, and steps taken to find them */
  builds: number
  steps: number
  /** Whether bonuses are looked for that the slope at a good build does not show */
  hidden: boolean
}
/** For what a proof starts from: off the best build in 1 of 200 searches measured, by up to 8 % */
const DRAFT: Reach = {
  fourMargin: 0.02,
  twoMargin: 0.02,
  plans: 30,
  builds: 2000,
  steps: 60_000,
  hidden: false,
}
/** For an answer to keep: off the best build in 1 of 6,000 searches measured, by 0.2 % at most */
const CAREFUL: Reach = {
  fourMargin: 0.1,
  twoMargin: 0.05,
  plans: Number.POSITIVE_INFINITY,
  builds: 50_000,
  steps: 2_000_000,
  hidden: true,
}
/** The set plans are ranked again once the best build's log damage grew by this, this many times */
const RANK_GAIN = 0.005
const MAX_RANKS = 4
/** Points a set plan's slope is taken at, each closer to its best build */
const SLOPES = 2
/** More of them for a plan with about this many builds left to try, while one brings the bound down */
const MORE_SLOPES = 6
const MANY_BUILDS = 100
const LOWER_BY = 1e-4
/** The builds at higher prices too: they meet a requirement the best price just misses */
const HIGHER_PRICES = [1.03, 1.12, 1.4, 2]
/** The best builds with other set bonuses given along with the best one */
const OTHERS = 4

const NONE = Number.NEGATIVE_INFINITY

export interface FoundBuild extends SeedBuild {
  /** The best builds of other set plans, or those `wanted`: the best first */
  others: SeedBuild[]
  /** Whether builds were left untried that may be better: there were too many */
  cutShort: boolean
  /** Whether no build at all meets the requirements, for certain: this one only comes close */
  impossible: boolean
}

/** Stats between two others, `share` of the way to the second */
const between = (a: Float64Array, b: Float64Array, share: number) =>
  a.map((value, j) => value + share * (b[j] - value))

/**
 * A member's best build, near enough, in milliseconds. With the set bonuses fixed, the damage its
 * artifacts move is a product of sums of stats: its logarithm is (nearly) concave, so the slope at
 * one good build bounds what every other build can reach, a requirement counted at the price that
 * bounds it tightest. (A bonus can start past an amount of a stat, but none jumps there: only sets
 * do.) Only builds whose bound beats the best one known are tried, set plan by set plan. Not a proof
 * (`provenBest` is one), but it misses the best build rarely, and by little: `careful` looks further,
 * for an answer to keep.
 *
 * `above`: a damage already reached: builds below it may be left unsearched. `wanted`: how many set
 * plans to find the best build of, the best plans there are (`others`: theirs, the best first; of
 * one, the builds seen on the way). `undefined` when the damage has no slope to follow.
 *
 * With `around`: how many of the best builds with its set bonuses are `wanted`. `undefined` too when
 * that build misses a requirement or has a piece the member may not take.
 */
export async function fastSearch(
  problem: SearchProblem | PreparedProblem,
  above = NONE,
  careful = false,
  wanted = 1
): Promise<FoundBuild | undefined> {
  if (!problem.arts.length) return undefined
  const reach = careful ? CAREFUL : DRAFT
  const pace = pacer()
  const searched = createSearchStats(problem)
  const {
    average,
    fullest,
    log,
    planOf,
    read: { pieces, from, setKeys, sets },
    score,
    setColumns,
    slopeAt,
    stand,
    sum,
  } = searched
  const allowed = problem.rules?.(setKeys)
  const around = problem.around?.map(({ id }) =>
    pieces.findIndex((art) => art?.id === id)
  )
  /** The set bonuses all builds have, if they are given */
  const only = around
    ? planOf(around)
    : problem.sets && planWith(problem.sets, setKeys)
  if (problem.sets && !only) return undefined
  const holds = (set: number, s: number) => {
    for (let i = from[s]; i < from[s + 1]; i++) if (sets[i] === set) return true
    return false
  }
  const plans = only
    ? [only]
    : setPlans({
        setKeys,
        slotsWith: setKeys.map(
          (_, set) => new Set(allSlots.filter((s) => holds(set, s)))
        ),
        // (with set rules, a set no formula reads can still be one they ask for)
        counts: (set) => !!allowed || setColumns[set] >= 0,
        valuesOf: (plan) => stand(average, plan),
        allowed,
      })
  const bounds = createSearchBounds(searched.read, setKeys.length)
  const ranks = createSearchRanks(searched, bounds, plans, reach.hidden)
  const walk = createSearchWalk(searched, bounds)

  // --- the builds tried
  interface Found {
    build: number[]
    scored: Scored
  }
  /** A build's log damage, if it meets the requirements */
  const reached = ({ scored }: Found) =>
    scored.miss === 0 ? log(scored.value) : NONE
  const manyPlans = wanted > 1 && !around
  let best: Found | undefined
  /** Log damage to beat: of the best build that meets the requirements (`manyPlans`: the last one's) */
  let known = log(above)
  const keepsRules = (build: readonly number[]) =>
    !allowed || allowed(build.map((i) => sets[i]))
  /** The better of `build` and `than` (and the best one of all: `best`) */
  const offer = (build: readonly number[], than: Found | undefined) => {
    const scored = score(build)
    if (than && !better(scored, than.scored)) return than
    if (!keepsRules(build)) {
      scored.miss += OUTSIDE_RULES
      if (than && !better(scored, than.scored)) return than
    }
    const found = { build: [...build], scored }
    if (!best || better(scored, best.scored)) {
      best = found
      if (!manyPlans) known = Math.max(known, reached(found))
    }
    return found
  }
  /** The best builds `wanted` of those around `around` */
  const listed: Found[] = []
  const enlist = (build: readonly number[]) => {
    const scored = score(build)
    const last = listed[wanted - 1]
    if (scored.miss || (last && !(scored.value > last.scored.value))) return
    if (!keepsRules(build)) return
    const place = listed.findIndex((x) => x.scored.value < scored.value)
    listed.splice(place < 0 ? listed.length : place, 0, {
      build: [...build],
      scored,
    })
    listed.length = Math.min(listed.length, wanted)
  }
  /** Log damage another build must beat to be listed */
  const lastListed = () =>
    listed.length < wanted ? NONE : reached(listed[wanted - 1])

  // --- set plans looked at
  /** A set plan's bound, and the best of its builds tried */
  interface Look extends Bound {
    plan: SetPlan
    /** The stats it starts from, and the log damage there */
    start: Float64Array
    startLog: number
    /** Where another slope is best taken */
    next: Float64Array
    found: Found
  }
  /**
   * Another slope for a plan, at `at` (its `next`), mixed with those it has; `undefined`: it has no
   * build, or no slope of use there
   */
  const slopeFor = (
    plan: SetPlan,
    at: Float64Array,
    look?: Look
  ): Look | undefined => {
    const slope = slopeAt(at, plan)
    if (!slope) return undefined
    if (look) {
      const line = look.start.reduce(
        (total, value, j) => total + value * slope.byStat[j],
        slope.base
      )
      // (less than what is there: past an amount from which a bonus starts or ends, no bound here)
      if (line < look.startLog - MARGIN) {
        look.next = between(look.start, at, 0.5)
        return undefined
      }
    }
    const bound = bounds.tightest(plan, slope)
    const build = bounds.heaviest(plan)
    if (!build) return undefined
    let found = offer(build, look?.found)
    const next = between(at, sum(build), 0.5)
    if (bound.prices.some((price) => price > 0) || found.scored.miss)
      for (const higher of HIGHER_PRICES) {
        bounds.weigh(
          slope,
          bound.prices.map((price) => price * higher + (higher - 1) * 0.02)
        )
        found = offer(bounds.heaviest(plan)!, found)
      }
    if (!look) {
      const startLog = log(stand(at, plan)[0])
      return { ...bound, plan, start: at, startLog, next, found }
    }
    const mixed = bounds.mix(plan, look, bound)
    look.next = mixed
      ? between(sum(mixed.more), sum(mixed.less), mixed.lessShare)
      : next
    look.found = mixed ? offer(mixed.build, found) : found
    return look
  }
  /** The tightest bound on `plan`'s builds, its slope taken nearer and nearer its best one */
  const lookAt = (plan: SetPlan, start: Float64Array): Look | undefined => {
    let look = slopeFor(plan, start)
    for (let i = 1; i < SLOPES && look; i++) {
      if (look.bound < known - MARGIN) break
      look = slopeFor(plan, look.next, look) ?? look
    }
    return look
  }
  /**
   * Tries the builds of a plan its bound leaves, for its best one (or for those `listed`). Whether it
   * got to all of them.
   */
  const tryBuilds = (look: Look, forList = false): boolean => {
    const { plan } = look
    // (no piece changes the damage, not even past a threshold: all its builds do the same)
    const most = look.slope.isFlat
      ? log(stand(fullest, plan)[0])
      : Number.POSITIVE_INFINITY
    const toBeat = () => {
      const least = forList
        ? lastListed()
        : Math.max(known, reached(look.found))
      return least < most ? least : Number.POSITIVE_INFINITY
    }
    for (let slopes = MORE_SLOPES; ; ) {
      const least = toBeat()
      if (look.bound < least - MARGIN) return true
      const { ways, builds } = walk.buildsLeft(look, least)
      if (!(builds > MANY_BUILDS && slopes > 0 && least > NONE))
        return walk.tryAll(
          ways,
          look.slope,
          toBeat,
          (build) => {
            if (forList) enlist(build)
            else look.found = offer(build, look.found)
          },
          reach
        )
      const before = look.bound
      const isMixed = !!slopeFor(plan, look.next, look)
      slopes = isMixed && !(before - look.bound > LOWER_BY) ? 0 : slopes - 1
    }
  }
  /**
   * From a plan's best build to a better one around it, as long as there is any: its own slope bounds
   * its neighbours tightest. Whether all of the last one's were tried.
   */
  const climb = (from: Pick<Look, 'plan' | 'found'>) => {
    for (;;) {
      const { plan, found } = from
      const look = slopeFor(plan, sum(found.build))
      if (!look) return true
      if (!better(look.found.scored, found.scored)) look.found = found
      const isDone = tryBuilds(look)
      from.found = look.found
      if (look.found === found) return isDone
    }
  }
  /** The same from the best build of all, which can end up with other set bonuses */
  const climbFromBest = () => {
    let isDone = true
    for (let from: Found | undefined; best && best !== from; ) {
      from = best
      isDone = climb({ plan: planOf(from.build), found: from })
    }
    return isDone
  }
  const looks: Look[] = []
  const ranOut: Look[] = []
  /** The plans looked at, the one with the best build first */
  const byFound = () => {
    const bestLook = new Map<SetPlan, Look>()
    for (const look of looks) {
      const other = bestLook.get(look.plan)
      if (!other || better(look.found.scored, other.found.scored))
        bestLook.set(look.plan, look)
    }
    return [...bestLook.values()].sort((x, y) =>
      better(x.found.scored, y.found.scored) ? -1 : 1
    )
  }
  /** With several plans wanted: the last of them is what another has to beat, now that `look` is known */
  const beatLast = ({ found }: Look) => {
    if (!manyPlans || !(reached(found) > known)) return
    const last = byFound()[wanted - 1]
    if (last) known = Math.max(known, reached(last.found))
  }

  const seedOf = ({ build, scored }: Found): SeedBuild => ({
    arts: build.map((i) => pieces[i]).filter((a) => a !== undefined),
    value: scored.value,
    feasible: scored.miss === 0,
  })
  const answer = (isCut = false, impossible = false): FoundBuild | undefined =>
    best && {
      ...seedOf(best),
      others: listed.length
        ? listed.map(seedOf)
        : byFound()
            .slice(0, manyPlans ? wanted : OTHERS)
            .map(({ found }) => seedOf(found)),
      cutShort: isCut || ranOut.some(({ bound }) => bound >= known - MARGIN),
      impossible,
    }

  // --- around a build
  if (around) {
    if (around.includes(-1) || offer(around, undefined).scored.miss)
      return undefined
    let isDone = climbFromBest()
    const look = wanted > 1 && slopeFor(only!, sum(best!.build))
    if (look) isDone = tryBuilds(look, true) && isDone
    return answer(!isDone)
  }

  // --- from the pieces' average to a good build, then the plans by what the slope there leaves them
  const first = ranks.rank(average, plans[0] ?? NO_SETS)
  if (!first) return undefined
  if (!first.ranked.length) {
    if (first.close) offer(first.close, undefined)
    return answer(false, !!searched.areSums?.())
  }
  let ranked: RankedPlan[] = first.ranked
  lookAt(ranked[0].plan, average)
  const bareLog = log(stand(new Float64Array(average.length), NO_SETS)[0])
  /** How far below the best build a plan's bound may be (pieces that change little hide little) */
  const marginOf = ({ n }: SetPlan) =>
    (n === 4 ? reach.fourMargin : reach.twoMargin) *
    Math.min(Math.max(known - bareLog, 0), 1)
  const looked = new Set<number>()
  let start = average
  let ranksTaken = 0
  let rankedAt = known
  let isCut = false
  for (;;) {
    // (from a poor build, too many plans look possible: again from each better one)
    if (
      !ranksTaken ||
      (ranksTaken < MAX_RANKS && !(known - rankedAt < RANK_GAIN))
    ) {
      if (best) start = sum(best.build)
      if (plans.length > 1)
        ranked =
          ranks.rank(start, best ? planOf(best.build) : ranked[0].plan)
            ?.ranked ?? ranked
      rankedAt = known
      ranksTaken++
    }
    const next = ranked.find(
      ({ plan, p, bound }) =>
        !looked.has(p) && !(bound < known - marginOf(plan))
    )
    if (!next) break
    isCut = looked.size >= Math.max(reach.plans, wanted)
    if (isCut) break
    looked.add(next.p)
    await pace()
    const look = lookAt(next.plan, start)
    const bent = look && ranks.bentAt(look.slope, next.p)
    const another = bent && lookAt(next.plan, bent)
    for (const own of [look, another]) {
      if (!own) continue
      looks.push(own)
      beatLast(own)
    }
  }
  looks.sort((x, y) => y.bound - x.bound)
  for (const look of looks) {
    await pace()
    if (!tryBuilds(look) && !(manyPlans && climb(look))) ranOut.push(look)
    beatLast(look)
  }
  if (manyPlans) byFound().slice(0, wanted).forEach(climb)
  else climbFromBest()
  return answer(isCut)
}
