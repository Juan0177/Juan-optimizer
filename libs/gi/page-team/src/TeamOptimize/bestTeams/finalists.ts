// juanlab: find the best teams, which team gets the next full run
import type { BestTeamRow } from './searchRows'
import { byRank } from './searchRows'
import { ESTIMATE_LOW, FINALISTS_MIN } from './searchSizes'

type Standing<C> = [candidate: C, row: BestTeamRow]

const isShort = (row: BestTeamRow) => row.erShort.length > 0
const tcCount = (row: BestTeamRow) =>
  Object.values(row.sources).filter((s) => s?.kind === 'tc').length
/** The most its full run can be expected to give */
const atMost = (row: BestTeamRow) => row.dps / (ESTIMATE_LOW[tcCount(row)] ?? 1)

/** The team whose full run times this machine's: the best estimate not short of Energy Recharge */
export const firstFull = <C>(rows: Iterable<Standing<C>>) =>
  [...rows]
    .sort(([, a], [, b]) => byRank(a, b))
    .find(([, row]) => row.stage === 'estimate' && !isShort(row))

/**
 * The team to run in full next, from the rows so far: the best estimates until there are three full
 * rows; the open team, to compare with; those that may still reach the third (an estimate reads
 * low, `ESTIMATE_LOW`); at last the best one short of Energy Recharge, once (`shortSeen`), as a full
 * run may find it the build that is not. `needed`: whatever the time. `close`: the estimates that may
 * reach the top 3 (all of them, while it is not there)
 */
export function nextFull<C>(
  rows: Iterable<Standing<C>>,
  isOpen: (candidate: C) => boolean,
  shortSeen: boolean
): { next?: Standing<C>; needed: boolean; close: number } {
  const ranked = [...rows].sort(([, a], [, b]) => byRank(a, b))
  const estimates = ranked.filter(([, row]) => row.stage === 'estimate')
  const third = ranked.filter(([, row]) => row.stage === 'full')[
    FINALISTS_MIN - 1
  ]?.[1]
  const close = estimates.filter(
    ([, row]) =>
      !third ||
      (isShort(row) === isShort(third)
        ? atMost(row) >= third.dps
        : isShort(third))
  )
  const next = third
    ? (estimates.find(([c]) => isOpen(c)) ??
      close[0] ??
      (shortSeen
        ? undefined
        : estimates.find(([, row]) => isShort(row) && tcCount(row))))
    : estimates[0]
  return { next, needed: !third, close: close.length }
}
