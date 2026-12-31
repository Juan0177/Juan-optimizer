import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { encodeTeamLink, teamLinkUrl } from '@genshin-optimizer/gi/team-link'
import type { AgentCall } from './context'
import type { TeamOutcome } from './describe'
import { outcomeOf, outcomeText } from './describe'
import { tabRotation } from './fight'
import type { AgentNames } from './names'
import { pictureOf } from './picture'
import type { PlayArgs, PlayedTeam } from './play'
import { playTeam } from './play'
import type { WholeTeam } from './team'
import { rotationNames, teamInputOf, teamJson } from './team'
import { scratchTeam } from './teamDatabase'

/** "RaidenShogun E", "swap Bennett", as a rotation is written */
function waitedFor(label: string, names: AgentNames) {
  const [first = '', ...rest] = label.split(' ')
  const name = (key: string) => names.characterName(key as CharacterKey)
  return first === 'swap'
    ? `the swap to ${name(rest.join(' '))}`
    : `${name(first)}'s ${rest.join(' ')}`
}

/** How much Energy Recharge (%) may lack unsaid: how many particles come varies by more */
const HARDLY_SHORT = 1

/** What stands in the way of the number: too little Energy, waits, what the rotation didn't play */
function warningsOf(
  { members }: TeamOutcome,
  played: PlayedTeam,
  names: AgentNames
) {
  const short = members.flatMap(({ character, energyRecharge }) => {
    const { has, needs } = energyRecharge
    if (needs === undefined) return []
    if (typeof needs === 'string')
      return [`No Energy Recharge charges ${character}'s Burst in time.`]
    return has !== undefined && has + HARDLY_SHORT < needs
      ? [
          `${character} needs ${needs}% ER for these Bursts and has ${has}%: in game some come late, so the DPS is lower.`,
        ]
      : []
  })
  const waits = played.waits
    .filter(({ seconds }) => seconds >= 0.5)
    .map(
      ({ label, seconds, stamina }) =>
        `Each rotation waits ${seconds.toFixed(1)} s for ${waitedFor(label, names)}${stamina ? ' (Stamina)' : ''}.`
    )
  return [...short, ...waits, ...played.warnings]
}

/** A whole team in a database of its own, and its rotation as it was played there */
export async function playedAlone(team: WholeTeam, { names, host }: AgentCall) {
  const { database, teamId } = scratchTeam(team, names)
  const { gender } = host.database
  const play: PlayArgs = {
    database,
    teamId,
    gender,
    names: rotationNames(team, names),
    text: team.rotation,
    saved: tabRotation(team),
  }
  return { ...play, played: await playTeam(play) }
}

/** A whole team played, as an answer: its numbers, what to know about them, a link to the team */
export async function playedAnswer(
  team: WholeTeam,
  call: AgentCall,
  /** Where its builds are from, for its picture */
  builds?: string
) {
  const { names, host, agentName = 'an AI agent' } = call
  const { played } = await playedAlone(team, call)
  const outcome = outcomeOf(team, played, names)
  const warnings = warningsOf(outcome, played, names)
  const link = teamLinkUrl(
    host.siteUrl,
    encodeTeamLink({
      ...teamJson(team, names),
      source: { name: agentName },
    })
  )
  return {
    outcome,
    attackStates: played.attackStates,
    data: { ...outcome, team: teamInputOf(team, names), warnings },
    text: (assumptions: readonly string[]) =>
      outcomeText(team, outcome, names, { assumptions, warnings }),
    link,
    picture: pictureOf(team, outcome, names, host.database.gender, builds),
  }
}
