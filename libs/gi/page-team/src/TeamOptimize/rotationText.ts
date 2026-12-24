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
  const { parts, places } = writtenParts(
    text,
    names.map(({ characterKey }) => ({ characterKey, name: characterKey }))
  )
  // (with invisible characters left out of `s`: each place where `text` has it)
  const start = (i: number) => (places ? places[i] : i)
  const end = (i: number) => (places && i > 0 ? places[i - 1] + 1 : i)
  let out = ''
  let at = 0
  for (const { head } of parts) {
    const first = head?.words[0]
    const last = head?.words[head.words.length - 1]
    if (!head || !first || !last) continue
    out +=
      text.slice(at, start(first.from)) +
      (nameOf.get(head.characterKey) ??
        text.slice(start(first.from), end(last.to)))
    at = end(last.to)
  }
  return out + text.slice(at)
}

/** Every step is a member's (a team's KQM rotation stays as written when a member is replaced) */
export function fitsTeam(text: string, names: RotationMember[]) {
  const { s, parts } = writtenParts(text, names)
  return parts.every(
    ({ head, from, to, notesTo = from }) =>
      !!head || notesTo >= to || s[notesTo] === '{'
  )
}
