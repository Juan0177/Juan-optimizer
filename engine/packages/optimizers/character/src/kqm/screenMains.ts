import { screenRolls } from './kqmsAllocator.js'
import { betterScore, compareScores, DEFICIT_TOL, UNMADE } from './problem.js'
import type { Choice, PlannedRolls, RollPlan } from './rollMoves.js'
import { createClimber, othersOf } from './rollMoves.js'

/** A main stat choice whose damage starts this far under the best build's is left out */
const START_WITHIN = 0.2
/** As much as a ceiling can read too low */
const CEILING_SLACK = 0.005

/**
 * The best rolls of a set's main stat choices, but for those that cannot be the best.
 * One choice is solved (`screenRolls`) and the others start from its rolls, since the best rolls
 * change little with the main stats. A choice whose ceiling (`createClimber`) is under the best
 * build is left out; the rest exchange rolls until no exchange helps. None is found where no five
 * pieces hold such rolls (`RollPlan.fits`).
 */
export function screenMains<P extends RollPlan>(
  plans: readonly P[]
): PlannedRolls<P>[] {
  if (plans.length < 3 || plans[0].columns.length < 2)
    return plans
      .map((plan) => screenRolls(plan))
      .filter(({ plan, counts }) => !plan.fits || plan.fits(counts))
  const { columns, steps } = plans[0]
  const n = columns.length

  const othersIn = othersOf(plans[0])
  const choices = plans
    .map(
      (plan): Choice<P> => ({
        plan,
        counts: new Int32Array(n),
        left: plan.budget,
        score: { total: 0, deficit: 0 },
        others: othersIn(plan),
      })
    )
    .sort((a, b) => (a.others < b.others ? -1 : a.others > b.others ? 1 : 0))
  const { scoreAll, climb, fit, forget, startsFrom } = createClimber(
    plans[0],
    choices.length
  )

  for (const choice of choices) dealEvenly(choice)
  scoreAll(choices)
  const first = choices.reduce((a, b) =>
    betterScore(b.score, a.score) ? b : a
  )
  const solved = screenRolls(first.plan)
  forget()
  first.counts = solved.counts
  first.left = solved.remaining
  first.score = solved.score
  let best = solved.score

  const found: Choice<P>[] = []
  if (fit(first)) found.push(first)
  else best = UNMADE
  const rest = choices.filter((choice) => choice !== first)
  const startAt = startsFrom(first)
  for (const choice of rest) {
    if (startAt) {
      choice.left = startAt(choice.plan, choice.counts)
      continue
    }
    choice.left = choice.plan.budget
    for (let k = 0; k < n; k++) {
      choice.counts[k] = Math.min(first.counts[k], choice.plan.limits[k])
      choice.left -= choice.counts[k]
    }
  }
  scoreAll(rest)
  rest.sort((a, b) => compareScores(a.score, b.score))

  for (const choice of rest) {
    const { total, deficit } = choice.score
    if (deficit <= DEFICIT_TOL && total < best.total * (1 - START_WITHIN))
      continue
    if (
      !climb(choice, {
        total: best.total * (1 - CEILING_SLACK),
        deficit: best.deficit,
      })
    )
      continue
    if (!fit(choice)) continue
    found.push(choice)
    if (betterScore(choice.score, best)) best = choice.score
  }
  return found.map(({ plan, counts, left, score }) => {
    const own = new Float64Array(plan.baseStats)
    for (let k = 0; k < n; k++) own[columns[k]] += counts[k] * steps[k]
    return { plan, counts, stats: own, remaining: left, score }
  })
}

/** A choice's rolls dealt out one of each substat at a time */
function dealEvenly(choice: Choice) {
  const { counts, plan } = choice
  for (let dealt = true; dealt && choice.left; ) {
    dealt = false
    for (let k = 0; k < counts.length && choice.left; k++)
      if (counts[k] < plan.limits[k]) {
        counts[k]++
        choice.left--
        dealt = true
      }
  }
}
