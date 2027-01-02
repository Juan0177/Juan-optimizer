import { kqmOwnSwitches } from '@genshin-optimizer/engine/optimizers/kqm'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { enemyOfTeam } from '../Enemy/enemyScope'

/**
 * The KQM tab's own switches and enemy, set up once from the team's (as its rotation is):
 * `kqmOwnSwitches` and the enemy. From then on the two tabs never share them.
 */
export function kqmOwnSetUp(database: ArtCharDatabase, teamId: string) {
  const team = database.teams.get(teamId)
  const kqm = team?.teamOpt?.kqm
  if (!team || !kqm?.attacks) return
  const needSwitches = kqm.teamConditional === undefined
  const needEnemy = kqm.enemy === undefined
  if (!needSwitches && !needEnemy) return
  const switches = needSwitches
    ? kqmOwnSwitches(database, teamId, kqm)
    : undefined
  database.teams.initializeSettings(teamId, (t) => {
    const settings = t.teamOpt?.kqm
    if (!t.teamOpt || !settings) return
    t.teamOpt = {
      ...t.teamOpt,
      kqm: {
        ...settings,
        ...switches,
        ...(needEnemy ? { enemy: enemyOfTeam(t) } : {}),
      },
    }
  })
}
