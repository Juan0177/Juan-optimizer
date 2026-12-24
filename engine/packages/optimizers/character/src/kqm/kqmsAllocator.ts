import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { KqmMains, KqmMainValues, KqmRolls, KqmSets } from './pieces.js'
import { fourStarSlots, kqmRarity, kqmRollCaps, slotMains } from './pieces.js'
import type { KqmProblem, KqmScore } from './problem.js'
import { betterScore, scoreAt } from './problem.js'
import { refineRollVector } from './refineRolls.js'
import type { PlannedRolls, RollPlan } from './rollMoves.js'
import { RollRoom } from './rollRoom.js'
import { KQM_FIXED_ROLLS, KQM_SUBSTAT_ROLLS } from './standards.js'
import { SUBSTAT_INDEX } from './tierPacking.js'
import { createTryList } from './tries.js'

/** The active columns and roll sizes are shared by every main choice for this set. */
export function kqmsAllocator(
  problem: KqmProblem,
  sets: KqmSets,
  mainValues: KqmMainValues
) {
  const { rolls: budget, subScale, four } = kqmRarity(sets, mainValues)
  const keys = allSubstatKeys.filter((k) => problem.scales.has(k))
  const columns = keys.map((k) => problem.columnOf(k))
  const rows = keys.map((k) => SUBSTAT_INDEX[k])
  const steps = keys.map((k) => KQM_SUBSTAT_ROLLS[k] * subScale)
  const rollVals = allSubstatKeys.map((k) => KQM_SUBSTAT_ROLLS[k] * subScale)
  const fixed = problem.statsOf(sets)
  for (let i = 0; i < columns.length; i++) {
    if (columns[i] >= 0) fixed[columns[i]] = KQM_FIXED_ROLLS * steps[i]
  }
  return (mains: KqmMains) => {
    const caps = kqmRollCaps(mains)
    const baseStats = new Float64Array(fixed)
    const slots = slotMains(mains)
    const small = fourStarSlots(four, mains)
    for (let i = 0; i < slots.length; i++) {
      const key = slots[i]
      const column = problem.columnOf(key)
      if (column >= 0)
        baseStats[column] +=
          (small[i] ? mainValues.fourStarMains : mainValues)?.[key] ?? 0
    }
    const limits = keys.map((k) => caps[k])
    return {
      problem,
      mains,
      baseStats,
      caps,
      limits,
      budget,
      keys,
      columns,
      rows,
      steps,
      rollVals,
    }
  }
}

export type Allocation = ReturnType<ReturnType<typeof kqmsAllocator>>

/** Keep the winning counts for refinement without materializing a build for every screen. */
export function screenRolls<P extends RollPlan>(plan: P): PlannedRolls<P> {
  const { problem, baseStats, budget, columns, rows, steps, limits } = plan
  const stats = new Float64Array(baseStats)
  const counts = new Int32Array(columns.length)
  let score: KqmScore | undefined
  let best = -1
  let bestScore: KqmScore | undefined
  const list = createTryList(problem.tries, (i, total, deficit) => {
    const own = { total, deficit }
    if (bestScore && !betterScore(own, bestScore)) return
    best = i
    bestScore = own
  })
  list.from(baseStats)
  const room = plan.most && new RollRoom(plan.most)
  let remaining = budget
  for (; remaining > 0; remaining--) {
    best = -1
    bestScore = undefined
    for (let i = 0; i < columns.length; i++) {
      if (counts[i] >= limits[i] || (room && room.of(i) < 1)) continue
      list.set(rows[i], baseStats[columns[i]] + (counts[i] + 1) * steps[i])
      list.add(i)
    }
    list.finish()
    if (best < 0) break
    counts[best]++
    room?.add(best, 1)
    const value = baseStats[columns[best]] + counts[best] * steps[best]
    stats[columns[best]] = value
    list.keep(rows[best], value)
    score = bestScore
  }
  return {
    plan,
    counts,
    stats,
    remaining,
    score: score ?? scoreAt(problem, stats),
  }
}

export type ScreenedRolls = PlannedRolls<Allocation>

/** Consumes the screen once, after sorting. */
export function refineScreen(screen: ScreenedRolls) {
  const { plan, stats, counts, score } = screen
  if (counts.length < 2) return score
  return refineRollVector(
    plan.problem,
    plan.baseStats,
    stats,
    counts,
    plan.columns,
    plan.steps,
    plan.limits,
    undefined,
    score
  )
}

export function finishScreen(screen: ScreenedRolls, refine: boolean) {
  const { plan, counts } = screen
  const { keys, caps, mains } = plan
  const score = refine ? refineScreen(screen) : screen.score
  const rolls: KqmRolls = {}
  for (let i = 0; i < keys.length; i++)
    if (counts[i]) rolls[keys[i]] = counts[i]
  // KQMS spends leftover rolls on unread stats when every active stat is capped.
  let remaining = screen.remaining
  for (const key of allSubstatKeys) {
    if (!remaining) break
    const count = Math.min(remaining, caps[key] - (rolls[key] ?? 0))
    if (count > 0) {
      rolls[key] = (rolls[key] ?? 0) + count
      remaining -= count
    }
  }
  return { mains, rolls, score }
}
