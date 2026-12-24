// juanlab: find the best teams, how long a search's runs take and whether another still fits
import { ESTIMATE_SHARE, MEASURED, SEARCH_BUDGET_SECONDS } from './searchSizes'

export type Stage = 'estimate' | 'full'

/** The runs an expected time looks back on: the longest of them, as runs may get slower */
const RECENT = 3

const mean = (xs: readonly number[]) =>
  xs.reduce((a, b) => a + b, 0) / xs.length

/** `now`: milliseconds. The clock starts here */
export function createSearchClock(now: () => number) {
  const start = now()
  const elapsed = () => (now() - start) / 1000
  const taken: Record<Stage, number[]> = { estimate: [], full: [] }
  /** This machine's mean seconds per run; until it has made one, the reference's at its pace */
  const seconds = (stage: Stage): number =>
    taken[stage].length
      ? mean(taken[stage])
      : stage === 'full' && taken.estimate.length
        ? (MEASURED.full * mean(taken.estimate)) / MEASURED.estimate
        : MEASURED[stage]
  const expected = (stage: Stage) =>
    Math.max(seconds(stage), ...taken[stage].slice(-RECENT))
  return {
    seconds,
    runs: (stage: Stage) => taken[stage].length,
    /** Notes a run's time, from here to the call of what it gives */
    run(stage: Stage) {
      const from = elapsed()
      return () => {
        taken[stage].push(elapsed() - from)
      }
    },
    /** Whether another run ends within the budget (the short ones: within their share of it) */
    fits: (stage: Stage, whole = stage === 'full') =>
      elapsed() + expected(stage) <=
      SEARCH_BUDGET_SECONDS * (whole ? 1 : ESTIMATE_SHARE),
  }
}
