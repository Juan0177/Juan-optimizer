import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { KqmMains, KqmRolls } from './pieces.js'
import type { KqmProblem, KqmScore } from './problem.js'
import { betterScore, DEFICIT_TOL } from './problem.js'
import { RollRoom } from './rollRoom.js'
import { createTryList } from './tries.js'

/** Rolls exchanged at a time */
const TOGETHER = [1, 2, 4]

/** A set and main stats to place rolls on */
export interface RollPlan {
  problem: KqmProblem
  mains: KqmMains
  /** The stats without the rolls placed */
  baseStats: Float64Array
  /** The rolls to place, and the most each substat takes */
  budget: number
  limits: ArrayLike<number>
  /** Each substat's column in the stats, its row in the tries and what a roll adds */
  columns: readonly number[]
  rows: readonly number[]
  steps: readonly number[]
  /** What a roll counted here is worth, of a 5★ piece's (absent: 1) */
  unit?: number
  /** The most rolls each set of substats can have together (absent: `limits` and `budget` alone) */
  most?: Float64Array
  /** Whether five pieces can hold these rolls (absent: always, within the limits) */
  fits?: (counts: Int32Array) => boolean
  /** Rolls each substat must have, in `baseStats` already and not in the counts (absent: none) */
  least?: readonly number[]
}

/** A plan's rolls as placed so far */
export interface PlannedRolls<P extends RollPlan = RollPlan> {
  plan: P
  counts: Int32Array
  stats: Float64Array
  /** Rolls no substat had room for */
  remaining: number
  score: KqmScore
}

/** A build of a set and main stats whose rolls move */
export interface Choice<P extends RollPlan = RollPlan> {
  plan: P
  counts: Int32Array
  /** Rolls its caps left no room for (under 0: more placed than it has) */
  left: number
  score: KqmScore
  /** The stats no roll changes: a build with the same ones is scored along with it */
  others: string
}

/** A build's rolls on another plan, the substats with the most first where they share room */
export function placedAs(plan: RollPlan, rolls: KqmRolls): Int32Array {
  const { rows, limits, most, unit = 1, least } = plan
  const counts = Int32Array.from(rows, (row, k) => {
    const own = Math.round((rolls[allSubstatKeys[row]] ?? 0) / unit)
    return Math.min(Math.max(0, own - (least?.[k] ?? 0)), limits[k])
  })
  if (!most) return counts
  const room = new RollRoom(most)
  for (const k of [...counts.keys()].sort((a, b) => counts[b] - counts[a])) {
    counts[k] = Math.max(0, Math.min(counts[k], room.of(k)))
    room.add(k, counts[k])
  }
  return counts
}

/** The stats no roll changes, as text to tell apart */
export function othersOf({ problem, columns }: RollPlan) {
  const rolled = new Set(columns)
  const others = problem.columns.flatMap((_, c) => (rolled.has(c) ? [] : c))
  return ({ baseStats }: RollPlan) => others.map((c) => baseStats[c]).join()
}

/**
 * Moves builds of one problem to their best rolls, up to `most` builds scored at once.
 * What one more and one less of each substat does tells how far exchanges can take a build:
 * damage is a product of sums, whose logarithm bends down, so its slopes at one build are a
 * ceiling over all others.
 */
