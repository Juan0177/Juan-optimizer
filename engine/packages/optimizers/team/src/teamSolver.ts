import { optimizerGpuSupported } from '@genshin-optimizer/gi/solver'
import { mergeTerms } from '@genshin-optimizer/gi/wr'
import type { FoundBuild } from './fastSearch'
import { fastSearch } from './fastSearch'
import { provenBest } from './proof'
import type { SearchProblem, SeedBuild } from './searchProblem'
import { answerOf } from './searchProblem'
import { SWEPT_BUILDS, SWEPT_BUILDS_BG, SWEPT_BUILDS_CPU } from './searchSizes'
import type { SolveMemo } from './solveMemo'
import {
  floorOf,
  remember,
  SOLVE_MEMO_SIZE,
  solveKey,
  solveMemo,
} from './solveMemo'
import { aboveSeed, narrowed, searchProblemOf } from './solvePrepare'
import type { TeamOptSolveInput, TeamOptSolver } from './solveTypes'
import { buildsOf } from './teamState'

type Answer = Awaited<ReturnType<TeamOptSolver>>

/** Of the work a proof may take: what one gets that nobody asked for, with a build to fall back on */
const LITTLE_EFFORT = 0.1

/** What the memo knows of a problem's best above `floor`: a build, none (`null`), or nothing */
function knownAbove(entry: ReturnType<SolveMemo['get']>, floor: number) {
  if (entry?.best) return entry.best.value >= floor ? entry.best : null
  return entry?.below !== undefined && entry.below <= floor ? null : undefined
}

/** Whether a search has too many builds to try them all (`searchSizes`) */
const tooMany = ({ arts, background }: TeamOptSolveInput) => {
  const most = background ? SWEPT_BUILDS_BG : SWEPT_BUILDS
  return buildsOf(arts) > (optimizerGpuSupported() ? most : SWEPT_BUILDS_CPU)
}

/** The problem in fewer operations: they take longer to find than a fast search takes with it as it is */
const merged = (problem: SearchProblem): SearchProblem => {
  const { objective, constraints } = problem
  const [damage, ...values] = mergeTerms([
    objective,
    ...constraints.map((c) => c.value),
  ])
  return {
    ...problem,
    objective: damage,
    constraints: constraints.map((c, i) => ({ ...c, value: values[i] })),
  }
}

/**
 * A run's searches of one member's builds: the best one, proven (`provenBest`). Where the proof gives
 * up: every build swept (`solveRaw`), or a careful fast search when there are too many. That search
 * alone where no proof is asked for, unless it had to leave builds untried.
 */
export function createTeamSolver(solveRaw: TeamOptSolver): TeamOptSolver {
  /**
   * The answer instead of a sweep: the careful fast search's best build, or the `seed` when it finds
   * none better (`null`: none at or above `floor`). `undefined` when it has no damage to follow, or
   * saw no build at all that meets the requirements: the sweep has the last word then.
   */
  const careful = async (
    problem: SearchProblem,
    floor: number,
    seed: SeedBuild | undefined
  ) => {
    const least = seed?.value ?? floor
    const found = await fastSearch(problem, least, true)
    if (!found) return undefined
    if (found.feasible && found.value >= least) return answerOf(found)
    if (seed) return answerOf(seed)
    return Number.isFinite(floor) ? null : undefined
  }

  return async (input): Promise<Answer> => {
    // several builds: not in the memo (it keeps a problem's top 1)
    if ((input.topN ?? 1) > 1)
      return solveRaw(tooMany(input) ? await narrowed(input) : input)
    const problem = searchProblemOf(input)
    const floor = floorOf(input)
    const above = (found: FoundBuild | undefined) =>
      found?.feasible && found.value >= floor ? found : undefined
    /** What a proof starts from */
    let start: FoundBuild | undefined
    if (input.unproven) {
      // (before the memo: it seldom knows, and making its key takes a fifth of the search's time)
      start = await fastSearch(problem, floor, true)
      if (start && !start.cutShort) {
        const best = above(start)
        if (best) return answerOf(best)
        if (start.impossible || Number.isFinite(floor)) return undefined
      }
    }
    // the same problem solved before (this run or an earlier one): its answer is known
    const key = solveKey(input)
    const known = knownAbove(solveMemo.get(key), floor)
    if (known !== undefined) return known ?? undefined
    const keep = (best: Answer | null) => {
      // (nothing above `floor`, nor above what an earlier search looked down to)
      const below = Math.min(solveMemo.get(key)?.below ?? floor, floor)
      remember(solveMemo, key, best ? { best } : { below }, SOLVE_MEMO_SIZE)
      return best ?? undefined
    }
    start ??= await fastSearch(problem, floor)
    if (start?.impossible) return keep(null)
    const seed = above(start)
    // (the best one tried, or the one that set the floor)
    const fallsBack =
      input.unproven && start && (seed || Number.isFinite(floor))
    const proven = await provenBest(
      merged(problem),
      floor,
      start,
      fallsBack ? LITTLE_EFFORT : 1
    )
    if (proven) return keep(proven.best ? answerOf(proven.best) : null)
    if (fallsBack) return seed && answerOf(seed)
    if (tooMany(input)) {
      const best = await careful(problem, floor, seed)
      if (best !== undefined) return keep(best)
    }
    // Every build is swept. The solver picks CPU or GPU itself: measured on Apple Silicon, starting
    // members on the CPU's branch and bound was slower than the GPU's sweep, even where the floor
    // pruned it well
    const found = await solveRaw(seed ? aboveSeed(input, floor, seed) : input)
    // (nothing above the seed's floor: the seed is the best, as its value was computed apart)
    return keep(found ?? (seed ? answerOf(seed) : null))
  }
}
