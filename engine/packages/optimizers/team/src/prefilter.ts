import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { yieldTask } from '@genshin-optimizer/gi/solver'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import { forEachNodes, precompute } from '@genshin-optimizer/gi/wr'

/** One member's search, as the pre-filter reads it */
export interface PrefilterProblem {
  arts: readonly ICachedArtifact[]
  objective: OptNode
  /** The requirements a build must meet (not floors on the objective) */
  constraints: readonly { value: OptNode; min: number }[]
  /** An artifact's stats as the solver sees them */
  values: (art: ICachedArtifact) => Record<string, number>
  /** Whether a build keeps to the member's set rules */
  allowed?: (arts: readonly ICachedArtifact[]) => boolean
}

/** A build found by climbing: one artifact per slot that has any */
export interface SeedBuild {
  arts: ICachedArtifact[]
  value: number
  /** Meets every requirement and the set rules */
  feasible: boolean
}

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
/** Sets climbed from (their pieces in every slot first) */
const SET_STARTS = 3
/** Around the other builds climbed to, this share of each count */
const OTHER_BUILDS_SHARE = 0.4
const MAX_PASSES = 4
/** The page thread is given back after this long (ms) */
const SLICE_MS = 12

type Values = Record<string, number>
interface Scored {
  value: number
  /** How far the build is from its requirements and set rules (0: meets them) */
  miss: number
  outs: number[]
}

/** Gives the page thread back once a slice of work has run (workers are already off-thread). */
function pacer() {
  if (typeof document === 'undefined') return () => Promise.resolve()
  let since = performance.now()
  return async () => {
    if (performance.now() - since < SLICE_MS) return
    await yieldTask()
    since = performance.now()
  }
}
type Pace = ReturnType<typeof pacer>

const better = (a: Scored, b: Scored) =>
  a.miss < b.miss - 1e-12 || (a.miss <= b.miss + 1e-12 && a.value > b.value)

function addInto(target: Values, values: Values) {
  for (const key in values) target[key] = (target[key] ?? 0) + values[key]
}

/** Evaluates builds of `problem` (a slot's candidate against the rest of a build) */
function evaluator(problem: PrefilterProblem) {
  const compute = precompute(
    [problem.objective, ...problem.constraints.map((c) => c.value)],
    {},
    (r) => r.path[1],
    2
  )
  const cache = new Map<ICachedArtifact, Values>()
  const valuesOf = (art: ICachedArtifact | undefined): Values => {
    if (!art) return {}
    let v = cache.get(art)
    if (!v) cache.set(art, (v = problem.values(art)))
    return v
  }
  const rest = (build: (ICachedArtifact | undefined)[], skip: number) => {
    const sum: Values = {}
    build.forEach((art, i) => {
      if (i !== skip && art) addInto(sum, valuesOf(art))
    })
    return sum
  }
  const score = (
    restValues: Values,
    art: ICachedArtifact | undefined,
    build: (ICachedArtifact | undefined)[]
  ): Scored => {
    const outs = compute([{ values: restValues }, { values: valuesOf(art) }])
    let miss = 0
    problem.constraints.forEach(({ min }, i) => {
      const reached = outs[i + 1]
      // (a value that is no number reaches nothing of it)
      if (!(reached >= min))
        miss += Number.isNaN(reached)
          ? 1
          : (min - reached) / Math.max(Math.abs(min), 1)
    })
    if (
      problem.allowed &&
      !problem.allowed(build.filter((a): a is ICachedArtifact => !!a))
    )
      miss += 1000
    return { value: outs[0], miss, outs }
  }
  const outs = (restValues: Values, values: Values) =>
    compute([{ values: restValues }, { values }])
  return { rest, score, outs, valuesOf }
}

function readKeys(nodes: OptNode[]): Set<string> {
  const keys = new Set<string>()
  forEachNodes(
    nodes,
    () => {},
    (f) => {
      if (f.operation === 'read' && f.path[0] === 'dyn' && f.path[1])
        keys.add(f.path[1])
    }
  )
  return keys
}

