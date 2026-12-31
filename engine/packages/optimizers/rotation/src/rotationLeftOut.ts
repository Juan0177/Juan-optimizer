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

/** The strings cut short each time they are played, by place: the most of each that is played */
export function neverWhole({
  leftOut = [],
  actions,
}: Pick<SimulationResult, 'leftOut' | 'actions'>): Record<number, string> {
  const cuts = leftOut.flatMap((o) => o.actions.filter((a) => a.hits))
  const most: Record<number, string> = {}
  for (const i of new Set(cuts.flatMap((a) => a.index ?? []))) {
    const hits = cuts.flatMap((a) => (a.index === i && a.hits) || [])
    const plays = actions.filter((a) => a.index === i)
    const longest = plays[hits.indexOf(Math.max(...hits))]
    if (longest && hits.length === plays.length) most[i] = longest.text
  }
  return most
}

/**
 * A rotation without the words all of whose actions are at `places`, and with `cut`'s words for the
 * strings at theirs; undefined: there are none
 */
export function withoutActions(
  text: string,
  places: readonly number[],
  members: readonly RotationMember[],
  cut: Readonly<Record<number, string>> = {}
): string | undefined {
  const out = new Set(places)
  let count = 0
  let isShorter = false
  const steps = rotationWords(text, members).map((step) => {
    const words = actionWords(step.words)
    const kept = words.flatMap((word) => {
      const from = count
      count += wordActions([word], step.characterKey).length
      if (count === from + 1 && cut[from]) return [cut[from]]
      for (let i = from; i < count; i++) if (!out.has(i)) return [word]
      return from === count ? [word] : []
    })
    if (!kept.length || kept.join() === words.join()) return step
    isShorter = true
    return { ...step, words: wrapped(kept) }
  })
  const written = parseRotation(text, members).steps
  // (a block's branches are no words: their actions are counted otherwise)
  const isWhole = count === written.reduce((n, s) => n + s.actions.length, 0)
  return isShorter && isWhole ? wordsRotationText(steps) : undefined
}
