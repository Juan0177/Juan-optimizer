/** What a slope leaves the builds of a set plan, against every build tried one by one */
import { describe, expect, it } from 'vitest'
import type { Bound, Slope } from '../searchBounds'
import { createSearchBounds } from '../searchBounds'
import { readPieces } from '../searchPieces'
import { layoutsOf, NO_SETS } from '../setPlans'
import { type Art, inventory, sets } from './searchProblems'
import {
  lineOf,
  piecesOf,
  plans,
  pricedOf,
  slopeOf,
  spareOf,
  wearing,
} from './searchSlopes'

const setCount = sets.length

describe('the bounds of set plans', () => {
  it('are what their heaviest builds weigh, the requirements at a price', () => {
    for (let seed = 1; seed <= 3; seed++) {
      const read = piecesOf(seed)
      const bounds = createSearchBounds(read, setCount)
      const slope = slopeOf(seed, read.pieces.length, 2)
      const prices = [0.7, 0.3 * seed]
      bounds.weigh(slope, prices)
      const boundOf = bounds.boundsOf(plans)
      for (const plan of plans) {
        const most = Math.max(
          ...wearing(read, plan).map((build) => pricedOf(slope, prices, build))
        )
        expect(boundOf(plan)).toBeCloseTo(most, 9)
        const build = bounds.heaviest(plan)!
        expect(pricedOf(slope, prices, build)).toBeCloseTo(most, 9)
        expect(wearing(read, plan)).toContainEqual(build)
        const inLayouts = layoutsOf(plan).map((own) =>
          bounds.boundIn(plan, own)
        )
        expect(Math.max(...inLayouts)).toBeCloseTo(most, 9)
      }
      // (the requirements alone)
      bounds.weigh(slope, prices, false)
      const alone = {
        ...slope,
        base: 0,
        gains: new Float64Array(read.pieces.length),
      }
      const plain = Math.max(
        ...wearing(read, NO_SETS).map((build) => pricedOf(alone, prices, build))
      )
      expect(bounds.boundsOf(plans)(NO_SETS)).toBeCloseTo(plain, 9)
    }
  })

  it('leave a plan without a build none', () => {
    const arts = inventory(1, 5, { setAt: (i) => sets[i] }).filter(
      ({ slotKey, setKey }) =>
        setKey !== sets[0] || slotKey === 'flower' || slotKey === 'plume'
    )
    const read = readPieces(
      { arts, values: (art) => (art as Art).stats },
      () => -1
    )
    const bounds = createSearchBounds(read, setCount)
    const slope = slopeOf(1, read.pieces.length, 1)
    bounds.weigh(slope, [1])
    const boundOf = bounds.boundsOf(plans)
    const own = read.setKeys.indexOf(sets[0])
    const other = own === 1 ? 2 : 1
    expect(boundOf({ a: own, n: 4, b: -1 })).toBe(Number.NEGATIVE_INFINITY)
    expect(bounds.heaviest({ a: own, n: 4, b: -1 })).toBeUndefined()
    expect(bounds.tightest({ a: own, n: 4, b: -1 }, slope).bound).toBe(
      Number.NEGATIVE_INFINITY
    )
    for (const plan of [
      { a: own, n: 2, b: -1 },
      { a: own, n: 2, b: other },
    ] as const) {
      expect(boundOf(plan)).toBeGreaterThan(Number.NEGATIVE_INFINITY)
      expect(
        bounds
          .heaviest(plan)!
          .slice(0, 2)
          .map((i) => read.sets[i])
      ).toEqual([own, own])
    }
  })

  it('are as tight as the price of a requirement can make them', () => {
    let priced = 0
    for (let seed = 1; seed <= 6; seed++) {
      const read = piecesOf(seed)
      const bounds = createSearchBounds(read, setCount)
      const slope = slopeOf(seed, read.pieces.length, 1)
      for (const plan of plans) {
        const builds = wearing(read, plan)
        const { bound, prices } = bounds.tightest(plan, slope)
        const met = builds.filter((build) => spareOf(slope, build, 0) >= 0)
        // (no build that meets the requirement is worth more)
        for (const build of met)
          expect(lineOf(slope, build)).toBeLessThanOrEqual(bound + 1e-9)
        if (!met.length) continue
        if (prices[0]) priced++
        for (let price = 0; price <= 5; price += 0.05)
          expect(
            Math.max(...builds.map((build) => pricedOf(slope, [price], build)))
          ).toBeGreaterThanOrEqual(bound - 1e-6)
      }
    }
    expect(priced).toBeGreaterThan(40)
  })

  it('count two requirements at once', () => {
    let tighter = 0
    for (let seed = 1; seed <= 4; seed++) {
      const read = piecesOf(seed)
      const bounds = createSearchBounds(read, setCount)
      const slope = slopeOf(seed, read.pieces.length, 2)
      for (const plan of plans) {
        const builds = wearing(read, plan)
        const { bound } = bounds.tightest(plan, slope)
        for (const build of builds)
          if ([0, 1].every((c) => spareOf(slope, build, c) >= 0))
            expect(lineOf(slope, build)).toBeLessThanOrEqual(bound + 1e-9)
        const one = {
          ...slope,
          needGains: [slope.needGains[0]],
          spare: slope.spare.slice(0, 1),
        }
        const alone = bounds.tightest(plan, one).bound
        expect(bound).toBeLessThanOrEqual(alone + 1e-9)
        if (bound < alone - 1e-6) tighter++
      }
    }
    expect(tighter).toBeGreaterThan(10)
  })

  it('are tighter with two slopes mixed than with either one', () => {
    let mixes = 0
    for (let seed = 1; seed <= 4; seed++) {
      const read = piecesOf(seed)
      const count = read.pieces.length
      const bounds = createSearchBounds(read, setCount)
      for (const plan of plans) {
        const [x, y] = [
          slopeOf(seed, count, 1),
          slopeOf(seed + 50, count, 1),
        ].map((slope): Bound => bounds.tightest(plan, slope))
        const [own, other] = [structuredClone(x), structuredClone(y)]
        const mixed = bounds.mix(plan, x, y)
        expect(x.bound).toBeLessThanOrEqual(
          Math.min(own.bound, other.bound) + 1e-9
        )
        const shares = Array.from({ length: 41 }, (_, i) => i / 40)
        let lowest = Number.POSITIVE_INFINITY
        const builds = wearing(read, plan)
        for (const share of shares)
          lowest = Math.min(
            lowest,
            Math.max(
              ...builds.map(
                (build) =>
                  (1 - share) * pricedOf(own.slope, own.prices, build) +
                  share * pricedOf(other.slope, other.prices, build)
              )
            )
          )
        expect(x.bound).toBeLessThanOrEqual(lowest + 1e-4)
        // (what is worth no more than either line says is worth no more than the mixed one does)
        for (const build of builds) {
          const least = Math.min(
            lineOf(own.slope, build),
            lineOf(other.slope, build)
          )
          const meets = [own, other].every(
            ({ slope }) => spareOf(slope, build, 0) >= 0
          )
          if (meets) expect(least).toBeLessThanOrEqual(x.bound + 1e-9)
        }
        if (!mixed) continue
        mixes++
        const shareOf = (of: (slope: Slope) => number) =>
          (of(x.slope) - of(own.slope)) / (of(other.slope) - of(own.slope))
        const share = shareOf(({ gains }) => gains[0])
        expect(share).toBeGreaterThanOrEqual(0)
        expect(share).toBeLessThanOrEqual(1)
        for (const of of [
          ({ byStat }: Slope) => byStat[2],
          ({ needGains }: Slope) => needGains[0][1],
        ])
          expect(shareOf(of)).toBeCloseTo(share, 6)
        expect(mixed.lessShare).toBeGreaterThanOrEqual(0)
        expect(mixed.lessShare).toBeLessThanOrEqual(1)
        for (const build of [mixed.build, mixed.less, mixed.more])
          expect(builds).toContainEqual(build)
      }
    }
    expect(mixes).toBeGreaterThan(40)
  })
})
