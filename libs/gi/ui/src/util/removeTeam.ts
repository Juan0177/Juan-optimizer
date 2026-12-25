import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { removeLoadoutWithUndo, teamsWithLoadout } from './removeCharacter'

/**
 * Deletes a team, and with it these of its versions and loadouts (one that another team uses
 * stays). Returns what brings all of it back, its results included.
 */
export function removeTeamWithUndo(
  database: ArtCharDatabase,
  teamId: string,
  {
    versionIds = [],
    loadoutIds = [],
  }: { versionIds?: readonly string[]; loadoutIds?: readonly string[] } = {}
) {
  const { teams, teamOptResults, teamKqmResults } = database
  const removed = [teamId, ...versionIds].flatMap((id) => {
    const team = teams.get(id)
    return team
      ? {
          id,
          team,
          run: teamOptResults.getRun(id),
          current: teamOptResults.getCurrent(id),
          kqmRun: teamKqmResults.getRun(id),
          kqmSummary: teamKqmResults.getSummary(id),
        }
      : []
  })
  // (a version that stays becomes a team of its own)
  const keptVersions = teams.entries.filter(
    ([id, { versionOf }]) => versionOf === teamId && !versionIds.includes(id)
  )
  for (const { id } of [...removed].reverse()) teams.remove(id)
  const undoLoadouts = loadoutIds
    .filter((id) => !teamsWithLoadout(database, id).length)
    .map((id) => removeLoadoutWithUndo(database, id))
  return () => {
    for (const undo of undoLoadouts.reverse()) undo()
    for (const { id, team, run, current, kqmRun, kqmSummary } of removed) {
      if (teams.get(id)) continue
      teams.set(id, team)
      if (run) teamOptResults.setRun(id, run)
      if (current) teamOptResults.setCurrent(id, current)
      if (kqmRun) teamKqmResults.setRun(id, kqmRun)
      if (kqmSummary) teamKqmResults.setSummary(id, kqmSummary)
    }
    for (const [id, { versionOf, showInTeams, lastEdit }] of keptVersions)
      if (teams.get(id)) teams.set(id, { versionOf, showInTeams, lastEdit })
  }
}
