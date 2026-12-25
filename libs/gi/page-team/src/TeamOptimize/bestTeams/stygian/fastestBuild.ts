// juanlab: three teams for Stygian Onslaught, the build a full run is shown with: the fastest it ranked
import type { KqmOption } from '@genshin-optimizer/engine/optimizers/kqm'
import { kqmSetsId } from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { BestTeamRow } from '../searchRows'
import type { FullRun } from './teamRuns'

/** The sets of a member that are timed, the best by damage: 0.3 to 1 s each */
export const SETS_TIMED = 5
/** One with less of the chosen damage than this is not timed */
export const LEAST_DAMAGE = 0.9
/** The least part of its time a build has to save: less is within what the time is off by */
export const LEAST_GAIN = 0.01

const isFaster = (seconds: number, than: number | undefined) =>
  seconds <= (1 - LEAST_GAIN) * (than ?? Number.POSITIVE_INFINITY)

/** The other sets the run ranked for a TC member that change nothing else: its weapon, a teammate */
function otherSets(
  { result }: BestTeamRow,
  characterKey: CharacterKey
): KqmOption[] {
  const chosen = result.builds[characterKey]
  if (!chosen) return []
  const { weapon, sets } = chosen
  return (result.rankings[characterKey]?.sets ?? [])
    .filter(
      (o) =>
        !o.unmet &&
        !o.compare &&
        !o.team &&
        !o.takenFrom &&
        o.weapon.key === weapon.key &&
        o.weapon.refinement === weapon.refinement &&
        kqmSetsId(o.sets) !== kqmSetsId(sets) &&
        o.total >= LEAST_DAMAGE * result.after.total
    )
    .slice(0, SETS_TIMED)
}

/** Fewer members short of Energy Recharge, then a shorter time; none newly short, nor a weapon not owned */
const isBetter = (is: FullRun, was: FullRun) =>
  is.seconds !== undefined &&
  is.row.erShort.every((k) => was.row.erShort.includes(k)) &&
  is.unowned.join() === was.unowned.join() &&
  (is.row.erShort.length < was.row.erShort.length ||
    isFaster(is.seconds, was.seconds))

/**
 * A run chooses its builds by damage at the RES the boss has for most of its HP. A boss with much
 * more in its other phases (Chimeric Shellspinner: 80 to 130%) can fall far sooner to a set with a
 * little less of it. So the sets the run ranked, one member's at a time, are timed on its row as it
 * is, and the fastest is confirmed by a run of its own. No better one: the same object
 */
export async function fastestBuild(
  run: FullRun,
  {
    time,
    confirm,
  }: {
    /** The seconds of a row against the run's boss, without the bonuses on the enemy's HP */
    time: (row: BestTeamRow) => Promise<number | undefined>
    /** The run with these sets on a member; undefined: it gave no figure */
    confirm: (
      characterKey: CharacterKey,
      sets: KqmOption['sets']
    ) => Promise<FullRun | undefined>
  }
): Promise<FullRun> {
  const { row, team } = run
  const options = team.tc.flatMap((k) =>
    otherSets(row, k).map((option) => ({ k, option }))
  )
  if (!options.length) return run
  // (timed as the others are)
  const chosen = await time(row)
  let fastest: { k: CharacterKey; option: KqmOption } | undefined
  let least = chosen
  for (const { k, option } of options) {
    const { result } = row
    const builds = { ...result.builds, [k]: option }
    const seconds = await time({ ...row, result: { ...result, builds } })
    if (seconds === undefined) continue
    if (fastest ? seconds < least! : isFaster(seconds, chosen)) {
      fastest = { k, option }
      least = seconds
    }
  }
  if (!fastest) return run
  const confirmed = await confirm(fastest.k, fastest.option.sets)
  return confirmed && isBetter(confirmed, run) ? confirmed : run
}
