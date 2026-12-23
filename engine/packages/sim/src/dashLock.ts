import type { CharacterKey } from '@genshin-optimizer/gi/consts'

/** A dash within 0.8 s of the one before is the second in a row: none after it for 1.5 s */
const IN_A_ROW = 48
const LOCKED = 90

/**
 * The game's limit on dashes, as gcsim has it (ApplyDashCD): on each character's own clock, which
 * hitlag pauses and which stands still while they are off the field
 */
export function createDashLock(
  characterFrameAt: (member: CharacterKey, t: number) => number
) {
  const limits = new Map<
    CharacterKey,
    { locked: boolean; until: number; left?: number }
  >()
  const leftAt = (member: CharacterKey, t: number) => {
    const limit = limits.get(member)
    return limit
      ? Math.max(0, limit.left ?? limit.until - characterFrameAt(member, t))
      : 0
  }
  return {
    readyAt: (member: CharacterKey, t: number) =>
      limits.get(member)?.locked ? t + leftAt(member, t) : t,
    dash(member: CharacterKey, t: number) {
      const locked = leftAt(member, t) > 0
      limits.set(member, {
        locked,
        until: characterFrameAt(member, t) + (locked ? LOCKED : IN_A_ROW),
      })
    },
    swap(from: CharacterKey, to: CharacterKey, t: number) {
      const out = limits.get(from)
      if (out) out.left = leftAt(from, t)
      const back = limits.get(to)
      if (!back) return
      back.until = characterFrameAt(to, t) + leftAt(to, t)
      back.left = undefined
    },
  }
}
