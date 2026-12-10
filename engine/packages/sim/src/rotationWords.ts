import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationMember } from './parse'
import { writtenParts } from './parse'
import { nodeWord, stepSyntax } from './rotationSyntax'

/** A written rotation's step as words (`rotationWords`) */
export interface RotationWordStep {
  characterKey: CharacterKey
  /** The member's name as written */
  name: string
  /** One action or group a word ("E", "4[N5 CA]", "Q?/N3"); none: the loop back to the member */
  words: string[]
}

/**
 * A written rotation as its steps' words, to change it a word at a time (a rotation search):
 * each step's member, its name as written and its actions, one word each as the parser reads them
 * ("EQ" is "E", "Q"; "4N5CD" is "4[N5 C D]"; "[Q N1]? / [N2]" is "[Q N1]?/[N2]"; "E[recast]Q" is
 * "E[recast]", "Q"). Notes in parentheses are left out; a step naming no member is skipped.
 */
export function rotationWords(
  text: string,
  members: readonly RotationMember[]
): RotationWordStep[] {
  const { s, parts } = writtenParts(text, members)
  return parts.flatMap((part) => {
    const head = part.head
    if (!head) return []
    const rest = s.slice(head.restFrom, part.to)
    const { nodes } = stepSyntax(rest, head.characterKey)
    return [
      {
        characterKey: head.characterKey,
        name: head.name,
        words: nodes.flatMap((n) => nodeWord(rest, n) ?? []),
      },
    ]
  })
}

/** `rotationWords` written back as a rotation */
export const wordsRotationText = (steps: readonly RotationWordStep[]) =>
  steps.map((s) => [s.name, ...s.words].join(' ')).join(' -> ')
