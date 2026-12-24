// juanlab: find the best teams, which of a search's rows are shown
import type { BestTeamRow } from './searchRows'
import { TOP } from './searchSizes'

/**
 * The first full runs with their places, then the open team when it is not one of them: without a
 * place, as teams with only an estimate may lie between. Estimates are never shown: they are not
 * comparable with full runs
 */
export const shownRows = (
  rows: readonly BestTeamRow[]
): { row: BestTeamRow; place?: number }[] =>
  rows
    .filter((r) => r.stage === 'full')
    .flatMap((row, i) =>
      i < TOP ? [{ row, place: i + 1 }] : row.current ? [{ row }] : []
    )
