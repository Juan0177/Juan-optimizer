import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import { solveKqmsExact } from './exactKqms.js'
import { solveTierExact } from './exactTier.js'
import { finishScreen, kqmsAllocator, screenRolls } from './kqmsAllocator.js'
import { ownLayout, packOwnRolls } from './ownRolls.js'
import type {
  KqmMains,
  KqmMainValues,
  KqmPiece,
  KqmRolls,
  KqmSets,
} from './pieces.js'
import { kqmRarity, kqmStatValues, OFF_SLOTS, slotMains } from './pieces.js'
import type { KqmProblem, KqmScore } from './problem.js'
import {
  betterScore,
  compareScores,
  DEFICIT_TOL,
  scoreAt,
  UNMADE,
} from './problem.js'
import type { KqmStandard, KqmTier } from './standards.js'
import { kqmStandardId, kqmTier } from './standards.js'
import { pieceRolls, pieceSpecs } from './tierPacking.js'
import { placeTierRolls } from './tierRolls.js'

export interface PlacedRolls {
  rolls: KqmRolls
  score: KqmScore
  mains: KqmMains
  layout?: KqmPiece[]
  /** True when an exact search hit a fallback budget and is not proven optimal */
  inexact?: boolean
}

/**
 * The free rolls for these sets and main stats: greedily, the requirements first, then each roll
 * where it adds most; then refined (1-for-1 and 2-for-2 roll-vector / cross-piece exchanges), or
 * solved globally and exactly when `exact` is true.
 */
export function placeRolls(
  problem: KqmProblem,
  sets: KqmSets,
  given: KqmMains,
  mainValues: KqmMainValues,
  refine = true,
  exact = false
): PlacedRolls {
  return (
    placeRollsWithCutoff(problem, sets, given, mainValues, refine, exact) ?? {
      rolls: {},
      score: UNMADE,
      mains: given,
    }
  )
}

/**
 * Like `placeRolls`, but when `exact` is true and `cutoff` is given, returns `undefined` if no
 * feasible roll allocation on `given` can beat `cutoff`.
 */
export function placeRollsWithCutoff(
  problem: KqmProblem,
  sets: KqmSets,
  given: KqmMains,
  mainValues: KqmMainValues,
  refine = true,
  exact = false,
  cutoff?: KqmScore,
  quickScore?: KqmScore,
  onInexact?: () => void,
  nonMonoBudget?: number
): PlacedRolls | undefined {
  const rarity = kqmRarity(sets, mainValues)
  // four 4★ pieces: each slot tried as the one 5★ off-piece, the best kept
  if (rarity.four >= 4 && !given.off) {
    // In exact mode, order 5★ off-slots best-first only when no tight cutoff eliminates this main
    // (avoids wasting 5 greedy screens on non-competitive main stats whose exact root UB prunes).
    const shouldSortOffs =
      exact &&
      (!cutoff ||
        cutoff.deficit > DEFICIT_TOL ||
        !quickScore ||
        (quickScore.deficit <= cutoff.deficit + DEFICIT_TOL &&
          quickScore.total >= cutoff.total - Math.abs(cutoff.total) * 0.02))
    const slots = shouldSortOffs
      ? OFF_SLOTS.map((off) => ({
          off,
          score:
            placeRollsWithCutoff(
              problem,
              sets,
              { ...given, off },
              mainValues,
              false,
              false
            )?.score ?? UNMADE,
        })).sort((a, b) => compareScores(a.score, b.score))
      : OFF_SLOTS.map((off) => ({ off, score: quickScore }))
    let best: PlacedRolls | undefined
    let runningCutoff = cutoff
    let inexact = false
    const markInexact = () => {
      inexact = true
      onInexact?.()
    }
    for (const { off, score: slotQuick } of slots) {
      const found = placeRollsWithCutoff(
        problem,
        sets,
        { ...given, off },
        mainValues,
        refine,
        exact,
        runningCutoff,
        slotQuick,
        markInexact,
        nonMonoBudget
      )
      if (found?.inexact) markInexact()
      if (found && (!best || betterScore(found.score, best.score))) {
        best = found
        if (exact) runningCutoff = found.score
      }
    }
    return best && inexact && !best.inexact ? { ...best, inexact: true } : best
  }
  const tier = kqmTier(problem.standard)
  if (tier?.own) return placeOwnRolls(problem, sets, given, mainValues, tier)
  if (tier) {
    if (exact) {
      // Only pay for a refined warm start when no cutoff exists (first main stat) or competitive
      return solveTierExact(
        problem,
        sets,
        given,
        mainValues,
        tier,
        (pairwise = false) => {
          const warm = placeTierRolls(
            problem,
            sets,
            given,
            mainValues,
            tier,
            true,
            pairwise
          )
          return warm.feasible ? warm : undefined
        },
        cutoff,
        quickScore,
        onInexact,
        nonMonoBudget
      )
    }
    const placed = placeTierRolls(
      problem,
      sets,
      given,
      mainValues,
      tier,
      refine
    )
    if (placed.feasible) return placed
    // (Custom's set wanted rolls the greedy could not hold: the exact search finds a layout that
    // holds them, or there is none)
    return solveTierExact(
      problem,
      sets,
      given,
      mainValues,
      tier,
      () => undefined
    )
  }
  const plan = kqmsAllocator(problem, sets, mainValues)(given)
  return exact
    ? solveKqmsExact(plan, sets, mainValues, cutoff)
    : finishScreen(screenRolls(plan), refine)
}

