// juanlab: the three teams of Stygian Onslaught, the first rotations a team can begin a fight with
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { templateText } from '../../rotationText'
import { startsFor, withoutBursts, withStart } from '../firstRotations'
import type { ChosenRotation } from '../rotationFor'

/** Whether a Burst is left in it (Skirk's in her Seven-Phase Flash) */
const hasBurstIn = (text: string, names: readonly RotationMember[]) =>
  withoutBursts(text, names, false) !== text

/**
 * A rotation's written opener without the Bursts nobody has the Energy for, as a Stygian fight plays
 * it. Undefined: it has none, or they are in conditions
 */
function withoutOpenerBursts(
  rotation: ChosenRotation,
  names: readonly RotationMember[]
): ChosenRotation | undefined {
  const { opener } = rotation
  const text = opener && withoutBursts(opener, names)
  if (!text || text === opener) return undefined
  const hasBursts = hasBurstIn(text, names)
  return {
    ...rotation,
    opener: text,
    ...(hasBursts && { first: { hasBursts } }),
  }
}

/**
 * The first rotations to try in place of its own (`opener`; '': the loop without its Bursts): the
 * loop with the Bursts that take no Energy, and with the starts of the guides before it, each
 * without the Bursts nobody has the Energy for. `replaces`: its own is written with Bursts it does
 * not have, so the first of them is that one without. None: its Bursts are in conditions
 */
export function firstRotationsOf(
  rotation: ChosenRotation,
  names: readonly RotationMember[]
): { options: ChosenRotation[]; replaces: boolean } {
  const members = names.map((n) => n.characterKey)
  const written = withoutOpenerBursts(rotation, names)
  const replaces = !!written
  const first = written ? [written] : []
  const loop = withoutBursts(rotation.text, names)
  if (!loop) return { options: first, replaces }
  const hasBursts = hasBurstIn(loop, names)
  const own = hasBursts
    ? [{ ...rotation, opener: loop, first: { hasBursts } }]
    : []
  const options = [
    ...first,
    ...own,
    ...startsFor(members).flatMap(
      ({ start, guide, site, exact, members: team }) => {
        const written = templateText(start, [...names])
        const text = withoutBursts(written, names)
        const opener = text && withStart(text, loop, names)
        if (!opener) return []
        return [
          {
            ...rotation,
            opener,
            first: {
              start: {
                text,
                guide,
                ...(site && { site }),
                ...(!exact && { team }),
              },
              ...(hasBursts && { hasBursts }),
            },
          },
        ]
      }
    ),
  ]
  return { options, replaces }
}
