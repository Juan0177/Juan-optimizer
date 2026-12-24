import { kqmsAllocator } from './kqmsAllocator.js'
import type { KqmMains, KqmMainValues, KqmRolls, KqmSets } from './pieces.js'
import { kqmRarity } from './pieces.js'
import type { KqmProblem, KqmScore } from './problem.js'
import { betterScore, compareScores, DEFICIT_TOL, UNMADE } from './problem.js'
import type { Choice, RollPlan } from './rollMoves.js'
import { createClimber, othersOf, placedAs } from './rollMoves.js'
import { distinctMains } from './search.js'
import { kqmTier } from './standards.js'
import { tierPlanner } from './tierRolls.js'

/** How far behind the best build a set's is still worked out… */
const SETS_WITHIN = 0.03
/** …and may be with the main stats of the build it starts from, for others to be tried */
const START_WITHIN = 0.12

/**
 * How good a build with each of these sets gets, about: the main stats of `from` or one of them
 * changed, its rolls exchanged until no exchange helps. A set whose ceiling is too far behind the
 * best build is as good as it was when that showed.
 */
export function screenSets(
  problem: KqmProblem,
  combos: readonly KqmSets[],
  mains: readonly KqmMains[],
  from: { mains: KqmMains; rolls: KqmRolls },
  mainValues: KqmMainValues
): KqmScore[] {
  if (!combos.length) return []
  const near = distinctMains(problem, [
    from.mains,
    ...mains.filter(
      (m) =>
        Number(m.sands !== from.mains.sands) +
          Number(m.goblet !== from.mains.goblet) +
          Number(m.circlet !== from.mains.circlet) ===
        1
    ),
  ])
  const tier = kqmTier(problem.standard)
  const plansOf = combos.map((sets) => {
    // (Custom's rolls as set, or with limits: about as KQMS places them)
    const plan: (m: KqmMains) => RollPlan =
      (tier && !tier.own && tierPlanner(problem, sets, mainValues, tier)) ||
      kqmsAllocator(problem, sets, mainValues)
    const small = kqmRarity(sets, mainValues).four >= 4
    return (m: KqmMains) =>
      plan(small ? { ...m, off: givesEnergy(m) ? 'sands' : 'circlet' } : m)
  })
  const plan = plansOf[0](from.mains)
  const othersIn = othersOf(plan)
  const choiceOf = (set: number, m: KqmMains): Choice & { set: number } => {
    const plan = plansOf[set](m)
    const counts = placedAs(plan, from.rolls)
    return {
      set,
      plan,
      counts,
      left: counts.reduce((left, n) => left - n, plan.budget),
      score: UNMADE,
      others: othersIn(plan),
    }
  }
  const { scoreAll, climb } = createClimber(plan, combos.length * near.length)
  const scores: KqmScore[] = combos.map(() => UNMADE)
  let best = UNMADE
  /**
   * Works these builds out, the best first: the sets of those that may be this near the best, or
   * be once other main stats meet what they lack
   */
  const workOut = (choices: (Choice & { set: number })[], within: number) => {
    const may: number[] = []
    for (const choice of choices.sort((a, b) =>
      compareScores(a.score, b.score)
    )) {
      const than = {
        total: best.total * (1 - within),
        deficit: best.deficit,
      }
      const near = climb(choice, than)
      const { score, set } = choice
      if (near || score.deficit > DEFICIT_TOL) may.push(set)
      if (betterScore(score, scores[set])) scores[set] = score
      if (betterScore(score, best)) best = score
    }
    return may
  }
  const starts = combos.map((_, set) => choiceOf(set, from.mains))
  scoreAll(starts)
  const other = workOut(starts, START_WITHIN).flatMap((set) =>
    near.slice(1).map((m) => choiceOf(set, m))
  )
  other.sort((a, b) => (a.others < b.others ? -1 : a.others > b.others ? 1 : 0))
  scoreAll(other)
  // (one short of Energy Recharge sorts last, and may be the best once its rolls have moved)
  const kept = new Map<string, Choice & { set: number }>()
  for (const choice of other) {
    const id = `${choice.set}|${givesEnergy(choice.plan.mains)}`
    const known = kept.get(id)
    if (!known || betterScore(choice.score, known.score)) kept.set(id, choice)
  }
  workOut([...kept.values()], SETS_WITHIN)
  return scores
}

const givesEnergy = ({ sands }: KqmMains) => sands === 'enerRech_'
