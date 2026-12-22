import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { optimizerGpuSupported } from '@genshin-optimizer/gi/solver'
import { fastSearch } from './fastSearch'
import { provenBest } from './proof'
import type { SearchProblem, SeedBuild } from './searchProblem'
import { answerOf } from './searchProblem'
import {
  QUICK_FROM_BUILDS,
  QUICK_FROM_BUILDS_BG,
  QUICK_FROM_BUILDS_CPU,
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

/**
 * A run's searches of one member's builds: the best one, proven (`provenBest`), or while `drafting`
 * the fast search's answer when there are many. Where the proof gives up: every build swept
 * (`solveRaw`), or for Quick a careful fast search.
 */
export function createTeamSolver(solveRaw: TeamOptSolver, quickRun: boolean) {
  let isDrafting = false
  /** Whether a pool is large enough for its draft to be worth it */
  const drafts = (arts: readonly ICachedArtifact[]) =>
    buildsOf(arts) >=
    (optimizerGpuSupported()
      ? teamOptDrafts.fromBuilds
      : teamOptDrafts.fromBuildsCpu)

  /**
   * The fast search's best build above `input`'s floors (`undefined`: it found none), whatever is
   * a little below them too: `within` of the floor
   */
  const draft = async (input: TeamOptSolveInput, within = 0) => {
    const { key, floor } = solveKey(input)
    const under = (share: number) =>
      Number.isFinite(floor) ? floor - Math.abs(floor) * share : floor
    const least = under(Math.max(within, teamOptDrafts.within))
    const wanted = under(within)
    for (const entry of [
      solveMemo.get(key),
      solveMemo.get(`${key}|quick`),
      draftMemo.get(key),
    ]) {
      const known = knownAbove(entry, wanted)
      if (known !== undefined) return known ?? undefined
    }
    const found = await fastSearch(searchProblemOf(input), least)
    if (!found) return exact(input)
    const best = found.feasible && found.value >= least && answerOf(found)
    remember(
      draftMemo,
      key,
      best ? { best } : { below: least },
      DRAFT_MEMO_SIZE
    )
    return best && best.value >= wanted ? best : undefined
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
   * Quick's answer without a proof: the careful fast search's best build at or above `floor`
   * (`null`: none), never below a draft already known. `undefined` when it has no damage to follow,
   * or saw no build at all that meets the requirements: the exact search has the last word then.
   */
  const careful = async (
    input: TeamOptSolveInput,
    key: string,
    floor: number
  ) => {
    const drafted = draftMemo.get(key)?.best
    const least = Math.max(floor, drafted?.value ?? floor)
    const found = await fastSearch(searchProblemOf(input), least, true)
    if (!found) return undefined
    const best =
      found.feasible && found.value >= least ? answerOf(found) : drafted
    if (best && best.value >= floor) return best
    return Number.isFinite(floor) ? null : undefined
  }

  /** `quick`: Quick or not, whatever the run's search (a preview's own search) */
  const exact = async (
    input: TeamOptSolveInput,
    quick = quickRun
  ): Promise<Answer> => {
    // several builds: not in the memo (it keeps a problem's top 1)
    if ((input.topN ?? 1) > 1) {
      const limit = optimizerGpuSupported()
        ? input.background
          ? QUICK_FROM_BUILDS_BG
          : QUICK_FROM_BUILDS
        : QUICK_FROM_BUILDS_CPU
      return solveRaw(
        quick && buildsOf(input.arts) > limit ? await narrowed(input) : input
      )
    }
    // the same problem solved before (this run or an earlier one): its answer is known.
    // An exact (full) memo entry is also valid for a quick lookup.
    const { key, floor } = solveKey(input)
    const quickKey = `${key}|quick`
    for (const k of quick ? [key, quickKey] : [key]) {
      const known = knownAbove(solveMemo.get(k), floor)
      if (known !== undefined) return known ?? undefined
    }
    const keep = (k: string, best: Answer | null) => {
      // (nothing above `floor`, nor above what an earlier search looked down to)
      const below = Math.min(solveMemo.get(k)?.below ?? floor, floor)
      remember(solveMemo, k, best ? { best } : { below }, SOLVE_MEMO_SIZE)
      return best ?? undefined
    }
    const problem = searchProblemOf(input)
    const start = await startOf(key, problem, floor)
    const proven = await provenBest(problem, floor, start)
    if (proven) return keep(key, proven.best ? answerOf(proven.best) : null)
    if (quick && drafts(input.arts)) {
      const best = await careful(input, key, floor)
      if (best !== undefined) return keep(quickKey, best)
    }
    // Every build is swept. The solver picks CPU or GPU itself: measured on Apple Silicon, starting
    // members on the CPU's branch and bound was slower than the GPU's sweep, even where the floor
    // pruned it well
    const seed = start?.feasible && start.value >= floor ? start : undefined
    const found = await solveRaw(seed ? aboveSeed(input, floor, seed) : input)
    // (nothing above the seed's floor: the seed is the best, as its value was computed apart)
    return keep(key, found ?? (seed ? answerOf(seed) : null))
  }

  const solve = (input: TeamOptSolveInput, quick?: boolean): Promise<Answer> =>
    isDrafting && (input.topN ?? 1) === 1 && drafts(input.arts)
      ? draft(input)
      : exact(input, quick)
  /** Runs `work` with drafts for its searches */
  const drafting = async <T>(work: () => Promise<T>): Promise<T> => {
    isDrafting = true
    try {
      return await work()
    } finally {
      isDrafting = false
    }
  }
  return { solve, draft, drafting, drafts, isDrafting: () => isDrafting }
}
