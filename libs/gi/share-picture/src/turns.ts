import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { parseRotation, rotationWords } from '@genshin-optimizer/engine/sim'
import type { ShareRotation, ShareTurn } from './parts'
import type { CardOpener } from './teamPicture'

/**
 * Turns as a share picture draws them: whose each one is (its place among `members`, in the
 * picture's order) and what it does. Several members' turns typed as one are taken apart; one
 * naming no member stays as it was typed.
 */
export function cardTurns(
  turns: readonly string[],
  members: readonly RotationMember[]
): ShareTurn[] {
  return turns.flatMap((text): ShareTurn[] => {
    const steps = rotationWords(text, members)
    let from = 0
    const starts = steps.map(({ name }) => {
      const at = text.indexOf(name, from)
      if (at >= 0) from = at + name.length
      return at
    })
    if (!steps.length || starts.includes(-1)) return [{ text }]
    return steps.map(({ characterKey, name }, i) => {
      const member = members.findIndex((m) => m.characterKey === characterKey)
      // (what comes before the first name, a note, stays with it)
      const own = text
        .slice(i ? starts[i] : 0, starts[i + 1])
        .replace(/[\s,;>|]+$/, '')
      // (a name with a note in it, "Traveler (Cryo)", is read without the note)
      const shown = members[member]?.name ?? name
      const head = text.startsWith(shown, starts[i]) ? shown : name
      const actions = text
        .slice(starts[i] + head.length, starts[i + 1])
        .replace(/^[\s:]+|[\s,;>|]+$/g, '')
      return {
        text: own,
        member,
        actions: `${i ? '' : text.slice(0, starts[0])}${actions}`.trim(),
      }
    })
  })
}

/** A tab's rotations for a share picture: the first one, if it is its own, then the one that goes
 * round, without the swap back at their end (a name alone). `members` in the picture's order. */
export const cardRotations = (
  { turns, opener }: { turns: readonly string[]; opener?: CardOpener },
  members: readonly RotationMember[],
  label: string
): ShareRotation[] =>
  [opener, { label, turns }].flatMap((r) => {
    if (!r?.turns.length) return []
    const loops = (text: string) => !!parseRotation(text, members).loopsTo
    const shown = cardTurns(r.turns, members)
    // (a name alone at the end of a block, "{A Q? | B}", is a swap in and out)
    if (loops(shown[shown.length - 1].text) && loops(r.turns.join(' -> ')))
      shown.pop()
    return shown.length ? [{ label: r.label, turns: shown }] : []
  })
