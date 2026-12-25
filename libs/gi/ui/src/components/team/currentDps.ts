import type { ArtCharDatabase, TeamCurrentDps } from '@genshin-optimizer/gi/db'
import { teamMemberKeys } from './TeamCard'

/** A rotation's length where none is set (seconds) */
export const defaultRotationTime = 20

/** Whether a team has attacks to work out a DPS from */
export const hasRotation = (database: ArtCharDatabase, teamId: string) =>
  Object.values(database.teams.get(teamId)?.teamOpt?.attacks ?? {}).some(
    (list) => !!list?.length
  )

/** Keeps a team's damage with its current builds for the Teams page (none: forgets it) */
export function saveCurrentDps(
  database: ArtCharDatabase,
  teamId: string,
  /** What it was worked out from (page-team `currentDpsKey`) */
  key: string,
  found:
    | (Pick<TeamCurrentDps, 'total' | 'states'> & { rotationTime?: number })
    | undefined
) {
  const team = database.teams.get(teamId)
  if (!team) return
  database.teamOptResults.setCurrent(
    teamId,
    found?.total
      ? {
          total: found.total,
          rotationTime: found.rotationTime ?? defaultRotationTime,
          members: teamMemberKeys(database, team.loadoutData),
          key,
          ...(found.states?.length ? { states: found.states } : {}),
        }
      : undefined
  )
}
