import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  ENLIGHTENED_CHARACTERS,
  HEXEREI_CHARACTERS,
} from '@genshin-optimizer/engine/sim'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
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

/** A character's quest that adds to its kit counts as done, as on the site once a rotation is used */
function finishQuests(database: ArtCharDatabase, teamId: string) {
  for (const { characterKey, teamCharId } of teamOptMembers(database, teamId)) {
    const quests = {
      ...(HEXEREI_CHARACTERS.includes(characterKey) && { lockHomework: 'on' }),
      ...(ENLIGHTENED_CHARACTERS.includes(characterKey) && {
        lockEnlightened: 'on',
      }),
    }
    if (Object.keys(quests).length)
      database.teamChars.set(teamCharId, ({ conditional }) => ({
        conditional: {
          ...conditional,
          [characterKey]: { ...conditional[characterKey], ...quests },
        },
      }))
  }
}

/**
 * Makes the team in `database` as the site's import does; returns its id. Without `builds`, its
 * members wear what they have on there.
 */
export function createTeam(
  database: ArtCharDatabase,
  team: AskedTeam,
  names: AgentNames,
  options?: { builds?: boolean }
) {
  const teamId = createTeamFromLink(
    database,
    teamFromJson(teamJson(team, names, options)),
    { buildName: 'Agent' }
  )
  finishQuests(database, teamId)
  return teamId
}

/** A team in a database of its own: nothing of the player's is read or changed */
export function scratchTeam(
  team: AskedTeam,
  names: AgentNames,
  options?: { builds?: boolean }
) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  return { database, teamId: createTeam(database, team, names, options) }
}
