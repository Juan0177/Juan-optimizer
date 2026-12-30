import { rotationTemplates } from '@genshin-optimizer/engine/sim'
import type { AgentInput } from '../catalog'
import type { AgentAnswer } from '../catalog/types'
import type { AgentCall } from '../context'
import { knownRotationSource } from '../rotations'

/** The known teams a character plays in, its own as main DPS first */
export function findTeams(
  { character, with: others = [] }: AgentInput<'find_teams'>,
  { names }: AgentCall
): AgentAnswer {
  const key = names.character(character)
  const wanted = others.map(names.character)
  const teams = rotationTemplates
    .filter(({ members }) => [key, ...wanted].every((k) => members.includes(k)))
    .sort(
      (a, b) => Number(b.characterKey === key) - Number(a.characterKey === key)
    )
    .map((template) => {
      const { name, url } = knownRotationSource(template)
      return {
        mainDps: names.characterName(template.characterKey),
        members: template.members.map(names.characterName),
        rotation: template.text,
        ...(template.opener && { opener: template.opener }),
        rotationSeconds: template.seconds,
        source: { name, ...(url && { url }) },
      }
    })
  const who = [key, ...wanted].map(names.characterName).join(' + ')
  return {
    data: { character: names.characterName(key), teams },
    text: teams.length
      ? [
          `${teams.length} known team${teams.length > 1 ? 's' : ''} with ${who}:`,
          ...teams.map(
            ({ mainDps, members, rotation, source }) =>
              `- ${members.join(' / ')} (main DPS ${mainDps}): ${rotation} [${source.name}]`
          ),
          'Pass members and rotation to simulate_team for the DPS.',
        ].join('\n')
      : `No known team with ${who}. simulate_team still plays any team: it makes a rotation when none is given.`,
  }
}
