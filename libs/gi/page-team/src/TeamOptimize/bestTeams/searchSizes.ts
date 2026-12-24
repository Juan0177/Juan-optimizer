/** juanlab: how many teams a search of the best teams tries, and how each of its KQM runs is made */

/** What a search may take in all: `searchSizes` only plans for it, the search itself keeps to it */
export const SEARCH_BUDGET_SECONDS = 300
/** The part of it for the short runs */
export const ESTIMATE_SHARE = 0.5
export const CANDIDATES_MAX = 40
/** Estimated whatever the time: the open team and 5 more */
const CANDIDATES_MIN = 6
export const FINALISTS_MAX = 10
/** The top 3: their full runs are made whatever the time */
export const FINALISTS_MIN = 3
/**
 * The least of its full run an estimate with TC members was seen to read (0.975 with two, 0.9026
 * with three): over this, it is the most the team can be expected to do
 */
export const ESTIMATE_LOW = 0.9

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
 * How many teams get a short run and how many of them a full one, for runs of these seconds, with
 * this much spent (seconds, short runs made): the short ones within their share, and leaving the
 * time of three full runs. Slow runs still get the least of each, which can take longer than
 * `SEARCH_BUDGET_SECONDS`. The full ones are what usually fits: the search makes as many as may
 * reach its top 3
 */
export function searchSizes(
  run: { estimate: number; full: number },
  spent = { elapsed: 0, candidates: 0 }
): { candidates: number; finalists: number } {
  const estimates =
    Math.min(
      SEARCH_BUDGET_SECONDS * ESTIMATE_SHARE,
      SEARCH_BUDGET_SECONDS - FINALISTS_MIN * run.full
    ) - spent.elapsed
  const candidates = clamp(
    spent.candidates + Math.max(0, Math.floor(estimates / run.estimate)),
    CANDIDATES_MIN,
    CANDIDATES_MAX
  )
  const left =
    SEARCH_BUDGET_SECONDS -
    spent.elapsed -
    (candidates - spent.candidates) * run.estimate
  return {
    candidates,
    finalists: clamp(Math.floor(left / run.full), FINALISTS_MIN, FINALISTS_MAX),
  }
}
