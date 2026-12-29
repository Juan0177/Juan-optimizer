import type { Bound, SearchBounds, Slope } from './searchBounds'
import type { SearchStats } from './searchStats'
import type { SetPlan } from './setPlans'
import { allSlots, layoutsOf, SLOTS } from './setPlans'

const NONE = Number.NEGATIVE_INFINITY
/**
 * A build is tried while its bound is within this of the log damage to beat: the logarithm is not
 * quite concave, so a bound can fall a little short
 */
export const MARGIN = 0.002
/** A build is left out when the slope says it misses a requirement by more than this share of it */
export const NEED_MARGIN = 0.002
/** Of the builds with a piece from each slot's list, the share within the same room together (1/5!) */
const TOGETHER = 1 / 120
/** The share of the room below a bound searched first, then the rest: the likely builds come first */
const WIDENING = [0.4, 1]
/** Of the builds it may try, how many more of those within the margin: a lot can be worth nearly the same */
const NEAR = 1 / 12

/** The builds a bound leaves one layout of a set plan: the pieces for each slot */
interface Way {
  bound: number
  lists: { s: number; list: number[] }[]
}

/** Goes through the builds of a set plan that a bound leaves */
export function createSearchWalk(
  { needs, read: { from, sets } }: SearchStats,
  bounds: SearchBounds
) {
  const { weights } = bounds
  /** The builds left above the log damage `toBeat`, and about how many. The pieces are left weighed. */
  const buildsLeft = (
    { plan, slope, prices }: Bound & { plan: SetPlan },
    toBeat: number
  ) => {
    bounds.weigh(slope, prices)
    let builds = 0
    const ways = layoutsOf(plan).flatMap((layout): Way[] => {
      const bound = bounds.boundIn(plan, layout)
      const room = bound - toBeat + MARGIN
      if (!(room > 0)) return []
      const lists = allSlots.map((s) => {
        const set = bounds.setIn(plan, layout, s)
        const least = weights[bounds.topIn(plan, layout, s)] - room
        const list: number[] = []
        for (let i = from[s]; i < from[s + 1]; i++)
          if (
            weights[i] > least &&
            // (a set's piece in a free slot before its last one: the build of another layout)
            (set < 0
              ? !(sets[i] >= 0 && layout.takes(plan, sets[i], s))
              : sets[i] === set)
          )
            list.push(i)
        return { s, list }
      })
      builds += lists.reduce((n, { list }) => n * list.length, TOGETHER)
      return [{ bound, lists }]
    })
    return { ways: ways.sort((x, y) => y.bound - x.bound), builds }
  }

  /** Per slot searched: what the requirements have before it, and can still get; and the damage */
  const met = Array.from({ length: SLOTS + 1 }, () => new Float64Array(needs))
  const ahead = Array.from({ length: SLOTS + 1 }, () => new Float64Array(needs))
  const gainAhead = new Float64Array(SLOTS + 1)
  const build = allSlots.map(() => 0)
  /**
   * Tries the builds of `ways` (`buildsLeft`), the likeliest first, as long as their bound by
   * `slope` is above the log damage `toBeat`, which each one tried may raise: so many `builds` at the
   * most, in so many `steps`. Whether it got to all of them, those only within the margin aside.
   */
  const tryAll = (
    ways: readonly Way[],
    { base, gains, spare, needGains }: Slope,
    toBeat: () => number,
    take: (build: readonly number[]) => void,
    { builds, steps }: { builds: number; steps: number }
  ): boolean => {
    let least = toBeat()
    let near = builds * NEAR
    for (const { bound, lists } of ways) {
      if (!(bound - least + MARGIN > 0)) break
      for (const { list } of lists) list.sort((x, y) => weights[y] - weights[x])
      lists.sort((x, y) => x.list.length - y.list.length)
      if (!lists[0].list.length) continue
      const mostOf = (own: Float64Array, list: readonly number[]) =>
        list.reduce((most, i) => Math.max(most, own[i]), NONE)
      for (let d = SLOTS - 1; d >= 0; d--) {
        gainAhead[d] = gainAhead[d + 1] + mostOf(gains, lists[d].list)
        for (let c = 0; c < needs; c++)
          ahead[d][c] = ahead[d + 1][c] + mostOf(needGains[c], lists[d].list)
      }
      met[0].set(spare)
      let limit = 0
      let searched = 0
      const go = (d: number, lost: number, gain: number) => {
        const { s, list } = lists[d]
        next: for (const i of list) {
          const loses = lost + weights[list[0]] - weights[i]
          if (loses >= limit || builds <= 0 || steps <= 0) return
          steps--
          // (its own bound: what it has beyond the requirements is worth nothing)
          const gained = gain + gains[i]
          if (base + gained + gainAhead[d + 1] < least - MARGIN) continue
          for (let c = 0; c < needs; c++) {
            met[d + 1][c] = met[d][c] + needGains[c][i]
            if (met[d + 1][c] + ahead[d + 1][c] < -NEED_MARGIN) continue next
          }
          build[s] = i
          if (d + 1 < SLOTS) {
            go(d + 1, loses, gained)
            continue
          }
          if (loses < searched) continue
          builds--
          take(build)
          least = toBeat()
          limit = Math.min(limit, bound - least + MARGIN)
        }
      }
      /** Goes on to those that weigh up to `less` below the bound. Whether it got to all of them */
      const widen = (less: number) => {
        if (less <= searched) return true
        limit = less
        go(0, 0, 0)
        searched = limit
        return builds > 0 && steps > 0
      }
      // (without a build that meets the requirements yet: near the bound)
      const room = Number.isFinite(least) ? bound - least : 1
      for (const share of WIDENING)
        if (!widen(Math.min(room * share, bound - least))) return false
      if (least === NONE) continue
      ;[builds, near] = [near, builds]
      widen(bound - least + MARGIN)
      ;[builds, near] = [near, builds]
    }
    return true
  }

  return { buildsLeft, tryAll }
}
