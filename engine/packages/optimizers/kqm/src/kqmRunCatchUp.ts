import { isFavonius } from '@genshin-optimizer/engine/energy'
import { allSubstatKeys, type CharacterKey } from '@genshin-optimizer/gi/consts'
import { DEFICIT_TOL, scoreOf } from '@genshin-optimizer/gi/solver'
import { estimateKqmCatchUp, kqmValues, optionOrder } from './kqmArtifacts'
import type { KqmRunProblems } from './kqmRunProblems'
import type { KqmRunSearches } from './kqmRunSearches'
import type { KqmRunSettings } from './kqmRunSettings'
import type { KqmBuild, KqmOption } from './kqmTypes'

/** A ranking's rows in order, each with how far it is behind the best (`KqmOption.behind`) */
export function createKqmRunCatchUp(
  { tick }: Pick<KqmRunSettings, 'tick'>,
  { builds }: Pick<KqmRunProblems, 'builds'>,
  { problemFor }: Pick<KqmRunSearches, 'problemFor'>
) {
  /** The rows of gear that changes the play a little, which their problems leave out */
  const roughRows = new WeakSet<KqmOption>()
  /** `ck`'s build with a row's gear (its rolls change the problem through a Favonius' CRIT only) */
  const asWorn = (ck: CharacterKey, row: KqmBuild): KqmBuild =>
    isFavonius(row.weapon.key) ? row : { ...builds[ck]!, sets: row.sets }

  const withCatchUp = async (ck: CharacterKey, rows: KqmOption[]) => {
    rows.sort(optionOrder)
    const own = builds[ck]!
    const chosen = await problemFor(ck, own.weapon, builds)
    if (!chosen) return rows
    const { deficit } = scoreOf(chosen, kqmValues(own))
    // (every row against the ranking's best: one measure that reads the same on every row)
    const [best, ...others] = rows
    for (const row of rows) delete row.behind
    for (const row of others) {
      await tick()
      if (row.unmet || best.unmet) continue
      const problem = await problemFor(
        ck,
        row.weapon,
        { ...builds, ...row.team, [ck]: asWorn(ck, row) },
        roughRows.has(row)
          ? { roughly: { [ck]: { weapon: true, sets: true } } }
          : undefined
      )
      if (!problem) continue
      // (its own play can make more or less of it than its problem does)
      const factor =
        row.total / (scoreOf(problem, kqmValues(row)).total || row.total)
      row.behind = estimateKqmCatchUp(
        row,
        best.total,
        (values) => {
          const score = scoreOf(problem, values)
          return {
            total: score.total * factor,
            valid: score.deficit <= deficit + DEFICIT_TOL,
          }
        },
        allSubstatKeys.filter((key) => problem.columns.includes(key))
      )
    }
    return rows
  }

  return { asWorn, roughRows, withCatchUp }
}

export type KqmRunCatchUp = ReturnType<typeof createKqmRunCatchUp>
