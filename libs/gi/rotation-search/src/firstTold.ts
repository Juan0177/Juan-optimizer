import { openerParts } from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'

/** What a first rotation is told as: only what is set up before the rotation, or all of it */
export interface FirstTold {
  kind: 'setup' | 'first'
  steps: RotationWordStep[]
  /** What is set up first */
  setup: RotationWordStep[]
  /** The same for two rotations that begin alike, each with its own words */
  key: string
}

/** A rotation's first rotation (its opener) as it is told; undefined: it is the rotation itself */
export function firstTold(
  opener: string | undefined,
  rotation: readonly RotationWordStep[],
  names: readonly RotationMember[]
): FirstTold | undefined {
  if (!opener?.trim()) return undefined
  const { kind, setup, without, steps } = openerParts(
    rotationWords(opener, names),
    rotation
  )
  if (kind === 'own')
    return { kind: 'first', steps, setup, key: wordsRotationText(steps) }
  const key = [...[...without].sort(), wordsRotationText(setup)].join(' | ')
  if (without.length) return { kind: 'first', steps, setup, key }
  return setup.length ? { kind: 'setup', steps: setup, setup, key } : undefined
}

/** A written rotation as its turns */
export const rotationTurns = (text: string | undefined) =>
  (text ?? '')
    .split(/\s*(?:->|→|\n)+\s*/)
    .map((turn) => turn.replace(/^>\s*/, '').trim())
    .filter(Boolean)

/**
 * A rotation's first one as it is told apart from it: its text as it was typed (without what only
 * repeats the rotation after a setup). Absent: the fight starts with the rotation itself
 */
export function firstPlayed(
  text: string,
  opener: string,
  names: readonly RotationMember[]
): { isSetup: boolean; text: string } | undefined {
  const first = text.trim()
    ? firstTold(opener, rotationWords(text, names), names)
    : undefined
  if (!first) return undefined
  const isWhole = first.steps.length >= rotationWords(opener, names).length
  return {
    isSetup: first.kind === 'setup',
    text: isWhole ? opener : wordsRotationText(first.steps),
  }
}