export function createClimber(
  { problem, columns, rows }: RollPlan,
  most: number
) {
  const n = columns.length

  const totals = new Float64Array(Math.max(most, n * n, 2 * n, 12))
  const deficits = new Float64Array(totals.length)
  const list = createTryList(problem.tries, (id, total, deficit) => {
    totals[id] = total
    deficits[id] = deficit
  })
  const scoreOf = (id: number): KqmScore => ({
    total: totals[id],
    deficit: deficits[id],
  })
  const stats = new Float64Array(problem.columns.length)
  /** Those of the tries to come (`Choice.others`) */
  let fixed: string | undefined
  /** The tries to come are this build's */
  const take = ({ plan, counts, others }: Choice) => {
    stats.set(plan.baseStats)
    for (let k = 0; k < n; k++) stats[columns[k]] += counts[k] * plan.steps[k]
    if (others === fixed) list.move(stats)
    else {
      list.finish()
      fixed = others
      list.from(stats)
    }
  }
  /** The next try has this many more of a substat */
  const more = ({ plan, counts }: Choice, k: number, by: number) =>
    list.set(
      rows[k],
      plan.baseStats[columns[k]] + (counts[k] + by) * plan.steps[k]
    )
  const scoreAll = (some: readonly Choice[]) => {
    some.forEach((choice, id) => {
      take(choice)
      list.add(id)
    })
    list.finish()
    some.forEach((choice, id) => {
      choice.score = scoreOf(id)
    })
  }

  /** What one more of each substat gives, one less costs, and how much one more meets */
  const gives = new Float64Array(n)
  const costs = new Float64Array(n)
  const helps = new Float64Array(n)
  /** The substats that can take a roll, most worth one first, and that can spare one, least so */
  const takers: number[] = []
  const givers: number[] = []
  /** What the build at hand has room for (`RollPlan.most`) */
  let room: RollRoom | undefined
  const findSlopes = (choice: Choice) => {
    const { counts, plan, score } = choice
    room = plan.most && RollRoom.after(plan.most, counts)
    take(choice)
    for (let k = 0; k < n; k++) {
      if (counts[k] < plan.limits[k]) {
        more(choice, k, 1)
        list.add(k)
      }
      if (counts[k] > 0) {
        more(choice, k, -1)
        list.add(n + k)
      }
    }
    list.finish()
    takers.length = givers.length = 0
    for (let k = 0; k < n; k++) {
      if (counts[k] < plan.limits[k]) {
        gives[k] = Math.log(totals[k] / score.total)
        helps[k] = score.deficit - deficits[k]
        takers.push(k)
      }
      if (counts[k] > 0 && deficits[n + k] - score.deficit <= DEFICIT_TOL) {
        costs[k] = Math.log(score.total / totals[n + k])
        givers.push(k)
      }
    }
    takers.sort((a, b) => gives[b] - gives[a])
    givers.sort((a, b) => costs[a] - costs[b])
  }
  /** The substat most worth another roll: what the requirements lack first */
  const wanted = (
    { counts, plan, left: choiceLeft }: Choice,
    lacks: number
  ) => {
    let at = -1
    let helper = -1
    for (const k of takers) {
      if (counts[k] >= plan.limits[k]) continue
      if (room && choiceLeft && room.of(k) < 1) continue
      if (at < 0 || gives[k] > gives[at]) at = k
      if (helps[k] > DEFICIT_TOL && (helper < 0 || helps[k] > helps[helper]))
        helper = k
    }
    return lacks > DEFICIT_TOL && helper >= 0 ? helper : at
  }
  /** The substat, but for `to`, that spares a roll at the least cost */
  const cheapest = ({ counts }: Choice, to: number) => {
    let from = -1
    for (const k of givers)
      if (
        k !== to &&
        counts[k] > 0 &&
        (from < 0 || costs[k] < costs[from]) &&
        (!room || to < 0 || room.of(to, k) > 0)
      )
        from = k
    return from
  }
  /** (a slope after another roll, as if the damage were a sum the substat adds to) */
  const oneMore = (slope: number) => Math.log(2 - Math.exp(-slope))
  const oneLess = (slope: number) =>
    -Math.log(Math.max(2 - Math.exp(slope), 1e-9))

  /** Places the rolls left over: whether there were any */
  const place = (choice: Choice) => {
    if (!choice.left) return false
    let lacks = choice.score.deficit
    let placed = false
    while (choice.left > 0) {
      const k = wanted(choice, lacks)
      if (k < 0) break
      choice.counts[k]++
      choice.left--
      room?.add(k, 1)
      lacks -= helps[k]
      gives[k] = oneMore(gives[k])
      placed = true
    }
    return placed
  }
  /** Takes back rolls it has too many of: whether there were any */
  const takeBack = (choice: Choice) => {
    let taken = false
    while (choice.left < 0) {
      const from = cheapest(choice, -1)
      if (from < 0) break
      choice.counts[from]--
      choice.left++
      room?.add(from, -1)
      costs[from] = oneLess(costs[from])
      taken = true
    }
    return taken
  }
  /** Moves rolls to what a requirement lacks: whether there were any to move */
  const meet = (choice: Choice) => {
    const { counts, plan, score } = choice
    if (score.deficit <= DEFICIT_TOL) return false
    const to = wanted(choice, score.deficit)
    if (to < 0 || helps[to] <= DEFICIT_TOL) return false
    let moved = false
    for (
      let lacks = score.deficit;
      lacks > DEFICIT_TOL && counts[to] < plan.limits[to];
      lacks -= helps[to]
    ) {
      const from = cheapest(choice, to)
      if (from < 0) break
      counts[from]--
      counts[to]++
      room?.add(from, -1)
      room?.add(to, 1)
      costs[from] = oneLess(costs[from])
      moved = true
    }
    return moved
  }
  /**
   * `mostGained` where substats share room: all rolls placed anew in the order of what they are
   * worth, one the build has as much as it costs to lose, one more as much as the first adds
   */
  const mostGainedWithin = (most: Float64Array, { counts }: Choice) => {
    const parts: { k: number; rolls: number; worth: number }[] = []
    let sum = 0
    for (let k = 0; k < n; k++) {
      // (one the requirements cannot spare stays)
      const kept = !givers.includes(k)
      if (counts[k])
        parts.push({
          k,
          rolls: counts[k],
          worth: kept ? Number.POSITIVE_INFINITY : costs[k],
        })
      if (!kept) sum -= counts[k] * costs[k]
    }
    for (const k of takers)
      parts.push({ k, rolls: Number.POSITIVE_INFINITY, worth: gives[k] })
    parts.sort((a, b) => b.worth - a.worth)
    const own = new RollRoom(most)
    for (const { k, rolls, worth } of parts) {
      const placed = Math.min(rolls, own.of(k))
      if (placed <= 0) continue
      own.add(k, placed)
      if (worth !== Number.POSITIVE_INFINITY) sum += placed * worth
    }
    return sum
  }
  /** The most any exchanges could still add: each as good as the first of its kind */
  const mostGained = (choice: Choice) => {
    const { counts, plan } = choice
    if (plan.most) return mostGainedWithin(plan.most, choice)
    let sum = 0
    let b = 0
    let spared = 0
    for (const i of takers) {
      let room = plan.limits[i] - counts[i]
      while (room && b < givers.length) {
        const j = givers[b]
        if (gives[i] <= costs[j]) return sum
        const rolls = Math.min(room, counts[j] - spared)
        sum += rolls * (gives[i] - costs[j])
        room -= rolls
        spared += rolls
        if (spared === counts[j]) {
          b++
          spared = 0
        }
      }
    }
    return sum
  }
  /** The exchanges there is room for, the four most worth it */
  const pairsWithRoom = (room: RollRoom) => {
    const pairs: { to: number; from: number; gain: number }[] = []
    for (const to of takers)
      for (const from of givers)
        if (to !== from) pairs.push({ to, from, gain: gives[to] - costs[from] })
    pairs.sort((a, b) => b.gain - a.gain)
    const found: typeof pairs = []
    for (const pair of pairs) {
      if (room.of(pair.to, pair.from) < 1) continue
      found.push(pair)
      if (found.length === 4) break
    }
    return found
  }
  /** Makes the best exchange of the substats most and least worth a roll: whether one helps */
  const exchange = (choice: Choice) => {
    const { counts, plan } = choice
    let tried = 0
    const pairs = room
      ? pairsWithRoom(room)
      : takers
          .slice(0, 2)
          .flatMap((to) =>
            givers
              .slice(0, 2)
              .flatMap((from) => (to === from ? [] : [{ to, from }]))
          )
    /** Whether that many rolls can move */
    const movable = (to: number, from: number, rolls: number) => {
      if (counts[to] + rolls > plan.limits[to] || counts[from] < rolls)
        return false
      if (room && room.of(to, from) < rolls) return false
      if (!plan.fits) return true
      counts[to] += rolls
      counts[from] -= rolls
      const held = plan.fits(counts)
      counts[to] -= rolls
      counts[from] += rolls
      return held
    }
    for (const { to, from } of pairs)
      for (const rolls of TOGETHER) {
        const id = tried++
        totals[id] = Number.NaN
        if (!movable(to, from, rolls)) continue
        more(choice, to, rolls)
        more(choice, from, -rolls)
        list.add(id)
      }
    list.finish()
    let made = -1
    let score = choice.score
    for (let id = 0; id < tried; id++) {
      if (Number.isNaN(totals[id]) || !betterScore(scoreOf(id), score)) continue
      made = id
      score = scoreOf(id)
    }
    if (made < 0) return false
    const { to, from } = pairs[Math.floor(made / TOGETHER.length)]
    const rolls = TOGETHER[made % TOGETHER.length]
    counts[to] += rolls
    counts[from] -= rolls
    choice.score = score
    return true
  }
  /** Moves a choice's rolls to its best build: whether that could be better than `than` */
  const climb = (choice: Choice, than: KqmScore) => {
    for (;;) {
      findSlopes(choice)
      if (place(choice) || takeBack(choice)) {
        scoreAll([choice])
        continue
      }
      const { total, deficit } = choice.score
      if (meet(choice)) {
        scoreAll([choice])
        if (choice.score.deficit < deficit - DEFICIT_TOL) continue
        return false
      }
      if (deficit > than.deficit + DEFICIT_TOL) return false
      if (
        deficit >= than.deficit - DEFICIT_TOL &&
        total * Math.exp(mostGained(choice)) < than.total
      )
        return false
      if (!exchange(choice)) return true
    }
  }

  /**
   * Moves one roll where the pieces cannot hold a build's rolls (`RollPlan.fits`), as good as any
   * that helps: whether they hold them now
   */
  const fit = (choice: Choice) => {
    const { counts, plan } = choice
    if (!plan.fits || plan.fits(counts)) return true
    take(choice)
    const change = (id: number, by: number) => {
      counts[Math.floor(id / n)] -= by
      counts[id % n] += by
    }
    const tried: number[] = []
    for (let id = 0; id < n * n; id++) {
      const from = Math.floor(id / n)
      const to = id % n
      if (from === to || !counts[from] || counts[to] >= plan.limits[to])
        continue
      change(id, 1)
      const held = plan.fits(counts)
      change(id, -1)
      if (!held) continue
      more(choice, from, -1)
      more(choice, to, 1)
      list.add(id)
      tried.push(id)
    }
    list.finish()
    if (!tried.length) return false
    const best = tried.reduce((a, b) =>
      betterScore(scoreOf(b), scoreOf(a)) ? b : a
    )
    change(best, 1)
    choice.score = scoreOf(best)
    return true
  }

  /**
   * Another plan's rolls as near a finished build's (`counts`) as it has room for: what costs that
   * build most to lose first, then what adds most to it. Undefined where only `limits` count.
   */
  const startsFrom = (choice: Choice) => {
    const { counts, plan } = choice
    if (!plan.most) return undefined
    findSlopes(choice)
    const byCost = [...counts.keys()].sort((a, b) => worthOf(b) - worthOf(a))
    const byGain = [
      ...takers,
      ...[...counts.keys()].filter((k) => !takers.includes(k)),
    ]
    return (other: RollPlan, into: Int32Array) => {
      const own = new RollRoom(other.most!)
      into.fill(0)
      let left = other.budget
      const take = (k: number, rolls: number) => {
        const placed = Math.max(
          0,
          Math.min(rolls, left, other.limits[k] - into[k], own.of(k))
        )
        if (!placed) return
        own.add(k, placed)
        into[k] += placed
        left -= placed
      }
      for (const k of byCost) take(k, counts[k])
      for (const k of byGain) take(k, left)
      return left
    }
  }
  const worthOf = (k: number) =>
    givers.includes(k) ? costs[k] : Number.POSITIVE_INFINITY

  return {
    scoreAll,
    climb,
    fit,
    startsFrom,
    /** The tries' other stats were changed by another search */
    forget() {
      fixed = undefined
    },
  }
}
