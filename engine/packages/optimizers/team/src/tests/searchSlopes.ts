/** Set plans, their builds one by one, and slopes for them that say anything at all */
import type { Slope } from '../searchBounds'
import type { SearchPieces } from '../searchPieces'
import { readPieces } from '../searchPieces'
import type { SetPlan } from '../setPlans'
import { allSlots, NO_SETS } from '../setPlans'
import { type Art, inventory, random, sets } from './searchProblems'

export const plans: SetPlan[] = [
  NO_SETS,
  ...sets.flatMap((_, a): SetPlan[] => [
    { a, n: 4, b: -1 },
    { a, n: 2, b: -1 },
    ...sets.slice(a + 1).map((_, i): SetPlan => ({ a, n: 2, b: a + 1 + i })),
  ]),
]
export const piecesOf = (seed: number, perSlot = 5) =>
  readPieces(
    {
      arts: inventory(seed, perSlot, { setAt: (i) => sets[(i + seed) % 5] }),
      values: (art) => (art as Art).stats,
    },
    () => -1
  )
function* buildsOf(
  from: SearchPieces['from'],
  build: number[] = []
): Generator<number[]> {
  const s = build.length
  if (s === allSlots.length) yield build
  else
    for (let i = from[s]; i < from[s + 1]; i++)
      yield* buildsOf(from, [...build, i])
}
/** The builds with a plan's sets: 4 pieces of one, or 2 of each */
export const wearing = ({ from, sets }: SearchPieces, { a, n, b }: SetPlan) => {
  const count = (build: readonly number[], set: number) =>
    build.filter((i) => sets[i] === set).length
  return [...buildsOf(from)].filter(
    (build) => count(build, a) >= n && (b < 0 || count(build, b) >= 2)
  )
}
/** A slope with `needs` requirements: what it says is arbitrary */
export function slopeOf(seed: number, count: number, needs: number): Slope {
  const rand = random(seed)
  const some = (from: number, to: number, length = count) =>
    Float64Array.from({ length }, () => from + rand() * (to - from))
  return {
    base: 1,
    byStat: some(0, 1, 3),
    gains: some(-0.05, 0.4),
    // (the usual build misses each requirement by a little)
    spare: Float64Array.from({ length: needs }, () => -0.65),
    needGains: Array.from({ length: needs }, () => some(0, 0.25)),
    isFlat: false,
  }
}
export const lineOf = ({ base, gains }: Slope, build: readonly number[]) =>
  build.reduce((sum, i) => sum + gains[i], base)
export const spareOf = (
  { spare, needGains }: Slope,
  build: readonly number[],
  c: number
) => build.reduce((sum, i) => sum + needGains[c][i], spare[c])
/** What a build is worth with the requirements at a price */
export const pricedOf = (
  slope: Slope,
  prices: readonly number[],
  build: readonly number[]
) =>
  prices.reduce(
    (sum, price, c) => sum + price * spareOf(slope, build, c),
    lineOf(slope, build)
  )
