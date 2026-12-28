import type { Easings, Gain } from './easings'
import { NO_GAIN } from './easings'
import type { LookSearch } from './lookSearch'
import type { SetPlan } from './setPlans'
import { NO_SETS } from './setPlans'
import type { Looks } from './teamLooks'
import { spareOf } from './teamLooks'
import type { Wearer } from './wearers'
import { statsOfRows } from './wearers'
import type { FoundTeam, WholeTeam } from './wholeTeam'
import { NONE } from './wholeTeam'

/** What a share missed of a requirement costs, in shares of the team's damage */
export const MISS_PRICE = 10
/** The team its members look for other weapons and pieces beside */
export interface Beside extends Pick<FoundTeam, 'arms' | 'team'> {
  /** The sets a member is taken to have, where not those its pieces make */
  plans?: readonly (SetPlan | undefined)[]
}
/** The sets a build makes */
const planOf = ({ rowOf, sets }: Wearer, build: readonly number[]): SetPlan => {
  const counts = new Map<number, number>()
  for (const i of build) {
    const set = sets[rowOf.get(i)!]
    counts.set(set, (counts.get(set) ?? 0) + 1)
  }
  const [first, second] = [...counts]
    .filter(([, n]) => n >= 2)
    .sort(([, x], [, y]) => y - x)
  if (!first) return NO_SETS
  const [a, n] = first
  return n >= 4 ? { a, n: 4, b: -1 } : { a, n: 2, b: second?.[0] ?? -1 }
}

/**
 * The team as it stands, for its members' offers: what each wears and what its pieces are worth
 * there, and what it gains when a teammate's change makes its requirements ask less
 */
export function createStands(
  { isDressed, minsWith, own }: WholeTeam,
  wearers: readonly Wearer[],
  { createLook, valuesWith }: Looks,
  { lookClosely }: LookSearch,
  { easingOf, takenFor }: Easings
) {
  /** The stats of all but `m`'s pieces */
  const statsBeside = ({ arms, plans, team }: Beside, m: number) => {
    const total = new Float64Array(arms.fixed.length)
    for (const [n, build] of team.entries()) {
      if (n === m) continue
      for (const i of build) {
        if (i < 0) continue
        const { at, values } = own[n].gives.get(i)!
        for (let j = 0; j < at.length; j++) total[at[j]] += values[j]
      }
      const plan = plans?.[n]
      if (!plan) continue
      const { setColumns } = wearers[n]
      for (const column of setColumns) total[column] = 0
      if (plan.a >= 0) total[setColumns[plan.a]] = plan.n
      if (plan.b >= 0) total[setColumns[plan.b]] = 2
    }
    return total
  }

  const createStand = (beside: Beside) => {
    const { arms, plans, team } = beside
    /** The requirements of each member, by their place among the team's */
    const needsOf = own.map((_, m) =>
      arms.needs.flatMap(({ by }, r) => (by === m ? [r] : []))
    )
    const homes = wearers.map((wearer, m) => {
      const others = statsBeside(beside, m)
      const isFull = !team[m].includes(NONE)
      const start = isFull
        ? statsOfRows(
            wearer,
            team[m].map((i) => wearer.rowOf.get(i)!)
          )
        : wearer.average
      const plan = plans?.[m] ?? (isFull ? planOf(wearer, team[m]) : NO_SETS)
      const look = createLook(
        wearer,
        others,
        { kind: arms.kinds[m], arms, plan },
        1
      )
      const values = valuesWith(wearer, look, start).slice()
      return {
        wearer,
        others,
        /** Whether it may stay as it is */
        isDressed: isDressed(team, m),
        /** The stats of its pieces (of usual ones, when it does not wear them all) */
        start,
        plan,
        look,
        values,
        miss: look.needs.reduce(
          (sum, need) => sum + Math.max(0, -spareOf(need, values)),
          0
        ),
      }
    })
    const [{ values }] = homes
    const damage = values[0]
    const spares = arms.needs.map((need) => spareOf(need, values))
    const easings = homes.map(
      (): ReturnType<typeof easingOf> | null | undefined => undefined
    )
    /** (none: no slopes to tell its builds by) */
    const easingAt = (m: number) => {
      const { look, others, start, wearer } = homes[m]
      if (easings[m] === undefined)
        easings[m] = lookClosely(wearer, look, start)
          ? easingOf(team, m, look, others, start)
          : null
      return easings[m]
    }
    /** What each can do about the requirements it misses as the team is: its teammates need not */
    const asIs = homes.map((): Gain | undefined => undefined)
    const moreOf = (m: number, now: ArrayLike<number>) =>
      needsOf[m].map((r) => now[r] - spares[r])
    /**
     * What `m` gains when the team's requirements have these spares, its weapon and sets the same;
     * `given`: the pieces its teammates give up then
     */
    const gainOf = (m: number, now: ArrayLike<number>, given = 0): Gain => {
      const mine = needsOf[m]
      const easing = mine.length ? easingAt(m) : null
      if (!easing) return NO_GAIN
      const { gain, short } = easing.gainAt(moreOf(m, now), given)
      if (mine.every((r) => spares[r] >= 0)) return { gain, short }
      const had = (asIs[m] ??= easing.gainAt(mine.map(() => 0)))
      return { gain: gain - had.gain, short: short - had.short }
    }
    return {
      ...beside,
      damage,
      spares,
      homes,
      needsOf,
      takenFor: (m: number) => takenFor(team, m),
      gainOf,
      /** What each requirement asks for with these weapons on the members */
      minsWith: (kinds: readonly number[]) => minsWith(arms, kinds),
      /** Looks closer at what `m` gains by a change of `by` that leaves these spares */
      lookFor: (m: number, now: ArrayLike<number>, by: number) => {
        if (needsOf[m].length) easingAt(m)?.lookFor(moreOf(m, now), by)
      },
      /** What all but `but` gain by it, what they miss counted too */
      reliefOf: (now: readonly number[], but: number) => {
        let relief = 0
        for (const m of homes.keys()) {
          if (m === but) continue
          const { gain, short } = gainOf(m, now)
          relief += gain - MISS_PRICE * damage * short
        }
        return relief
      },
    }
  }
  return { createStand }
}
export type Stand = ReturnType<ReturnType<typeof createStands>['createStand']>
