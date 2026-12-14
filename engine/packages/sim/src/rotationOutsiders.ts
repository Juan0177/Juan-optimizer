import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { type RotationMember, stepHead, writtenParts } from './parse'
import {
  blockBars,
  blockHeaderEnd,
  blockInside,
  MAX_BLOCK_DEPTH,
} from './rotationBlocks'

/** A block's steps as plain steps: its condition left out, its branches one after the other */
function blockSteps(inside: string) {
  const body = inside.slice(blockHeaderEnd(inside) ?? 0)
  const bars = blockBars(body)
  if (!bars.length) return body
  let out = ''
  let at = 0
  for (const b of bars) {
    out += `${body.slice(at, b)}->`
    at = b + 1
  }
  return out + body.slice(at)
}

/**
 * The characters a rotation's steps name, in the order first written: the team's members, and
 * characters not in the team by `everyone`'s names (every character's; a name several share names
 * none), read as the parser reads a member's name. A step naming no member is skipped when played:
 * the writer offers a team with the characters it names.
 */
export function namedCharacters(
  text: string,
  members: readonly RotationMember[],
  everyone: readonly RotationMember[]
): { characterKey: CharacterKey; member: boolean }[] {
  const found = new Map<CharacterKey, boolean>()
  const isMember = (key: CharacterKey) =>
    members.some((m) => m.characterKey === key)
  const read = (t: string, depth: number) => {
    if (depth >= MAX_BLOCK_DEPTH) return
    const { s, parts } = writtenParts(t, members)
    for (const p of parts) {
      const part = s.slice(p.notesTo ?? p.from, p.to)
      const block = blockInside(part)
      if (block) {
        if ('inside' in block) read(blockSteps(block.inside), depth + 1)
        continue
      }
      const key = p.head?.characterKey ?? stepHead(part, everyone)?.characterKey
      if (key && !found.has(key)) found.set(key, isMember(key))
    }
  }
  read(text, 0)
  return [...found].map(([characterKey, member]) => ({ characterKey, member }))
}
