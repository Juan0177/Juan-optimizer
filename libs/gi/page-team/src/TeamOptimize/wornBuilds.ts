import type { TeamOptRunJob } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'

/** The builds a team has now, for a run that only works out what they do */
export function wornBuilds(
  database: ArtCharDatabase,
  teamId: string
): NonNullable<TeamOptRunJob['refreshFrom']> {
  const inventory = teamOptMembers(database, teamId).filter((m) => !m.isTc)
  return {
    builds: Object.fromEntries(
      inventory.map((m) => [m.characterKey, m.artifactIds])
    ),
    weapons: Object.fromEntries(
      inventory
        .filter((m) => database.weapons.get(m.weaponId))
        .map((m) => [m.characterKey, m.weaponId])
    ),
    optimized: [],
  }
}

/**
 * Works out what the page's "Team DPS" is of: the attacks as they are saved. The written rotation
 * is left alone, as it can play otherwise than when they were saved.
 */
export const wornJob = (
  database: ArtCharDatabase,
  shown: Pick<TeamOptRunJob, 'teamId' | 'gender' | 'teamOpt' | 'attackStates'>
) => ({
  ...shown,
  maxWorkers: 1,
  lowImpact: true,
  refreshFrom: wornBuilds(database, shown.teamId),
})
