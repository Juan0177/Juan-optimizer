import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { solveKqmsExact } from './exactKqms.js'
import { finishScreen, kqmsAllocator, screenRolls } from './kqmsAllocator.js'
import type {
  KqmMains,
  KqmMainValues,
  KqmPiece,
  KqmRolls,
  KqmSets,
} from './pieces.js'
import { kqmRarity, OFF_SLOTS } from './pieces.js'
import type { KqmProblem, KqmScore } from './problem.js'
import { betterScore, compareScores, DEFICIT_TOL } from './problem.js'
import type { PlacedRolls } from './rolls.js'
import { placeRolls, placeRollsWithCutoff } from './rolls.js'
import { screenMains } from './screenMains.js'
import { kqmTier, MAINS_SEARCHED } from './standards.js'
import { finishTierPlan, tierPlanner } from './tierRolls.js'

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
 * one the full search would pick on a tie). A main stat Custom's own rolls are on counts as read:
 * it leaves them less room.
 */
export function distinctMains(
  problem: KqmProblem,
  mains: readonly KqmMains[]
): KqmMains[] {
  const tier = kqmTier(problem.standard)
  const pieces = tier?.pieces
  const alike =
    !pieces ||
    pieces
      .slice(2)
      .every((p) => p.lines === pieces[2].lines && p.ups === pieces[2].ups)
  const seen = new Set<string>()
  return mains.filter((m) => {
    const keys = [m.sands, m.goblet, m.circlet].map((k) =>
      problem.scales.has(k) ||
      tier?.own?.[k as SubstatKey] ||
      tier?.limits?.[k as SubstatKey]
        ? k
        : '-'
    )
    // A fixed five-star off-piece cannot trade places with a four-star piece.
    const id = m.off
      ? `${m.off}:${keys.join('+')}`
      : (alike ? keys.sort() : keys).join('+')
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

/** How far behind the best build a main stat choice's rolls are still refined (they gain less) */
const REFINED_WITHIN = 0.04

export interface KqmSetSearch {
  mains: KqmMains
  rolls: KqmRolls
  /** A tier's pieces */
  layout?: KqmPiece[]
  score: KqmScore
  /** Builds tried (main stats screened and refined) */
  tried: number
  /** True when an exact search hit a fallback budget and is not proven optimal */
  inexact?: boolean
}

/**
 * The best main stats and rolls with these sets: in quick mode every main stat choice is screened
 * with greedy rolls and the best few refined; in `exact` mode every distinct main stat choice is
 * solved globally and exactly (sorted by quick screen so the best main stat sets a tight cutoff).
 */
export function searchSet(
  problem: KqmProblem,
  sets: KqmSets,
  mains: readonly KqmMains[],
  mainValues: KqmMainValues,
  mainsSearched?: number,
  exact = false
): KqmSetSearch | undefined {
  return searchDistinctSet(
    problem,
    sets,
    distinctMains(problem, mains),
    mainValues,
    mainsSearched,
    exact
  )
}

/**
 * The quick search: every main stat choice's rolls placed together (`screenMains`), the best few
 * refined. Undefined where only whole pieces tell (Custom's set wanted rolls, and rolls as set).
 */
function searchTogether(
  problem: KqmProblem,
  sets: KqmSets,
  choices: readonly KqmMains[],
  mainValues: KqmMainValues,
  limit: number
): KqmSetSearch | undefined {
  const tier = kqmTier(problem.standard)
  if (tier?.own) return undefined
  // (four 4★ pieces: any slot may be the 5★ one)
  const mains =
    kqmRarity(sets, mainValues).four < 4
      ? choices
      : choices.flatMap((m) =>
          m.off ? m : OFF_SLOTS.map((off): KqmMains => ({ ...m, off }))
        )
  const built = (
    plans: readonly { score: KqmScore; build: () => PlacedRolls }[]
  ) => {
    const kept = [...plans]
      .sort((a, b) => compareScores(a.score, b.score))
      .slice(0, limit)
    let best: PlacedRolls | undefined
    for (const { score, build } of kept) {
      if (best && score.total < best.score.total * (1 - REFINED_WITHIN)) break
      const found = build()
      if (!best || betterScore(found.score, best.score)) best = found
    }
    return best && { ...best, tried: choices.length + kept.length }
  }
  if (!tier) {
    const allocate = kqmsAllocator(problem, sets, mainValues)
    return built(
      screenMains(mains.map(allocate)).map((screen) => ({
        score: screen.score,
        build: () => finishScreen(screen, true),
      }))
    )
  }
  const plan = tierPlanner(problem, sets, mainValues, tier)
  return (
    plan &&
    built(
      screenMains(mains.map(plan)).map((screen) => ({
        score: screen.score,
        build: () => finishTierPlan(screen, sets, mainValues, tier),
      }))
    )
  )
}

export function searchDistinctSet(
  problem: KqmProblem,
  sets: KqmSets,
  choices: readonly KqmMains[],
  mainValues: KqmMainValues,
  mainsSearched?: number,
  exact = false
): KqmSetSearch | undefined {
  const limit = mainsSearched ?? (exact ? choices.length : MAINS_SEARCHED)
  const four = kqmRarity(sets, mainValues).four
  if (!exact) {
    const quick = searchTogether(problem, sets, choices, mainValues, limit)
    if (quick) return quick
  }
  const fourStar = exact && limit >= choices.length && four >= 4
  // Four-star sets can choose a different off-piece during refinement.
  const allocate =
    four < 4 && !kqmTier(problem.standard)
      ? kqmsAllocator(problem, sets, mainValues)
      : undefined
  const screenScore = (m: KqmMains): KqmScore => {
    if (fourStar && !m.off) {
      const repOff = m.sands === 'enerRech_' ? 'sands' : 'circlet'
      const s = placeRolls(
        problem,
        sets,
        { ...m, off: repOff },
        mainValues,
        false
      ).score
      if (s.deficit <= DEFICIT_TOL || repOff === 'sands') return s
      return placeRolls(
        problem,
        sets,
        { ...m, off: 'sands' },
        mainValues,
        false
      ).score
    }
    return placeRolls(problem, sets, m, mainValues, false).score
  }
  const screens = allocate && choices.map((m) => screenRolls(allocate(m)))
  const kept = (
    screens?.map((screen) => ({
      mains: screen.plan.mains,
      screen,
      score: screen.score,
    })) ??
    choices.map((mains) => ({
      mains,
      screen: undefined,
      score: screenScore(mains),
    }))
  )
    .sort((a, b) => compareScores(a.score, b.score))
    .slice(0, limit)
  let best: KqmSetSearch | undefined
  let inexact = false
  const markInexact = () => {
    inexact = true
  }
  for (const { mains: m, score: quickScore, screen } of kept) {
    // (with four 4★ pieces, its main stats come back with the 5★ off-piece's slot)
    // (none: main stats no layout of Custom's set wanted rolls fits, or none better in `exact`)
    const found: PlacedRolls | undefined = screen
      ? solveKqmsExact(screen.plan, sets, mainValues, best?.score, screen)
      : placeRollsWithCutoff(
          problem,
          sets,
          m,
          mainValues,
          true,
          exact,
          exact ? best?.score : undefined,
          exact ? quickScore : undefined,
          exact ? markInexact : undefined
        )
    if (!found) continue
    if (found.inexact) inexact = true
    const { rolls, score, mains: placed, layout } = found
    if (!best || betterScore(score, best.score))
      best = {
        mains: placed,
        rolls,
        ...(layout && { layout }),
        score,
        tried: 0,
      }
  }
  if (best) {
    best.tried = choices.length + kept.length
    if (inexact) best.inexact = true
  }
  return best
}
