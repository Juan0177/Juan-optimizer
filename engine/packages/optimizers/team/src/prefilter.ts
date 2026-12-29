import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { kqmFormulaIR, kqmProblem } from '@genshin-optimizer/gi/solver'
import { fastSearch } from './fastSearch'
import type { SearchProblem } from './searchProblem'
import { pacer } from './searchProblem'

/**
 * Per slot, artifacts kept: the best by their stats in the best build found, the best by what they
 * add to it as they are (their set too), and for each requirement close to its minimum, the best
 * trade-offs between the two
 */
const KEEP_BY_STATS = 24
const KEEP_AS_IS = 8
const KEEP_PER_REQUIREMENT = 8
/** Each main stat that counts: its best pieces per slot (and trade-offs per requirement) */
const KEEP_PER_MAIN = 4
const KEEP_PER_MAIN_REQUIREMENT = 3
/** Each set whose bonuses are worth this share of the build: its best pieces per slot */
const KEEP_PER_SET = 6
const KEEP_PER_SET_REQUIREMENT = 5
const SET_WORTH = 0.003
/** Around the best builds with other set bonuses, this share of each count */
const OTHER_BUILDS_SHARE = 0.4
/** Stats in the order the problem's formulas take them (`columns`) */
type Stats = Float64Array

/** Evaluates builds of `problem` (a slot's candidate against the rest of a build) */
function evaluator(problem: SearchProblem) {
  const formulas = [
    problem.objective,
    ...problem.constraints.map((c) => c.value),
  ]
  const { columns, columnOf, statsOf, valuesAt } = kqmProblem({
    graph: kqmFormulaIR(formulas),
    nTerms: formulas.length,
    mins: [],
    scales: [],
  })
  const none = statsOf({})
  const cache = new Map<ICachedArtifact, Stats>()
  const valuesOf = (art: ICachedArtifact | undefined): Stats => {
    if (!art) return none
    let v = cache.get(art)
    if (!v) {
      v = new Float64Array(none.length)
      const values = problem.values(art)
      for (const key in values) {
        const k = columnOf(key)
        if (k >= 0) v[k] = values[key]
      }
      cache.set(art, v)
    }
    return v
  }
  const rest = (build: (ICachedArtifact | undefined)[], skip: number) => {
    const sum = new Float64Array(none.length)
    build.forEach((art, i) => {
      if (i === skip || !art) return
      const values = valuesOf(art)
      for (let k = 0; k < sum.length; k++) sum[k] += values[k]
    })
    return sum
  }
  const stats = new Float64Array(none.length)
  /** The formulas' values (the same array each time) */
  const outs = (restValues: Stats, values: Stats) => {
    for (let k = 0; k < stats.length; k++) stats[k] = restValues[k] + values[k]
    return valuesAt(stats)
  }
  return { rest, outs, valuesOf, statsOf, columns, columnOf }
}

