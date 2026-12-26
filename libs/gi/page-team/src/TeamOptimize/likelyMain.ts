import { mainMember } from '@genshin-optimizer/engine/optimizers/rotation'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import {
  rotationTemplates,
  rotationWords,
  templatesForTeam,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharStat } from '@genshin-optimizer/gi/stats'

const leadsTemplate = (characterKey: CharacterKey) =>
  rotationTemplates.some((t) => t.characterKey === characterKey)

/** Whether the templates have a member, and only beside another main DPS */
const isSupport = (characterKey: CharacterKey) =>
  !leadsTemplate(characterKey) &&
  rotationTemplates.some((t) => t.members.includes(characterKey))

/** How likely a member is a team's main DPS, as far as the templates and its rarity tell */
const likelihood = (characterKey: CharacterKey) =>
  (isSupport(characterKey) ? 0 : 1) +
  (leadsTemplate(characterKey) || getCharStat(characterKey).rarity === 5
    ? 1
    : 0)

/**
 * Who is on the field in a team's rotation, else in a template with more than its main DPS in the
 * team, else the team's first member, or a likelier one where the templates only have that one as a
 * support
 */
export function likelyMain(
  text: string,
  names: readonly RotationMember[]
): CharacterKey {
  const written = mainMember(rotationWords(text, names))
  if (written) return written
  const keys = names.map((n) => n.characterKey)
  const template = templatesForTeam(keys).find(
    (t) => t.members.filter((m) => keys.includes(m)).length > 1
  )
  if (template) return template.characterKey
  return isSupport(keys[0])
    ? keys.reduce((best, key) =>
        likelihood(key) > likelihood(best) ? key : best
      )
    : keys[0]
}
