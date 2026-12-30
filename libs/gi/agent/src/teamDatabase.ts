import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { TeamLinkJson } from '@genshin-optimizer/gi/team-link'
import {
  createTeamFromLink,
  readTeamLink,
} from '@genshin-optimizer/gi/team-link'
import type { AgentNames } from './names'
import type { AskedTeam } from './team'
import { teamJson } from './team'

/** The team of a link, checked as the site's import page checks it */
export function teamFromJson(json: TeamLinkJson) {
  const [read] = readTeamLink(json).teams
  if (!read?.team)
    throw new Error(
      `The team could not be read: ${JSON.stringify(read?.problems)}`
    )
  return read.team
}

/**
 * Makes the team in `database` as the site's import does; returns its id. Without `builds`, its
 * members wear what they have on there.
 */
export const createTeam = (
  database: ArtCharDatabase,
  team: AskedTeam,
  names: AgentNames,
  options?: { builds?: boolean }
) =>
  createTeamFromLink(database, teamFromJson(teamJson(team, names, options)), {
    buildName: 'Agent',
  })

/** A team in a database of its own: nothing of the player's is read or changed */
export function scratchTeam(
  team: AskedTeam,
  names: AgentNames,
  options?: { builds?: boolean }
) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  return { database, teamId: createTeam(database, team, names, options) }
}