/** The artifacts with the highest `score`, `count` of them (all when there are no more) */
function topBy<T>(items: readonly T[], count: number, score: (t: T) => number) {
  if (items.length <= count) return items
  return items
    .map((item) => ({ item, s: score(item) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, count)
    .map(({ item }) => item)
}

/**
 * `count` of `items` by two scores: the non-dominated ones first, layer by layer (in a layer
 * larger than what is left, the highest by the first score)
 */
function paretoLayers<T>(
  items: readonly T[],
  count: number,
  scores: (t: T) => [number, number]
) {
  if (items.length <= count) return items
  // by the first score, then the second: an item is dominated by one before it
  let left = items
    .map((item) => ({ item, s: scores(item) }))
    .sort((a, b) => b.s[0] - a.s[0] || b.s[1] - a.s[1])
  const taken: T[] = []
  while (taken.length < count && left.length) {
    const front: typeof left = []
    const rest: typeof left = []
    let bestSecond = Number.NEGATIVE_INFINITY
    for (const entry of left)
      if (entry.s[1] > bestSecond) {
        front.push(entry)
        bestSecond = entry.s[1]
      } else rest.push(entry)
    taken.push(...front.slice(0, count - taken.length).map(({ item }) => item))
    left = rest
  }
  return taken
}

/**
 * The artifacts that can matter, per slot, around the best build found fast, and around the best
 * ones with other set bonuses (the best one counts most): what a search of several builds, or of
 * a set's, goes through. The best by their stats (their set held as the build's), the best as they
 * are, the best pieces of each set whose bonuses are worth something, and for each requirement the
 * best trade-offs between it and damage. A slot with few artifacts keeps all.
 */
export async function likelyPool(
  problem: SearchProblem
): Promise<ICachedArtifact[]> {
  const seed = await fastSearch(problem)
  // (no damage to follow: nothing to narrow by)
  if (!seed) return [...problem.arts]
  const ev = evaluator(problem)
  const pace = pacer()
  const bySlot = allArtifactSlotKeys.map((slot) =>
    problem.arts.filter((a) => a.slotKey === slot)
  )
  type Build = (ICachedArtifact | undefined)[]
  const inSlots = (arts: readonly ICachedArtifact[]): Build =>
    allArtifactSlotKeys.map((slot) => arts.find((a) => a.slotKey === slot))
  const same = (a: Build, b: Build) => a.every((art, s) => art === b[s])
  const best = inSlots(seed.arts)
  const others = seed.others
    .map(({ arts }) => inSlots(arts))
    .filter((build) => !same(build, best))
  const keep = new Set<ICachedArtifact>()
  for (const build of [best, ...others])
    for (const art of build) if (art) keep.add(art)

  // what each set's 2- or 4-piece bonus is worth, on the best build's stats without any set
  const statsOnly = ev.rest(best, -1)
  const setKeys = [...new Set<string>(problem.arts.map((a) => a.setKey))]
  const setOf = (art: ICachedArtifact | undefined) =>
    art ? setKeys.indexOf(art.setKey) : -1
  const allowed = problem.rules?.(setKeys)
  for (const [k, key] of ev.columns.entries())
    if (setKeys.includes(key)) statsOnly[k] = 0
  // (a bonus is worth it for the damage it adds, or for what it gives a requirement: a 2-piece
  // Energy Recharge set adds no damage, but frees the rolls the requirement takes)
  const [base, ...baseReached] = ev.outs(statsOnly, ev.statsOf({}))
  const worthSets = setKeys.filter(
    (setKey) =>
      ev.columnOf(setKey) >= 0 &&
      [2, 4].some((n) => {
        const [value, ...reached] = ev.outs(
          statsOnly,
          ev.statsOf({ [setKey]: n })
        )
        return (
          value - base > Math.abs(base) * SET_WORTH ||
          problem.constraints.some(
            ({ min }, i) =>
              reached[i] - baseReached[i] >
              Math.max(Math.abs(min), 1) * SET_WORTH
          )
        )
      })
  )
  const requirements = problem.constraints.map((_, i) => i + 1)
  const groups = bySlot.map((pieces) => {
    const mains = new Map<string, ICachedArtifact[]>()
    const sets = new Map<string, ICachedArtifact[]>()
    for (const art of pieces) {
      const main = mains.get(art.mainStatKey)
      if (main) main.push(art)
      else mains.set(art.mainStatKey, [art])
      const set = sets.get(art.setKey)
      if (set) set.push(art)
      else sets.set(art.setKey, [art])
    }
    return { mains, sets }
  })
  const around = async (
    build: (ICachedArtifact | undefined)[],
    share: number
  ) => {
    const count = (n: number) => Math.max(1, Math.round(n * share))
    for (const [s, candidates] of bySlot.entries()) {
      await pace()
      const restValues = ev.rest(build, s)
      const heldSet = build[s]?.setKey
      const heldColumn = heldSet ? ev.columnOf(heldSet) : -1
      const byStats = new Map<ICachedArtifact, Stats>()
      const statsScore = (art: ICachedArtifact) => byStats.get(art)!
      const take = (arts: readonly ICachedArtifact[]) =>
        arts.forEach((a) => keep.add(a))
      const asIs = new Map<ICachedArtifact, number>()
      let feasible: ICachedArtifact | undefined
      for (const [i, art] of candidates.entries()) {
        if (i && i % 32 === 0) await pace()
        const values = ev.valuesOf(art)
        const own = ev.outs(restValues, values).slice()
        asIs.set(art, own[0])
        // Higher raw scores can fill every quota while missing a minimum.
        if (
          (!feasible || own[0] > asIs.get(feasible)!) &&
          problem.constraints.every(({ min }, j) => own[j + 1] >= min) &&
          (!allowed ||
            allowed(build.map((worn, i) => setOf(i === s ? art : worn))))
        )
          feasible = art
        const ownColumn = ev.columnOf(art.setKey)
        if (heldColumn === ownColumn) byStats.set(art, own)
        else {
          const swapped = values.slice()
          if (ownColumn >= 0) swapped[ownColumn] = 0
          if (heldColumn >= 0) swapped[heldColumn]++
          byStats.set(art, ev.outs(restValues, swapped).slice())
        }
      }
      if (feasible) keep.add(feasible)
      take(topBy(candidates, count(KEEP_BY_STATS), (a) => statsScore(a)[0]))
      take(topBy(candidates, count(KEEP_AS_IS), (a) => asIs.get(a)!))
      const tradeOffs = (arts: readonly ICachedArtifact[], n: number) => {
        for (const i of requirements)
          take(
            paretoLayers(arts, count(n), (a) => [
              statsScore(a)[0],
              statsScore(a)[i],
            ])
          )
      }
      tradeOffs(candidates, KEEP_PER_REQUIREMENT)
      const { mains, sets } = groups[s]
      const held = ev.statsOf(heldSet ? { [heldSet]: 1 } : {})
      const plain = ev.outs(restValues, held).slice()
      for (const [main, pieces] of mains) {
        // (a main stat nothing reads changes nothing)
        const column = ev.columnOf(main)
        if (column < 0) continue
        const alone = held.slice()
        alone[column] = ev.valuesOf(pieces[0])[column]
        if (ev.outs(restValues, alone).every((v, k) => v === plain[k])) continue
        take(topBy(pieces, count(KEEP_PER_MAIN), (a) => statsScore(a)[0]))
        tradeOffs(pieces, KEEP_PER_MAIN_REQUIREMENT)
      }
      for (const setKey of worthSets) {
        const pieces = sets.get(setKey)
        if (!pieces) continue
        take(topBy(pieces, count(KEEP_PER_SET), (a) => statsScore(a)[0]))
        tradeOffs(pieces, KEEP_PER_SET_REQUIREMENT)
      }
    }
  }
  await around(best, 1)
  for (const build of others) await around(build, OTHER_BUILDS_SHARE)
  return problem.arts.filter((a) => keep.has(a))
}
