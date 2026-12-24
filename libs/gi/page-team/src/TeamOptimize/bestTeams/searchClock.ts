// juanlab: find the best teams, how long a search's runs take and whether another still fits
import {
  FULL_OVER_ESTIMATE,
  MEASURED,
  SEARCH_BUDGET_SECONDS,
  searchSizes,
} from './searchSizes'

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
  /** Seconds the next run may take; until this machine has made one, the reference's (a full
   * one: so many of its estimates) */
  const expected = (stage: Stage): number =>
    taken[stage].length
      ? Math.max(mean(taken[stage]), ...taken[stage].slice(-RECENT))
      : stage === 'full'
        ? FULL_OVER_ESTIMATE *
          (taken.estimate.length ? mean(taken.estimate) : MEASURED.estimate)
        : MEASURED.estimate
  return {
    /** Notes a run's time, from here to the call of what it gives */
    run(stage: Stage) {
      const from = elapsed()
      return () => {
        taken[stage].push(elapsed() - from)
      }
    },
    /** What the time left is for, after this many short runs (`searchSizes`) */
    sizes: (candidates: number) =>
      searchSizes(
        { estimate: expected('estimate'), full: expected('full') },
        {
          elapsed: elapsed(),
          candidates,
          fulls: taken.full.length,
          inFull: taken.full.reduce((a, b) => a + b, 0),
        }
      ),
    /** Whether another full run ends within the budget */
    fits: () => elapsed() + expected('full') <= SEARCH_BUDGET_SECONDS,
  }
}
