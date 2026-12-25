import { SandboxStorage } from '@genshin-optimizer/common/database'
import { appliedStygianPreset } from '@genshin-optimizer/engine/fight'
import {
  previewEvaluation,
  teamOptCurrentSettings,
} from '@genshin-optimizer/engine/optimizers/team'
import { databaseSnapshot } from '@genshin-optimizer/engine/team'
import type { GenderKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { hasRotation } from '@genshin-optimizer/gi/ui'
import type { i18n } from 'i18next'
import { refreshAutomaticEnergy } from './automaticEnergy'
import { refreshSavedRotation } from './rotationReplay'

/** What a team's DPS is worked out from, as it is now: another key, maybe another DPS */
export const currentDpsKey = (database: ArtCharDatabase, teamId: string) =>
  databaseSnapshot(database, { teamId }).key

/**
 * A team's damage with the builds it has now, as opening it finds it: its rotation is played again
 * first where its page would. On a copy of the team, so nothing of the player's changes.
 */
export async function currentDamage(
  database: ArtCharDatabase,
  teamId: string,
  settings: { i18n: i18n; gender: GenderKey },
  cancelled: () => boolean = () => false
) {
  if (!hasRotation(database, teamId)) return undefined
  const { dbIndex, entries } = databaseSnapshot(database, { teamId })
  const copy = new ArtCharDatabase(dbIndex, new SandboxStorage({ ...entries }))
  await refreshAutomaticEnergy(copy, teamId, settings, cancelled, database)
  await refreshSavedRotation(copy, teamId, settings)
  const team = copy.teams.get(teamId)
  if (cancelled() || !team?.teamOpt) return undefined
  // (bonuses on the enemy's HP: for the share of the fight found when the team was last open)
  const fought = team.enemyHp || appliedStygianPreset(team)
  const states = fought
    ? database.teamOptResults.getCurrent(teamId)?.states
    : undefined
  const evaluation = await previewEvaluation(
    copy,
    teamId,
    settings.gender,
    teamOptCurrentSettings(copy, teamId, team.teamOpt, states),
    cancelled
  )
  return (
    evaluation && {
      total: evaluation.total,
      rotationTime: team.teamOpt.rotationTime,
      states,
    }
  )
}
