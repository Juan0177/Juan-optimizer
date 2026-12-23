import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { optimizerGpuSupported } from '@genshin-optimizer/gi/solver'
import { fastSearch } from './fastSearch'
import { provenBest } from './proof'
import type { SearchProblem, SeedBuild } from './searchProblem'
import { answerOf } from './searchProblem'
import {
  SWEPT_BUILDS,
  SWEPT_BUILDS_BG,
  SWEPT_BUILDS_CPU,
  teamOptDrafts,
} from './searchSizes'
import type { SolveMemo } from './solveMemo'
import {
  DRAFT_MEMO_SIZE,
  draftMemo,
  remember,
  SOLVE_MEMO_SIZE,
  solveKey,
  solveMemo,
} from './solveMemo'
import { aboveSeed, narrowed, searchProblemOf } from './solvePrepare'
import type { TeamOptSolveInput, TeamOptSolver } from './solveTypes'
import { buildsOf } from './teamState'

type Answer = Awaited<ReturnType<TeamOptSolver>>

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

/**
 * A run's searches of one member's builds: the best one, proven (`provenBest`), or while `drafting`
 * the fast search's answer when there are many. Where the proof gives up: every build swept
 * (`solveRaw`), or a careful fast search when there are too many.
 */
export function createTeamSolver(solveRaw: TeamOptSolver) {
  let isDrafting = false
  /** Whether a pool is large enough for its draft to be worth it */
  const drafts = (arts: readonly ICachedArtifact[]) =>
    buildsOf(arts) >=
    (optimizerGpuSupported()
      ? teamOptDrafts.fromBuilds
      : teamOptDrafts.fromBuildsCpu)

  /**
   * The fast search's best build above `input`'s floors (`undefined`: it found none). It looks a
   * little below them too: what comes close is remembered
   */
  const draft = async (input: TeamOptSolveInput) => {
    const { key, floor } = solveKey(input)
    for (const entry of [solveMemo.get(key), draftMemo.get(key)]) {
      const known = knownAbove(entry, floor)
      if (known !== undefined) return known ?? undefined
    }
    const least = Number.isFinite(floor)
      ? floor - Math.abs(floor) * teamOptDrafts.within
      : floor
    const found = await fastSearch(searchProblemOf(input), least)
    if (!found) return exact(input)
    const best = found.feasible && found.value >= least && answerOf(found)
    remember(
      draftMemo,
      key,
      best ? { best } : { below: least },
      DRAFT_MEMO_SIZE
    )
    return best && best.value >= floor ? best : undefined
  }

  /** A good build for a proof to start from: the draft already known, or a new one */
  const startOf = async (
    key: string,
    problem: SearchProblem,
    floor: number
  ): Promise<SeedBuild | undefined> => {
    const drafted = draftMemo.get(key)?.best
    if (!drafted) return fastSearch(problem, floor)
    const byId = new Map(problem.arts.map((art) => [art.id, art]))
    return {
      arts: drafted.artifactIds.map((id) => byId.get(id)!),
      value: drafted.value,
      feasible: true,
    }
  }

  /**
   * The answer without a proof or a sweep: the careful fast search's best build, or the `seed` when
   * it finds none better (`null`: none at or above `floor`). `undefined` when it has no damage to
   * follow, or saw no build at all that meets the requirements: the sweep has the last word then.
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

  const exact = async (input: TeamOptSolveInput): Promise<Answer> => {
    // several builds: not in the memo (it keeps a problem's top 1)
    if ((input.topN ?? 1) > 1)
      return solveRaw(tooMany(input) ? await narrowed(input) : input)
    // the same problem solved before (this run or an earlier one): its answer is known
    const { key, floor } = solveKey(input)
    const known = knownAbove(solveMemo.get(key), floor)
    if (known !== undefined) return known ?? undefined
    const keep = (best: Answer | null) => {
      // (nothing above `floor`, nor above what an earlier search looked down to)
      const below = Math.min(solveMemo.get(key)?.below ?? floor, floor)
      remember(solveMemo, key, best ? { best } : { below }, SOLVE_MEMO_SIZE)
      return best ?? undefined
    }
    const problem = searchProblemOf(input)
    const start = await startOf(key, problem, floor)
    const proven = await provenBest(problem, floor, start)
    if (proven) return keep(proven.best ? answerOf(proven.best) : null)
    const seed = start?.feasible && start.value >= floor ? start : undefined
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

  const solve = (input: TeamOptSolveInput): Promise<Answer> =>
    isDrafting && (input.topN ?? 1) === 1 && drafts(input.arts)
      ? draft(input)
      : exact(input)
  /** Runs `work` with drafts for its searches */
  const drafting = async <T>(work: () => Promise<T>): Promise<T> => {
    isDrafting = true
    try {
      return await work()
    } finally {
      isDrafting = false
    }
  }
  return { solve, drafting, drafts, isDrafting: () => isDrafting }
}
