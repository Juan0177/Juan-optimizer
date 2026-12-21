import {
  enemyFreezeImmune,
  startsWithoutEnergy,
} from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  InnateAura,
  TeamOpt,
} from '@genshin-optimizer/gi/db'

/** The enemy a tab's damage is for: the team's, or on the KQM tab its own (else the team's) */
export function tabEnemy(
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

/**
 * Members' HP at the start on a tab, as shares of Max HP (kqmsim's start_hp%), from its enemy's
 * fight settings (as `tabEnemyFreezeImmune` finds them); unset members start full
 */
export function tabStartHp(
  database: ArtCharDatabase,
  teamId: string,
  kqm?: boolean,
  teamOpt?: Pick<TeamOpt, 'kqm'>
): Partial<Record<CharacterKey, number>> | undefined {
  const percent = tabEnemy(database, teamId, kqm, teamOpt)?.fightSettings
    ?.startHp
  if (!percent) return undefined
  return Object.fromEntries(
    Object.entries(percent).map(([key, value]) => [key, (value ?? 100) / 100])
  )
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
