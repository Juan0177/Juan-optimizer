import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { type RotationMember, stepHead, writtenParts } from './parse'
import { blockBars, blockHeaderEnd, blockInside } from './rotationBlocks'

/** A block's steps as plain steps: its condition left out, its branches one after the other */
function blockSteps(inside: string) {
  const body = inside.slice(blockHeaderEnd(inside) ?? 0)
  const bars = new Set(blockBars(body))
  return [...body].map((ch, i) => (bars.has(i) ? '->' : ch)).join('')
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
  const read = (t: string) => {
    const { s, parts } = writtenParts(t, members)
    for (const p of parts) {
      const part = s.slice(p.notesTo ?? p.from, p.to)
      const block = blockInside(part)
      if (block) {
        if ('inside' in block) read(blockSteps(block.inside))
        continue
      }
      const key = p.head?.characterKey ?? stepHead(part, everyone)?.characterKey
      if (key && !found.has(key)) found.set(key, isMember(key))
    }
  }
  read(text)
  return [...found].map(([characterKey, member]) => ({ characterKey, member }))
}
