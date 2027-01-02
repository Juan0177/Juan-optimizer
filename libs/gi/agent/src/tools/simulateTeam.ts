import type { TeamInput } from '../catalog/inputs'
import type { AgentAnswer } from '../catalog/types'
import type { CompletedTeam } from '../completeTeam'
import { completeTeam } from '../completeTeam'
import type { AgentCall, AgentHost } from '../context'
import { fillNote, fillText } from '../fill'
import { emptySlots, equippedMember } from '../inventory'
import type { AgentNames } from '../names'
import { playedAnswer } from '../playedAnswer'
import { rotationNote } from '../rotations'
import { runFigures } from '../standardBuilds'
import type { AskedTeam } from '../team'
import { askedTeam, isWhole, keysOf } from '../team'

const listed = (items: readonly string[]) => items.join(', ')

/** What was decided for the player, so an agent can say it, or ask */
export function assumptionsOf(
  { members }: TeamInput,
  asked: AskedTeam,
  { team, rotationSource }: CompletedTeam,
  names: AgentNames,
  { database }: AgentHost
) {
  const nameAt = (i: number) =>
    names.characterName(team.members[i]!.characterKey)
  const without = (lacks: (member: TeamInput['members'][number]) => boolean) =>
    members.flatMap((member, i) =>
      !member.equipped && lacks(member) ? [nameAt(i)] : []
    )
  const found = asked.members.flatMap(({ build }, i) =>
    isWhole(build) ? [] : [nameAt(i)]
  )
  const constellations = members.flatMap(({ constellation, equipped }, i) =>
    constellation === undefined && !equipped
      ? [`${nameAt(i)} C${team.members[i]!.constellation}`]
      : []
  )
  const levels = without((m) => m.level === undefined && !m.talents)
  const bare = members.flatMap(({ equipped, artifacts, stats }, i) => {
    if (!equipped || artifacts || stats) return []
    const slots = emptySlots(database, team.members[i]!.characterKey)
    return slots.length ? [`${nameAt(i)} (${listed(slots)})`] : []
  })
  return [
    ...(rotationSource ? [rotationNote(rotationSource)] : []),
    ...(found.length
      ? [
          `Builds not given in full were completed with ${fillText(asked.fill ?? {}, names)}: ${listed(found)}.`,
        ]
      : []),
    ...(constellations.length
      ? [`Constellations not given: ${listed(constellations)}.`]
      : []),
    ...(levels.length
      ? [`Level 90 and talents 10 for ${listed(levels)}.`]
      : []),
    ...(bare.length
      ? [`Artifact slots the player has empty: ${listed(bare)}.`]
      : []),
  ]
}

/** Whose builds a team has, where all of its members' are from one place */
export function buildsNote({ members }: TeamInput, asked: AskedTeam) {
  if (members.every(({ equipped }) => equipped)) return 'Own builds'
  return asked.members.every(
    ({ build: { weapon, sets, mains, substats, stats } }) =>
      !weapon && !sets && !substats && !stats && !Object.keys(mains).length
  )
    ? fillNote(asked.fill ?? {})
    : undefined
}

export async function simulateTeam(
  input: TeamInput,
  call: AgentCall
): Promise<AgentAnswer> {
  const { names, host, report } = call
  const asked = askedTeam(input, names, (key) =>
    equippedMember(host, key, names)
  )
  const done = await completeTeam(asked, call)
  report({ progress: 0.97, message: 'Playing the rotation' })
  const { data, text, link, picture } = await playedAnswer(
    done.team,
    call,
    buildsNote(input, asked)
  )
  const assumptions = assumptionsOf(input, asked, done, names, host)
  const { rotationSource, run } = done
  const isAllFound = asked.members.every(
    ({ build: { substats, stats } }) => !substats && !stats
  )
  return {
    data: { ...data, ...(rotationSource && { rotationSource }), assumptions },
    text: text(assumptions),
    link,
    picture,
    ...(run && isAllFound && { kqm: runFigures(run, keysOf(done.team)) }),
  }
}
