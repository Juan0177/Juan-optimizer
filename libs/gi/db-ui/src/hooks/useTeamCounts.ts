import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'

/** The teams the Teams tab lists, and the versions it keeps behind "Show versions" */
export function useTeamCounts(database: ArtCharDatabase) {
  useDataManagerValues(database.teams)
  const { keys } = database.teams
  const versions = keys.filter((id) =>
    database.teams.isHiddenVersion(id)
  ).length
  return { teams: keys.length - versions, versions }
}
