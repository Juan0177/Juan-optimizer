import type { RotationMember } from '@genshin-optimizer/engine/sim'
import {
  mainPart,
  supportPart,
  writtenParts,
} from '@genshin-optimizer/engine/sim'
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

/**
 * The template's text with the team's own names leading each step (the parser reads keys too),
 * whatever separates its steps ("->", "→", a new line, ",")
 */
export function templateText(
  text: string,
  names: { characterKey: CharacterKey; name: string }[]
) {
  const nameOf = new Map(names.map((n) => [n.characterKey, n.name]))
  const { s, parts, places } = writtenParts(
    text,
    names.map(({ characterKey }) => ({ characterKey, name: characterKey }))
  )
  // (with invisible characters left out, places would differ: the text as it is)
  if (places) return text
  let out = ''
  let at = 0
  for (const { head } of parts) {
    const first = head?.words[0]
    const last = head?.words[head.words.length - 1]
    if (!head || !first || !last) continue
    out +=
      s.slice(at, first.from) +
      (nameOf.get(head.characterKey) ?? s.slice(first.from, last.to))
    at = last.to
  }
  return out + s.slice(at)
}
