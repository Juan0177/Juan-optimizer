import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationMember } from './parse'
import { stepHead, writtenSteps } from './parse'
import { normalizeParentheses, parseActions } from './parseActions'

/** A written rotation's step as words (`rotationWords`) */
export interface RotationWordStep {
  characterKey: CharacterKey
  /** The member's name as written */
  name: string
  /** One action or group a word ("E", "4[N5 CA]", "Q?/N3"); none: the loop back to the member */
  words: string[]
}

/** Words split at spaces outside brackets ("4[N5 CA]" and "CA[beams=2]" stay one word) */
function bracketWords(text: string) {
  const words: string[] = []
  let word = ''
  let depth = 0
  for (const ch of text) {
    if (/\s/.test(ch) && !depth) {
      if (word) words.push(word)
      word = ''
      continue
    }
    if (ch === '[') depth++
    else if (ch === ']') depth = Math.max(0, depth - 1)
    word += ch
  }
  if (word) words.push(word)
  return words
}

/** A step's actions one word each: "EQ" is "E", "Q"; a group "4N5CA" is "4[N5 CA]" */
function actionWords(
  text: string,
  who: string,
  characterKey: CharacterKey
): string[] {
  return bracketWords(text).flatMap((word) => {
    const group = /^(\d+)\[(.*)\]$/.exec(word)
    if (group)
      return [
        `${group[1]}[${actionWords(group[2], who, characterKey).join(' ')}]`,
      ]
    const glued = /^(\d+)([a-z].*)$/i.exec(word)
    if (glued && !/[[/]/.test(word))
      return [
        `${glued[1]}[${actionWords(glued[2], who, characterKey).join(' ')}]`,
      ]
    if (/[[/]/.test(word)) return [word]
    const actions = parseActions(word, [], who, characterKey)
    return actions.length > 1 ? actions.map((a) => a.text) : [word]
  })
}

/**
 * A written rotation as its steps' words, to change it a word at a time (a rotation search):
 * each step's member, its name as written and its actions, one word each. Notes in parentheses
 * are left out; a step naming no member is skipped.
 */
export function rotationWords(
  text: string,
  members: readonly RotationMember[]
): RotationWordStep[] {
  return writtenSteps(text, members).flatMap((part) => {
    const head = stepHead(part, members)
    if (!head) return []
    const { name } = head
    const rest = normalizeParentheses(head.rest, head.characterKey).trim()
    return [
      {
        characterKey: head.characterKey,
        name,
        words: rest ? actionWords(rest, name, head.characterKey) : [],
      },
    ]
  })
}

/** `rotationWords` written back as a rotation */
export const wordsRotationText = (steps: readonly RotationWordStep[]) =>
  steps.map((s) => [s.name, ...s.words].join(' ')).join(' -> ')
