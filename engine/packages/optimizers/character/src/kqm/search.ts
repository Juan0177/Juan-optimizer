import type {
  KqmMains,
  KqmMainValues,
  KqmPiece,
  KqmRolls,
  KqmSets,
} from './pieces.js'
import type { KqmProblem, KqmScore } from './problem.js'
import { betterScore, compareScores } from './problem.js'
import { placeRolls } from './rolls.js'
import { kqmTier, MAINS_SEARCHED } from './standards.js'

/*
 * The KQM search kernel (this file, `standards`, `pieces`, `problem` and `rolls`): a member's
 * free rolls, main stats and sets for one compiled problem (the team's damage as a function of
 * that member's artifact stats). It has no database or sheet code, so that it also runs in the
 * KQM workers (`worker.ts`).
 */

/**
 * Main stat choices that score the same for this problem count once: a main stat nothing reads
 * (an HP% sands for an ATK scaler) is as good as any other unread one, and the three slots' main
 * stats in another order are the same build, unless the tier gives the slots different rolls (a
 * Custom one whose rolls do not split evenly over five pieces). The first of each kind is kept (the
 * one the full search would pick on a tie).
 */
export function distinctMains(
  problem: KqmProblem,
  mains: readonly KqmMains[]
): KqmMains[] {
  const pieces = kqmTier(problem.standard)?.pieces
  const alike =
    !pieces ||
    pieces
      .slice(2)
      .every((p) => p.lines === pieces[2].lines && p.ups === pieces[2].ups)
  const seen = new Set<string>()
  return mains.filter((m) => {
    const keys = [m.sands, m.goblet, m.circlet].map((k) =>
      problem.scales.has(k) ? k : '-'
    )
    const id = (alike ? keys.sort() : keys).join('+')
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

export interface KqmSetSearch {
  mains: KqmMains
  rolls: KqmRolls
  /** A tier's pieces */
  layout?: KqmPiece[]
  score: KqmScore
  /** Builds tried (main stats screened and refined) */
  tried: number
}

/**
 * The best main stats and rolls with these sets: every main stat choice screened with greedy
 * rolls, the best few searched with rolls moved
 */
export function searchSet(
  problem: KqmProblem,
  sets: KqmSets,
  mains: readonly KqmMains[],
  mainValues: KqmMainValues,
  mainsSearched = MAINS_SEARCHED
): KqmSetSearch | undefined {
  const choices = distinctMains(problem, mains)
  const kept = choices
    // Allocate the roll budget before screening: an ATK sands can satisfy ER via substats.
    .map((m) => ({
      mains: m,
      score: placeRolls(problem, sets, m, mainValues, false).score,
    }))
    .sort((a, b) => compareScores(a.score, b.score))
    .slice(0, mainsSearched)
  let best: KqmSetSearch | undefined
  for (const { mains: m } of kept) {
    // (with four 4★ pieces, its main stats come back with the 5★ off-piece's slot)
    const {
      rolls,
      score,
      mains: placed,
      layout,
    } = placeRolls(problem, sets, m, mainValues)
    if (!best || betterScore(score, best.score))
      best = {
        mains: placed,
        rolls,
        ...(layout && { layout }),
        score,
        tried: 0,
      }
  }
  if (best) best.tried = choices.length + kept.length
  return best
}
