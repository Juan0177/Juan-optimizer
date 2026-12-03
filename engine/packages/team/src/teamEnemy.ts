import {
  enemyFreezeImmune,
  startsWithoutEnergy,
} from '@genshin-optimizer/engine/fight'
import type {
  ArtCharDatabase,
  InnateAura,
  TeamOpt,
} from '@genshin-optimizer/gi/db'

/** The enemy a tab's damage is for: the team's, or on the KQM tab its own (else the team's) */
function tabEnemy(
  database: ArtCharDatabase,
  teamId: string,
  kqm?: boolean,
  teamOpt?: Pick<TeamOpt, 'kqm'>
) {
  const team = database.teams.get(teamId)
  return kqm ? ((teamOpt ?? team?.teamOpt)?.kqm?.enemy ?? team) : team
}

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
  return enemyFreezeImmune(tabEnemy(database, teamId, kqm, teamOpt))
}

/** The own element of the enemy a tab's damage is for (as `tabEnemyFreezeImmune` finds it) */
export function tabEnemyInnateAura(
  database: ArtCharDatabase,
  teamId: string,
  kqm?: boolean,
  teamOpt?: Pick<TeamOpt, 'kqm'>
): InnateAura | undefined {
  return tabEnemy(database, teamId, kqm, teamOpt)?.innateAura
}

/** The tab's own enemy and starting energy. */
export function tabStartsWithoutEnergy(
  database: ArtCharDatabase,
  teamId: string,
  kqm?: boolean,
  teamOpt?: Pick<TeamOpt, 'kqm'>
): boolean {
  return startsWithoutEnergy(tabEnemy(database, teamId, kqm, teamOpt))
}
