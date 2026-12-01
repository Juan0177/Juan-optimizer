import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { mainPart, supportPart } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'

/** Assemble a draft from the current roster using the same parts as the template search. */
export function starterRotation(
  names: RotationMember[],
  main = names[0]?.characterKey
) {
  return [
    ...names.filter((member) => member.characterKey !== main),
    ...names.filter((member) => member.characterKey === main),
  ]
    .map(
      ({ characterKey, name }) =>
        `${name} ${characterKey === main ? (mainPart(characterKey) ?? 'E N3') : supportPart(characterKey)}`
    )
    .join(' -> ')
}

/** The template's text with the team's own names leading each step (the parser reads keys too) */
export function templateText(
  text: string,
  names: { characterKey: CharacterKey; name: string }[]
) {
  const nameOf = new Map(names.map((n) => [n.characterKey, n.name]))
  return text
    .split('->')
    .map((part) =>
      part.replace(
        /^(\s*)([A-Za-z]+)/,
        (_, space: string, key: string) =>
          space + (nameOf.get(key as CharacterKey) ?? key)
      )
    )
    .join('->')
}
