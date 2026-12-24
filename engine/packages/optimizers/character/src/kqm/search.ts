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
import { betterScore, compareScores, DEFICIT_TOL, withSets } from './problem.js'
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
  const readAs = (k: string) =>
    problem.scales.has(k) ||
    tier?.own?.[k as SubstatKey] ||
    tier?.limits?.[k as SubstatKey]
      ? k
      : '-'
  return mains.filter((m) => {
    const keys = OFF_SLOTS.map((slot) => readAs(m[slot]))
    let id = keys.join('+')
    if (!alike) id = `${m.off}:${id}`
    else {
      // (among four 4★ pieces, the 5★ one cannot trade places with the others)
      const five = m.off ? keys.splice(OFF_SLOTS.indexOf(m.off), 1)[0] : ''
      id = `${five}:${keys.sort().join('+')}`
    }
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

/** The builds these main stats make: with four 4★ pieces, one for each slot the 5★ one can have */
function buildsOf(
  problem: KqmProblem,
  sets: KqmSets,
  choices: readonly KqmMains[],
  mainValues: KqmMainValues
): readonly KqmMains[] {
  if (kqmRarity(sets, mainValues).four < 4) return choices
  return distinctMains(
    problem,
    choices.flatMap((m) =>
      m.off ? m : OFF_SLOTS.map((off) => ({ ...m, off }))
    )
  )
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
 * refined. Undefined for Custom's rolls as set, and where it finds none within its limits.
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
  const mains = buildsOf(problem, sets, choices, mainValues)
  const built = (
    plans: readonly {
      score: KqmScore
      build: () => PlacedRolls | undefined
    }[]
  ) => {
    const kept = [...plans]
      .sort((a, b) => compareScores(a.score, b.score))
      .slice(0, limit)
    let best: PlacedRolls | undefined
    for (const { score, build } of kept) {
      if (
        best &&
        best.score.deficit <= score.deficit + DEFICIT_TOL &&
        score.total < best.score.total * (1 - REFINED_WITHIN)
      )
        break
      const found = build()
      if (found && (!best || betterScore(found.score, best.score))) best = found
    }
    // (counts that promised more than whole pieces hold: each main stat choice by itself)
    if (best && best.score.deficit > kept[0].score.deficit + DEFICIT_TOL)
      return undefined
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
  const planOf = tierPlanner(problem, sets, mainValues, tier)
  return built(
    screenMains(mains.map(planOf)).map((screen) => ({
      score: screen.score,
      build: () =>
        finishTierPlan(screen, sets, mainValues) ??
        placeRollsWithCutoff(problem, sets, screen.plan.mains, mainValues),
    }))
  )
}

/** For a main stat choice's rolls not placed yet: only looked at where its ceiling is above the best */
const NOT_PLACED: KqmScore = { total: 0, deficit: 0 }

/**
 * The exact search, from the quick one's build: that is nearly always the best there is, and most
 * main stat choices cannot reach it whatever their rolls, so that few are solved.
 */
function searchFrom(
  quick: KqmSetSearch,
  problem: KqmProblem,
  sets: KqmSets,
  choices: readonly KqmMains[],
  mainValues: KqmMainValues
): KqmSetSearch {
  const allocate =
    kqmRarity(sets, mainValues).four < 4 && !kqmTier(problem.standard)
      ? kqmsAllocator(problem, sets, mainValues)
      : undefined
  let best: Omit<KqmSetSearch, 'tried'> = quick
  let inexact = false
  const markInexact = () => {
    inexact = true
  }
  for (const m of buildsOf(problem, sets, choices, mainValues)) {
    const found: PlacedRolls | undefined = allocate
      ? solveKqmsExact(allocate(m), sets, mainValues, best.score)
      : placeRollsWithCutoff(
          problem,
          sets,
          m,
          mainValues,
          true,
          true,
          best.score,
          NOT_PLACED,
          markInexact
        )
    if (found?.inexact) inexact = true
    if (!found || !betterScore(found.score, best.score)) continue
    const { rolls, score, mains, layout } = found
    best = { mains, rolls, ...(layout && { layout }), score }
  }
  return {
    ...best,
    tried: quick.tried + choices.length,
    ...(inexact && { inexact }),
  }
}

export function searchDistinctSet(
  whole: KqmProblem,
  sets: KqmSets,
  mains: readonly KqmMains[],
  mainValues: KqmMainValues,
  mainsSearched?: number,
  exact = false
): KqmSetSearch | undefined {
  const problem = withSets(whole, sets)
  const choices = problem === whole ? mains : distinctMains(problem, mains)
  const limit = mainsSearched ?? (exact ? choices.length : MAINS_SEARCHED)
  const four = kqmRarity(sets, mainValues).four
  if (!exact || limit >= choices.length) {
    const quick = searchTogether(
      problem,
      sets,
      choices,
      mainValues,
      exact ? MAINS_SEARCHED : limit
    )
    if (quick)
      return exact
        ? searchFrom(quick, problem, sets, choices, mainValues)
        : quick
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
