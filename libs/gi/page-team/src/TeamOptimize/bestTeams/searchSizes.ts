/** juanlab: how many teams a search of the best teams tries, and how each of its KQM runs is made */

/** What a search may take in all: `searchSizes` only plans for it, the search itself keeps to it */
export const SEARCH_BUDGET_SECONDS = 300
/** Where a full run after the top 3 may take it, should it last as long as the longest of late */
export const OVERRUN_SECONDS = 330
/** The part of it for the short runs */
export const ESTIMATE_SHARE = 0.5
export const CANDIDATES_MAX = 40
/** Estimated whatever the time: the open team and 5 more */
export const CANDIDATES_MIN = 6
/** With time for fewer than this, the ready rotations go first (`tryingOrder`) */
export const SHORT_PLAN = 20
export const FINALISTS_MAX = 10
/** The top 3: their full runs are made whatever the time */
export const FINALISTS_MIN = 3
/**
 * How low an estimate may read against its full run, by the team's TC members (none: exact): over
 * this, it is the most the team can be expected to do. From a handful of teams seen so far:
 * re-measure with the timing tool (`ownMembersTiming.tool.test.ts`)
 */
export const ESTIMATE_LOW: Readonly<Record<number, number>> = {
  1: 0.97,
  2: 0.93,
  3: 0.88,
  4: 0.78,
}
/** How many times its estimate's a full run is taken to last, until the search has timed one */
export const FULL_OVER_ESTIMATE = 6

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
 * this much spent (seconds, of them `inFull` on full runs; runs made): the short ones within their
 * share (full runs do not count in it), and leaving the time of the top 3's full runs not made yet.
 * Slow runs still get the least of each, which can take longer than `SEARCH_BUDGET_SECONDS`. The
 * full ones are what usually fits: the search makes as many as may reach its top 3. The early full
 * run may turn out not to be of the top 3, as this takes it to be: that costs one full run over the
 * budget at most
 */
export function searchSizes(
  run: { estimate: number; full: number },
  spent = { elapsed: 0, candidates: 0, fulls: 0, inFull: 0 }
): { candidates: number; finalists: number } {
  const estimates =
    Math.min(
      SEARCH_BUDGET_SECONDS * ESTIMATE_SHARE + spent.inFull,
      SEARCH_BUDGET_SECONDS -
        Math.max(0, FINALISTS_MIN - spent.fulls) * run.full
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