/**
 * The best build reached by changing one slot at a time from `start`, the change that helps most
 * first, until none helps (or `maxPasses` rounds)
 */
async function climb(
  bySlot: ICachedArtifact[][],
  start: (ICachedArtifact | undefined)[],
  ev: ReturnType<typeof evaluator>,
  pace: Pace,
  maxPasses = MAX_PASSES
) {
  const build = [...start]
  let current = ev.score(ev.rest(build, -1), undefined, build)
  for (let pass = 0; pass < maxPasses; pass++) {
    let moved = false
    for (const [s, candidates] of bySlot.entries()) {
      await pace()
      if (!candidates.length) continue
      const restValues = ev.rest(build, s)
      const kept = build[s]
      let chosen = kept
      for (const [i, art] of candidates.entries()) {
        if (i && i % 32 === 0) await pace()
        if (art === kept) continue
        build[s] = art
        const scored = ev.score(restValues, art, build)
        if (better(scored, current)) {
          current = scored
          chosen = art
          moved = true
        }
      }
      build[s] = chosen
    }
    if (!moved) break
  }
  return { build, scored: current }
}

/** Climbs from a greedy start and from the best sets' pieces; the best builds reached */
async function climbs(
  problem: PrefilterProblem,
  ev: ReturnType<typeof evaluator>,
  pace: Pace,
  opts?: {
    setStarts?: number
    maxPasses?: number
    onlyReferencedSets?: boolean
  }
) {
  const maxPasses = opts?.maxPasses ?? MAX_PASSES
  const setStarts = opts?.setStarts ?? SET_STARTS
  const bySlot = allArtifactSlotKeys.map((slot) =>
    problem.arts.filter((a) => a.slotKey === slot)
  )
  const greedy: (ICachedArtifact | undefined)[] = bySlot.map(() => undefined)
  for (const [s, candidates] of bySlot.entries()) {
    await pace()
    const restValues = ev.rest(greedy, s)
    let best: { art: ICachedArtifact; scored: Scored } | undefined
    for (const [i, art] of candidates.entries()) {
      if (i && i % 32 === 0) await pace()
      greedy[s] = art
      const scored = ev.score(restValues, art, greedy)
      if (!best || better(scored, best.scored)) best = { art, scored }
    }
    greedy[s] = best?.art
  }
  const general = await climb(bySlot, greedy, ev, pace, maxPasses)

  // Group artifacts by set and slot once so sets with fewer than 4 slots are skipped without
  // evaluating any candidate pieces.
  const bySet = new Map<string, ICachedArtifact[][]>()
  for (const [s, candidates] of bySlot.entries()) {
    for (const art of candidates) {
      let slots = bySet.get(art.setKey)
      if (!slots) {
        slots = allArtifactSlotKeys.map(() => [])
        bySet.set(art.setKey, slots)
      }
      slots[s].push(art)
    }
  }
  const referenced =
    opts?.onlyReferencedSets && general.scored.miss === 0
      ? readKeys([
          problem.objective,
          ...problem.constraints.map((c) => c.value),
        ])
      : undefined
  // each set with pieces in at least 4 slots: its best piece per slot, in the general build
  const starts: {
    setKey: string
    start: (ICachedArtifact | undefined)[]
    scored: Scored
  }[] = []
  for (const [setKey, slotPieces] of bySet) {
    if (referenced && !referenced.has(setKey)) continue
    let slotCount = 0
    for (const pieces of slotPieces) if (pieces.length) slotCount++
    if (slotCount < 4) continue
    const start = [...general.build]
    for (const [s, pieces] of slotPieces.entries()) {
      await pace()
      if (!pieces.length) continue
      const restValues = ev.rest(start, s)
      let best: { art: ICachedArtifact; scored: Scored } | undefined
      for (const [i, art] of pieces.entries()) {
        if (i && i % 32 === 0) await pace()
        start[s] = art
        const scored = ev.score(restValues, art, start)
        if (!best || better(scored, best.scored)) best = { art, scored }
      }
      start[s] = best!.art
    }
    starts.push({
      setKey,
      start,
      scored: ev.score(ev.rest(start, -1), undefined, start),
    })
  }
  // (starts no better than each other keep their order)
  starts.sort((a, b) =>
    better(a.scored, b.scored) ? -1 : better(b.scored, a.scored) ? 1 : 0
  )
  const perSet: ({ setKey: string } & Awaited<ReturnType<typeof climb>>)[] = []
  for (const { setKey, start } of starts.slice(0, setStarts))
    perSet.push({
      setKey,
      ...(await climb(bySlot, start, ev, pace, maxPasses)),
    })
  return { bySlot, general, perSet }
}

