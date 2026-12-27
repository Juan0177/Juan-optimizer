import type {
  RotationMember,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import {
  parseRotation,
  rotationWords,
  wordsRotationText,
} from '@genshin-optimizer/engine/sim'
import { actionWords, wordActions } from './rotationWordParts'
import { wrapped } from './rotationWriting'

/*
 * What a rotation's player leaves out each time for being late, and the rotation written without
 * it: a search tries more of a combo than fits, and all of them deal the same
 */

/** The written actions left out for coming too late and never played, by their place in it */
export function neverPlayed({
  leftOut = [],
  actions,
  waits = [],
}: Pick<SimulationResult, 'leftOut' | 'actions' | 'waits'>): number[] {
  if (!leftOut.length) return []
  const played = new Set([...actions, ...waits].map((a) => a.index))
  const places = leftOut.flatMap((o) => o.actions.flatMap((a) => a.index ?? []))
  return [...new Set(places)].filter((i) => !played.has(i))
}

/** A rotation without the words all of whose actions are at `places`; undefined: there are none */
export function withoutActions(
  text: string,
  places: readonly number[],
  members: readonly RotationMember[]
): string | undefined {
  const out = new Set(places)
  let count = 0
  let isShorter = false
  const steps = rotationWords(text, members).map((step) => {
    const words = actionWords(step.words)
    const kept = words.filter((word) => {
      const from = count
      count += wordActions([word], step.characterKey).length
      for (let i = from; i < count; i++) if (!out.has(i)) return true
      return from === count
    })
    if (!kept.length || kept.length === words.length) return step
    isShorter = true
    return { ...step, words: wrapped(kept) }
  })
  const written = parseRotation(text, members).steps
  // (a block's branches are no words: their actions are counted otherwise)
  const isWhole = count === written.reduce((n, s) => n + s.actions.length, 0)
  return isShorter && isWhole ? wordsRotationText(steps) : undefined
}
