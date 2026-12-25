// juanlab: find the best teams, how long a search's runs take and whether another still fits
import {
  FULL_OVER_ESTIMATE,
  MEASURED,
  OVERRUN_SECONDS,
  SEARCH_BUDGET_SECONDS,
  searchSizes,
} from './searchSizes'

export type Stage = 'estimate' | 'full'

/** The runs an expected time looks back on, as runs may get slower */
const RECENT = 3

const mean = (xs: readonly number[]) =>
  xs.reduce((a, b) => a + b, 0) / xs.length

const median = (xs: readonly number[]) => {
  const sorted = [...xs].sort((a, b) => a - b)
  const half = sorted.length / 2
  // (of two in the middle, their mean)
  return mean(sorted.slice(Math.ceil(half) - 1, Math.floor(half) + 1))
}

/**
 * `now`: milliseconds. The clock starts here. `budget`: what `fits` keeps to (`sizes` plans for
 * `SEARCH_BUDGET_SECONDS` whatever it is)
 */
export function createSearchClock(
  now: () => number,
  budget: { seconds: number; overrun: number } = {
    seconds: SEARCH_BUDGET_SECONDS,
    overrun: OVERRUN_SECONDS,
  }
) {
  const start = now()
  /** Seconds since the start */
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
    elapsed,
    expected,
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
    /**
     * Whether to start another full run: one of the usual time ends within the budget, one as long as
     * the longest of late not far over it
     */
    fits() {
      const last = taken.full.slice(-RECENT)
      const runs = last.length ? last : [expected('full')]
      return (
        elapsed() + median(runs) <= budget.seconds &&
        elapsed() + Math.max(...runs) <= budget.overrun
      )
    },
  }
}