function toSeed({
  build,
  scored,
}: {
  build: (ICachedArtifact | undefined)[]
  scored: Scored
}): SeedBuild {
  return {
    arts: build.filter((a): a is ICachedArtifact => !!a),
    value: scored.value,
    feasible: scored.miss === 0,
  }
}

/**
 * What `problem` reaches from each of `starts` (builds in slot order) by changing one slot at a
 * time: a quick estimate of what it is worth near a known build (the problem compiled once)
 */
export async function climbsFrom(
  problem: PrefilterProblem,
  starts: readonly (readonly (ICachedArtifact | undefined)[])[]
): Promise<SeedBuild[]> {
  const bySlot = allArtifactSlotKeys.map((slot) =>
    problem.arts.filter((a) => a.slotKey === slot)
  )
  const ev = evaluator(problem)
  return Promise.all(
    starts.map(async (start) =>
      toSeed(await climb(bySlot, [...start], ev, pacer()))
    )
  )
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
 * Fast seed climb for huge GPU searches: climbs from the greedy start and the top referenced
 * 4-piece set (2 passes) to establish a tight lower bound near the optimum without full 3-set
 * prefilter cost. Used only as an exact-search pruning floor, never to drop artifacts.
 */
export async function fastSeedBuild(
  problem: PrefilterProblem
): Promise<SeedBuild | undefined> {
  if (!problem.arts.length) return undefined
  const ev = evaluator(problem)
  const { general, perSet } = await climbs(problem, ev, pacer(), {
    setStarts: 1,
    maxPasses: 2,
    onlyReferencedSets: true,
  })
  const best = [general, ...perSet].reduce((a, b) =>
    better(b.scored, a.scored) ? b : a
  )
  return toSeed(best)
}

/**
 * A good build of `problem` found fast: climbs from a greedy start and from the best sets. Its
 * value is a floor an exact search can start from (`feasible`: it meets every requirement).
 */
export async function seedBuild(
  problem: PrefilterProblem
): Promise<SeedBuild | undefined> {
  if (!problem.arts.length) return undefined
  const ev = evaluator(problem)
  const { general, perSet } = await climbs(problem, ev, pacer())
  const best = [general, ...perSet].reduce((a, b) =>
    better(b.scored, a.scored) ? b : a
  )
  return toSeed(best)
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
 * Quick search: the artifacts that can matter, per slot, around each build climbed to (the best
 * one counts most). The best by their stats (their set held as the build's), the best as they
 * are, the best pieces of each set whose bonuses are worth something, and for each requirement the
 * best trade-offs between it and damage. A slot with few artifacts keeps all. The exact search
 * over them rarely misses the best build of the whole pool, and then by little.
 */
export async function quickPool(problem: PrefilterProblem): Promise<{
  arts: ICachedArtifact[]
  seed: SeedBuild | undefined
  /** The pool with the artifacts that can matter around `build` too, if that adds any */
  refine: (
    build: readonly ICachedArtifact[]
  ) => Promise<ICachedArtifact[] | undefined>
}> {
  if (!problem.arts.length)
    return { arts: [], seed: undefined, refine: async () => undefined }
  const ev = evaluator(problem)
  const pace = pacer()
  const { bySlot, general, perSet } = await climbs(problem, ev, pace)
  const best = [general, ...perSet].reduce((a, b) =>
    better(b.scored, a.scored) ? b : a
  )
  const others = [general, ...perSet].filter(
    (c, i, all) =>
      c !== best &&
      all.findIndex((d) => d.build.every((a, s) => a === c.build[s])) === i
  )
  const keep = new Set<ICachedArtifact>()
  for (const { build } of [best, ...others])
    for (const art of build) if (art) keep.add(art)

  // what each set's 2- or 4-piece bonus is worth, on the best build's stats without any set
  const statsOnly: Values = {}
  const setKeys = new Set(problem.arts.map((a) => a.setKey as string))
  for (const [key, value] of Object.entries(ev.rest(best.build, -1)))
    if (!setKeys.has(key)) statsOnly[key] = value
  // (a bonus is worth it for the damage it adds, or for what it gives a requirement: a 2-piece
  // Energy Recharge set adds no damage, but frees the rolls the requirement takes)
  const [base, ...baseReached] = ev.outs(statsOnly, {})
  const referenced = readKeys([
    problem.objective,
    ...problem.constraints.map((c) => c.value),
  ])
  const worthSets = [...setKeys].filter(
    (setKey) =>
      referenced.has(setKey) &&
      [2, 4].some((n) => {
        const [value, ...reached] = ev.outs(statsOnly, { [setKey]: n })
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
      const byStats = new Map<ICachedArtifact, number[]>()
      const statsScore = (art: ICachedArtifact) => byStats.get(art)!
      const take = (arts: readonly ICachedArtifact[]) =>
        arts.forEach((a) => keep.add(a))
      const asIs = new Map<ICachedArtifact, number>()
      let feasible: ICachedArtifact | undefined
      for (const [i, art] of candidates.entries()) {
        if (i && i % 32 === 0) await pace()
        const values = ev.valuesOf(art)
        const own = ev.outs(restValues, values)
        asIs.set(art, own[0])
        // Higher raw scores can fill every quota while missing a minimum.
        if (
          (!feasible || own[0] > asIs.get(feasible)!) &&
          problem.constraints.every(({ min }, j) => own[j + 1] >= min) &&
          (!problem.allowed ||
            problem.allowed(
              build
                .filter((a, i): a is ICachedArtifact => i !== s && !!a)
                .concat(art)
            ))
        )
          feasible = art
        if (
          heldSet === art.setKey ||
          (!referenced.has(art.setKey) &&
            (!heldSet || !referenced.has(heldSet)))
        ) {
          byStats.set(art, own)
        } else {
          const swapped = { ...values }
          delete swapped[art.setKey]
          if (heldSet) swapped[heldSet] = (swapped[heldSet] ?? 0) + 1
          byStats.set(art, ev.outs(restValues, swapped))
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
      const plain = ev.outs(restValues, heldSet ? { [heldSet]: 1 } : {})
      for (const [main, pieces] of mains) {
        const alone = ev.outs(restValues, {
          ...(heldSet ? { [heldSet]: 1 } : {}),
          [main]: ev.valuesOf(pieces[0])[main] ?? 0,
        })
        if (alone.every((v, k) => v === plain[k])) continue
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
  await around(best.build, 1)
  for (const { build } of others) await around(build, OTHER_BUILDS_SHARE)
  return {
    arts: problem.arts.filter((a) => keep.has(a)),
    seed: toSeed(best),
    refine: async (found) => {
      const size = keep.size
      const picked = allArtifactSlotKeys.map((slot) =>
        found.find((a) => a.slotKey === slot)
      )
      if (picked.every((a, s) => a === best.build[s])) return undefined
      await around(picked, 1)
      return keep.size > size
        ? problem.arts.filter((a) => keep.has(a))
        : undefined
    },
  }
}
