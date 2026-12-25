// juanlab: three teams for Stygian Onslaught, which full runs of a trio go together and with which weapons
import type { BestTeamRow } from '../searchRows'
import type { OwnedWeapon } from './sharing'
import { copiesOf, gearIds } from './sharing'
import type { FullRun } from './teamRuns'

/**
 * What the builds made for a trio's full runs use, in the bosses' order: the owned weapons dealt to its
 * TC builds, the free pieces its real ones were made of. Of two that want the last copy, or the same
 * piece, the first has it. `settled`: its run was made for that boss, and the weapons it
 * used are still there for it beside the other teams' real builds and the copies dealt before
 */
export function dealCopies(
  trio: readonly {
    /** The team's row, of any run; undefined: no team for that boss */
    row: BestTeamRow | undefined
    /** Its full run against that boss */
    run: FullRun | undefined
  }[],
  owned: readonly OwnedWeapon[],
  worn: readonly string[]
): {
  settled: boolean[]
  copies: string[][]
  /** What a full run for that boss may not deal: `worn`, the other teams' real gear and copies */
  takenFor: (boss: number) => Set<string>
} {
  const settled = trio.map(() => false)
  const copies: string[][] = trio.map(() => [])
  const takenFor = (boss: number) =>
    new Set([
      ...worn,
      ...trio.flatMap(({ row }, i) =>
        row && i !== boss ? [...gearIds(row).worn, ...copies[i]!] : []
      ),
    ])
  trio.forEach(({ run }, boss) => {
    if (!run) return
    const taken = takenFor(boss)
    const { made } = gearIds(run.row)
    const dealt = copiesOf(run.team, run.row, owned, taken)
    if (dealt.missing.length || made.some((id) => taken.has(id))) return
    settled[boss] = true
    copies[boss] = [...dealt.copies, ...made]
  })
  return { settled, copies, takenFor }
}
