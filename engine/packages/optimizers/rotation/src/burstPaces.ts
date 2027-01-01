import type { RotationWordStep } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { rewriteBurstWord } from './burstRewrite'
import { burstModeOf } from './rotationDiversity'
import { isBurstWord, isOptionalBurst } from './rotationEdits'
import { plainBurst } from './rotationMacroEdits'
import { joined, looped } from './rotationStarts'

/** How often a member is to use its Burst: every rotation ("Q"), or every other one ("Q?") */
export type BurstPace = 'every' | 'other'
/** …the members a search does not choose it for itself */
export type BurstPaces = Partial<Record<CharacterKey, BurstPace>>

const MODES: Record<BurstPace, ReturnType<typeof burstModeOf>> = {
  every: 'Q',
  other: 'Q?',
}

const entries = (paces: BurstPaces) =>
  Object.entries(paces) as [CharacterKey, BurstPace][]

/** Whether members use their Bursts as often as they are to */
export const keepsPaces = (
  steps: readonly RotationWordStep[],
  paces: BurstPaces
) =>
  entries(paces).every(([key, pace]) => burstModeOf(steps, key) === MODES[pace])

/** A member's words with its Bursts at a pace, `isFirst`: none of its visits before has one */
function atPace(
  words: readonly string[],
  key: CharacterKey,
  pace: BurstPace,
  isFirst: () => boolean
): string[] {
  return words.flatMap((word) => {
    if (!isBurstWord(word)) return [word]
    if (pace === 'every')
      return isOptionalBurst(word)
        ? rewriteBurstWord(word, key, { cadence: 1 })
        : [word]
    // (a second one would be played too, though both count as one every other rotation)
    if (!isFirst()) return rewriteBurstWord(word, key, { cadence: 0 })
    return isOptionalBurst(word)
      ? [word]
      : rewriteBurstWord(word, key, { cadence: 1 }).map((w) =>
          plainBurst(w, key) ? `${w}?` : w
        )
  })
}

/**
 * A rotation with members' Bursts used as often as they are to: written so where it has them, else
 * at the end of the member's last visit
 */
export function withPaces(
  steps: readonly RotationWordStep[],
  paces: BurstPaces
): RotationWordStep[] {
  if (keepsPaces(steps, paces)) return [...steps]
  const loops = !steps[steps.length - 1]?.words.length
  let out = steps.filter((step) => step.words.length)
  for (const [key, pace] of entries(paces)) {
    if (keepsPaces(out, { [key]: pace })) continue
    let count = 0
    const isFirst = () => count++ === 0
    out = out.flatMap((step) => {
      if (step.characterKey !== key) return [step]
      const words = atPace(step.words, key, pace, isFirst)
      return words.length ? [{ ...step, words }] : []
    })
    if (burstModeOf(out, key) !== '-') continue
    const last = out.reduce(
      (at, step, i) => (step.characterKey === key ? i : at),
      -1
    )
    out = out.map((step, i) =>
      i === last ? { ...step, words: [...step.words, MODES[pace]] } : step
    )
  }
  return loops ? looped(out) : joined(out)
}
