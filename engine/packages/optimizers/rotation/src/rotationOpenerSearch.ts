import type {
  RotationMember,
  RotationTimingSettings,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import {
  firstRotations,
  rotationWords,
  wordsRotationText,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationScore } from './rotationCandidate'
import type { RotationEditKinds } from './rotationEdits'
import { rotationEdits, rotationVocabulary } from './rotationEdits'
import { rewriteBurstWord } from './rotationScenarios'
import type { RotationScorer } from './rotationSearch'

/** Rounds an opener search climbs, at most, and the openers it climbs from each round */
const OPENER_ROUNDS = 3
const OPENER_KEEP = 3

/** A rotation's steps without its loop back (a last step with no words) */
const withoutLoopBack = (steps: readonly RotationWordStep[]) =>
  steps[steps.length - 1]?.words.length ? [...steps] : steps.slice(0, -1)

/**
 * The opener a fight with no energy plays when none is written: the rotation without its Bursts
 * (a step that was only one left out), as the replay plays it
 */
export function withoutBursts(
  steps: readonly RotationWordStep[]
): RotationWordStep[] {
  // (each Burst left out, in groups and fallbacks too, its own fallback in its place: "Q/N4" is N4)
  return withoutLoopBack(steps).flatMap((step) => {
    const words = step.words.flatMap((w) =>
      rewriteBurstWord(w, step.characterKey, { cadence: 0, own: true })
    )
    return words.length ? [{ ...step, words }] : []
  })
}

/**
 * Whether a search looks for a better opener, and how: where one is written, where the fight starts
 * with no energy, or where the rotations are counted from the start (the first, played from a fresh
 * start, is a rotation of its own). Counted from the start, the opener is counted as the first
 * rotation (`counted`) unless the one written is a setup played before them; with none written, the
 * search starts from the rotation as it plays first (`fromLoop`), or from no energy from it without
 * its Bursts. Undefined: none of those.
 */
export function openerPlan(
  timing: RotationTimingSettings,
  opener: string,
  zeroEnergy: boolean
): { counted: boolean; fromLoop: boolean } | undefined {
  const written = !!opener.trim()
  const fromStart = firstRotations(timing) !== undefined
  if (!written && !zeroEnergy && !fromStart) return undefined
  return {
    counted: fromStart && (!!timing.countOpener || !written),
    fromLoop: fromStart && !zeroEnergy,
  }
}

export interface OpenerSearchResult {
  /** The opener searched from, and the best found (the same when none is better) */
  from: string
  best: string
  /** Whether the best is played counted as the first rotation (else as a setup before them) */
  bestCounted: boolean
  /** Their plays with the rotation, and how much the best's estimate gains (a fraction) */
  fromScore: RotationScore
  bestScore: RotationScore
  gain: number
  played: number
}

/**
 * A rotation's opener searched for (the rotation itself kept): from the one written, else the
 * rotation as it plays first (`fromLoop`) or the one a fight with no energy plays
 * (`withoutBursts`), each round every opener one change away from the best few (`rotationEdits`
 * of the kinds it may change: other orders, a battery's Skill added, attacks left out), played
 * with the rotation (`score`'s opener, `counted` as its first rotation or before it) and ranked by
 * `estimate` (its Energy Recharge needs counted from no energy where the fight starts so), those
 * that `fit` and bring no new warning, until a round finds nothing better or `deadline`
 */
export async function searchOpeners({
  text,
  opener,
  counted = false,
  fromLoop = false,
  members,
  score,
  estimate,
  fits = () => true,
  kinds,
  constellations,
  deadline,
  isCancelled = () => false,
  onTrying,
}: {
  text: string
  opener: string
  counted?: boolean
  fromLoop?: boolean
  members: readonly RotationMember[]
  score: RotationScorer
  estimate: (score: RotationScore) => number
  /** Whether its Energy Recharge needs can be funded (`energyFits`) */
  fits?: (score: RotationScore) => boolean
  kinds: RotationEditKinds
  constellations?: Partial<Record<CharacterKey, number>>
  deadline: number
  isCancelled?: () => boolean
  /** Each opener as it is played, with its score (none: it didn't play), shown while it searches */
  onTrying?: (opener: string, score?: RotationScore) => void
}): Promise<OpenerSearchResult | undefined> {
  const stop = () => isCancelled() || Date.now() > deadline
  const loopSteps = rotationWords(text, members)
  const firstPlay = withoutLoopBack(loopSteps)
  const written = opener.trim() ? rotationWords(opener, members) : undefined
  const fromSteps =
    written ?? (fromLoop ? firstPlay : withoutBursts(loopSteps))
  if (!fromSteps.length || stop()) return undefined
  const from = wordsRotationText(fromSteps)
  type Opener = { text: string; counted: boolean }
  // (counted from the start, the first rotation may also grow past a short opener written: the
  // loop's turns after it, or alone, counted as the first rotation even where the one written is
  // a setup played before)
  const grown: Opener[] =
    written && fromLoop
      ? [[...written, ...firstPlay], firstPlay].map((steps) => ({
          text: wordsRotationText(steps),
          counted: true,
        }))
      : []
  const keyOf = (o: Opener) => `${o.counted ? 'counted' : 'setup'}:${o.text}`
  const play = async (openers: Opener[]) =>
    (
      await Promise.all(
        openers.map((o) =>
          score([text], undefined, stop, o).then((s) => {
            onTrying?.(o.text, s[0])
            return s
          })
        )
      )
    ).map(([s]) => (s && s.dps > 0 ? s : undefined))
  const fromOpener: Opener = { text: from, counted }
  const starts = [
    fromOpener,
    ...grown.filter((o) => keyOf(o) !== keyOf(fromOpener)),
  ]
  const [fromScore, ...startScores] = await play(starts)
  if (!fromScore) return undefined
  const known = new Set(fromScore.warnings)
  const kept = (s: RotationScore) =>
    fits(s) && s.warnings.every((w) => known.has(w))
  const vocabulary = rotationVocabulary(loopSteps, constellations)
  type Played = Opener & { score: RotationScore }
  const ranked = (list: Played[]) =>
    list.sort((a, b) => estimate(b.score) - estimate(a.score))
  let pool = ranked([
    { ...fromOpener, score: fromScore },
    ...starts.slice(1).flatMap((o, i) => {
      const s = startScores[i]
      return s && kept(s) ? [{ ...o, score: s }] : []
    }),
  ])
  const seen = new Set(starts.map(keyOf))
  let played = starts.length
  for (let round = 0; round < OPENER_ROUNDS && !stop(); round++) {
    const next: Opener[] = []
    for (const parent of pool.slice(0, OPENER_KEEP))
      for (const steps of rotationEdits(
        rotationWords(parent.text, members),
        vocabulary,
        { ...kinds, cadence: false }
      )) {
        const o = { text: wordsRotationText(steps), counted: parent.counted }
        if (!steps.length || seen.has(keyOf(o))) continue
        seen.add(keyOf(o))
        next.push(o)
      }
    if (!next.length) break
    const scores = await play(next)
    played += scores.length
    const best = estimate(pool[0].score)
    pool = ranked([
      ...pool,
      ...next.flatMap((o, i) => {
        const s = scores[i]
        return s && kept(s) ? [{ ...o, score: s }] : []
      }),
    ])
    if (!(estimate(pool[0].score) > best * (1 + 1e-4))) break
  }
  const [top] = pool
  return {
    from,
    best: top.text,
    bestCounted: top.counted,
    fromScore,
    bestScore: top.score,
    gain: estimate(top.score) / estimate(fromScore) - 1,
    played,
  }
}
