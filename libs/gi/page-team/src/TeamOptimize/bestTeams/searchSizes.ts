/** juanlab: how many teams a search of the best teams tries, and how each of its KQM runs is made */

/** What a search may take in all: `searchSizes` only plans for it, the search itself keeps to it */
export const SEARCH_BUDGET_SECONDS = 300
/** The part of it for the short runs */
export const ESTIMATE_SHARE = 0.5
export const CANDIDATES_MAX = 40
const CANDIDATES_MIN = 12
export const FINALISTS_MAX = 10
export const FINALISTS_MIN = 3

/**
 * The run profiles of the two stages (spread into `optimizeTeamKqm`'s arguments). The engine's
 * `ownMembersTiming.tool.test.ts` times a copy of them: change both
 */
export const ESTIMATE_RUN = {
  maxRounds: 1,
  skipRankings: true,
  keepWorkers: true,
} as const
export const FULL_RUN = { keepWorkers: true } as const

/**
 * Mean seconds per run on the reference machine, until a search measures its own
 * (`ownMembersTiming.tool.test.ts`, three members with a TC build). The estimate's is over runs
 * from nothing (3.15 s) and runs from TC builds found before (2.03 s)
 */
export const MEASURED = { estimate: 2.6, full: 10.4 }

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

/**
 * How many teams get a short run and how many of them a full one, for runs of these seconds. Slow
 * runs still get the least of each, which can take longer than `SEARCH_BUDGET_SECONDS`: the search
 * enforces the budget, starting no new run past it but the full ones its top 3 needs
 */
export function searchSizes(
  estimateSeconds: number,
  fullSeconds: number
): { candidates: number; finalists: number } {
  const candidates = clamp(
    Math.floor((SEARCH_BUDGET_SECONDS * ESTIMATE_SHARE) / estimateSeconds),
    CANDIDATES_MIN,
    CANDIDATES_MAX
  )
  const left = SEARCH_BUDGET_SECONDS - candidates * estimateSeconds
  return {
    candidates,
    finalists: clamp(
      Math.floor(left / fullSeconds),
      FINALISTS_MIN,
      FINALISTS_MAX
    ),
  }
}