/** Custom's own rolls laid on pieces, per standard, main stats and 4★ pieces (none: no room) */
const ownPacks = new Map<string, KqmPiece[] | null>()

/**
 * Custom's own rolls with these sets and main stats, nothing placed: laid on pieces the game can
 * make (none when these main stats leave no room for them), each roll at the set's average rarity
 * (a 4★ piece's 0.8, as KQMS counts them)
 */
function placeOwnRolls(
  problem: KqmProblem,
  sets: KqmSets,
  mains: KqmMains,
  mainValues: KqmMainValues,
  tier: KqmTier
): PlacedRolls | undefined {
  const own = tier.own!
  const specs = pieceSpecs(sets, mains, mainValues, tier)
  const key = `${kqmStandardId(problem.standard)}|${slotMains(mains)}|${specs.map((s) => s.scale)}`
  let layout = ownPacks.get(key)
  if (layout === undefined) {
    const packed = packOwnRolls(
      specs.map((s) => ({
        eligible: s.eligible,
        ups: s.wantedUps + s.randomUps,
      })),
      own
    )
    layout = packed ? ownLayout(packed) : null
    if (ownPacks.size > 4096) ownPacks.clear()
    ownPacks.set(key, layout)
  }
  if (!layout) return undefined
  const { subScale } = kqmRarity(sets, mainValues)
  const rolls: KqmRolls = {}
  for (const k of allSubstatKeys) if (own[k]) rolls[k] = own[k]! * subScale
  const stats = problem.statsOf(
    kqmStatValues(
      { sets, mains, rolls, standard: problem.standard },
      mainValues
    )
  )
  return { rolls, score: scoreAt(problem, stats), mains, layout }
}

/** A tier's rolls per substat, from its pieces (see `KqmRolls`) */
export function kqmTierRolls(
  layout: readonly KqmPiece[],
  sets: KqmSets,
  mains: KqmMains,
  mainValues: KqmMainValues,
  standard: KqmStandard,
  /** The stats the build reads (its random rolls go on the others) */
  read?: ReadonlySet<SubstatKey>
): KqmRolls {
  const tier = kqmTier(standard)
  if (!tier) return {}
  const specs = pieceSpecs(sets, mains, mainValues, tier, read)
  const sum = new Float64Array(allSubstatKeys.length)
  const one = new Float64Array(allSubstatKeys.length)
  layout.forEach((piece, i) => {
    pieceRolls(piece, specs[i], one, true)
    for (let j = 0; j < sum.length; j++) sum[j] += one[j]
  })
  const rolls: KqmRolls = {}
  allSubstatKeys.forEach((k, j) => {
    if (sum[j] > 1e-12) rolls[k] = sum[j]
  })
  return rolls
}

/**
 * Of a tier's rolls, those it chose: each wanted line's roll and the upgrades placed on it (a 4★
 * piece's at 0.8). The rest are its random lines' and random upgrades'.
 */
export function kqmWantedRolls(
  layout: readonly KqmPiece[],
  sets: KqmSets,
  mains: KqmMains,
  mainValues: KqmMainValues,
  standard: KqmStandard
): KqmRolls {
  const tier = kqmTier(standard)
  if (!tier) return {}
  const specs = pieceSpecs(sets, mains, mainValues, tier)
  const rolls: KqmRolls = {}
  layout.forEach((piece, i) => {
    for (const k of piece.lines)
      rolls[k] = (rolls[k] ?? 0) + (1 + (piece.ups[k] ?? 0)) * specs[i].scale
  })
  return rolls
}
