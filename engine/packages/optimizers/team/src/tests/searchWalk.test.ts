/** The builds a bound leaves a set plan, against every build tried one by one */
import { describe, expect, it } from 'vitest'
import type { Slope } from '../searchBounds'
import { createSearchBounds } from '../searchBounds'
import type { SearchStats } from '../searchStats'
import { createSearchWalk, MARGIN } from '../searchWalk'
import type { SetPlan } from '../setPlans'
import { NO_SETS } from '../setPlans'
import { sets } from './searchProblems'
import {
  lineOf,
  piecesOf,
  plans,
  slopeOf,
  spareOf,
  wearing,
} from './searchSlopes'

const PLENTY = { builds: 1e6, steps: 1e7 }
const keyOf = (build: readonly number[]) => build.join(' ')

/** Goes through a plan's builds: those tried, in turn, and whether it got to all */
function walkOf(
  read: ReturnType<typeof piecesOf>,
  plan: SetPlan,
  slope: Slope,
  toBeat: (tried: readonly (readonly number[])[]) => number,
  reach = PLENTY
) {
  const bounds = createSearchBounds(read, sets.length)
  const needs = slope.spare.length
  const walk = createSearchWalk({ needs, read } as SearchStats, bounds)
  const bound = bounds.tightest(plan, slope)
  const tried: number[][] = []
  const { ways } = walk.buildsLeft({ ...bound, plan }, toBeat(tried))
  const isDone = walk.tryAll(
    ways,
    bound.slope,
    () => toBeat(tried),
    (build) => tried.push([...build]),
    reach
  )
  return { tried, isDone, bound: bound.bound }
}
const meets = (slope: Slope, build: readonly number[]) =>
  slope.needGains.every((_, c) => spareOf(slope, build, c) >= 0)

describe('the builds a bound leaves', () => {
  it('are all tried, each once, and none that can’t be better or meet the requirements', () => {
    let some = 0
    for (const [seed, needs] of [
      [1, 0],
      [2, 1],
      [3, 2],
    ]) {
      const read = piecesOf(seed)
      const slope = slopeOf(seed, read.pieces.length, needs)
      for (const plan of plans) {
        const builds = wearing(read, plan)
        const met = builds.filter((build) => meets(slope, build))
        const lines = met.map((b) => lineOf(slope, b)).sort((x, y) => y - x)
        const least = lines[Math.min(20, lines.length - 1)] ?? 1.5
        const { tried, isDone } = walkOf(read, plan, slope, () => least)
        expect(isDone).toBe(true)
        const keys = new Set(tried.map(keyOf))
        expect(keys.size).toBe(tried.length)
        // (those within the margin too)
        for (const build of met)
          if (lineOf(slope, build) > least - MARGIN / 2)
            expect(keys).toContain(keyOf(build))
        const own = new Set(builds.map(keyOf))
        for (const build of tried) {
          expect(own).toContain(keyOf(build))
          expect(lineOf(slope, build)).toBeGreaterThan(least - MARGIN - 1e-9)
          for (let c = 0; c < needs; c++)
            expect(spareOf(slope, build, c)).toBeGreaterThan(-0.0021)
        }
        some += tried.length
      }
    }
    expect(some).toBeGreaterThan(500)
  })

  it('are tried from the likeliest on, each once, until none left beats the best one', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const read = piecesOf(seed)
      const slope = slopeOf(seed, read.pieces.length, 1)
      for (const plan of plans) {
        const met = wearing(read, plan).filter((build) => meets(slope, build))
        const most = (builds: readonly (readonly number[])[]) =>
          builds
            .filter((build) => meets(slope, build))
            .reduce(
              (m, b) => Math.max(m, lineOf(slope, b)),
              Number.NEGATIVE_INFINITY
            )
        const { tried, isDone } = walkOf(read, plan, slope, most)
        expect(isDone).toBe(true)
        expect(most(tried)).toBe(most(met))
        expect(tried.length).toBeLessThan(400)
        expect(new Set(tried.map(keyOf)).size).toBe(tried.length)
      }
    }
  })

  it('are only so many of those that are worth nearly the same', () => {
    const read = piecesOf(5)
    const slope = slopeOf(5, read.pieces.length, 0)
    const alike = { ...slope, gains: slope.gains.map((gain) => gain / 1000) }
    const builds = wearing(read, NO_SETS)
    const lines = builds.map((b) => lineOf(alike, b)).sort((x, y) => y - x)
    // (all are within the margin, 100 of them better)
    const least = (lines[99] + lines[100]) / 2
    expect(lines[lines.length - 1]).toBeGreaterThan(least - MARGIN)
    const reach = { builds: 1200, steps: PLENTY.steps }
    const { tried, isDone } = walkOf(read, NO_SETS, alike, () => least, reach)
    expect(isDone).toBe(true)
    expect(tried.length).toBe(100 + 1200 / 12)
    for (const build of tried.slice(0, 100))
      expect(lineOf(alike, build)).toBeGreaterThan(least)
  })

  it('are said not to be all when there are too many', () => {
    const read = piecesOf(6)
    const slope = slopeOf(6, read.pieces.length, 0)
    const lines = wearing(read, NO_SETS)
      .map((b) => lineOf(slope, b))
      .sort((x, y) => y - x)
    const least = lines[600]
    const reach = { builds: 500, steps: PLENTY.steps }
    const few = walkOf(read, NO_SETS, slope, () => least, reach)
    expect(few.isDone).toBe(false)
    expect(few.tried).toHaveLength(500)
    // (the likely ones first)
    const nearest = few.bound - 0.4 * (few.bound - least)
    const near = few.tried.filter((b) => lineOf(slope, b) > nearest)
    expect(near).toHaveLength(lines.filter((line) => line > nearest).length)
    const steps = { builds: PLENTY.builds, steps: 100 }
    expect(walkOf(read, NO_SETS, slope, () => least, steps).isDone).toBe(false)
  })
})
