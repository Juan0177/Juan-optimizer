import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  ENLIGHTENED_CHARACTERS,
  HEXEREI_CHARACTERS,
  TRAVELER_STORY,
} from '@genshin-optimizer/engine/sim'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { TeamLinkJson } from '@genshin-optimizer/gi/team-link'
import {
  createTeamFromLink,
  readTeamLink,
} from '@genshin-optimizer/gi/team-link'
import type { AgentNames } from './names'
import type { AskedMember, AskedTeam } from './team'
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

/** The switches of the quests that add to a character's kit, and the sheet they are on */
function questsOf({
  characterKey: key,
  build,
}: AskedMember): [sheet: string, quests: readonly string[]] {
  // (stats given as its character screen shows them have the Traveler's already)
  if (key.startsWith('Traveler'))
    return ['Traveler', build.stats ? [] : TRAVELER_STORY]
  return [
    key,
    [
      ...(HEXEREI_CHARACTERS.includes(key) ? ['lockHomework'] : []),
      ...(ENLIGHTENED_CHARACTERS.includes(key) ? ['lockEnlightened'] : []),
    ],
  ]
}

/** A character's quest that adds to its kit counts as done, as on the site once a rotation is used */
function finishQuests(
  database: ArtCharDatabase,
  teamId: string,
  team: AskedTeam
) {
  for (const { characterKey, teamCharId } of teamOptMembers(database, teamId)) {
    const [sheet, quests] = questsOf(
      team.members.find((member) => member.characterKey === characterKey)!
    )
    if (!quests.length) continue
    database.teamChars.set(teamCharId, ({ conditional }) => {
      const own: Partial<Record<string, Record<string, string>>> = conditional
      return {
        conditional: {
          ...conditional,
          [sheet]: {
            ...own[sheet],
            ...Object.fromEntries(quests.map((quest) => [quest, 'on'])),
          },
        },
      }
    })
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
  finishQuests(database, teamId, team)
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
