import {
  enemyFreezeImmune,
  startsWithoutEnergy,
} from '@genshin-optimizer/engine/fight'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'

/**
 * Whether the enemy a tab's damage is for can't be frozen: the team's, or on the KQM tab its own
 * (`teamOpt.kqm.enemy`, else the team's). `teamOpt`: the settings a KQM run was made with.
 */
export function tabEnemyFreezeImmune(
  database: ArtCharDatabase,
  teamId: string,
  kqm?: boolean,
  teamOpt?: Pick<TeamOpt, 'kqm'>
): boolean {
  const team = database.teams.get(teamId)
  const enemy = kqm ? ((teamOpt ?? team?.teamOpt)?.kqm?.enemy ?? team) : team
  return enemyFreezeImmune(enemy)
}

/** The tab's own enemy and starting energy. */
export function tabStartsWithoutEnergy(
  database: ArtCharDatabase,
  teamId: string,
  kqm?: boolean,
  teamOpt?: Pick<TeamOpt, 'kqm'>
): boolean {
  const team = database.teams.get(teamId)
  return startsWithoutEnergy(
    kqm ? ((teamOpt ?? team?.teamOpt)?.kqm?.enemy ?? team) : team
  )
}
