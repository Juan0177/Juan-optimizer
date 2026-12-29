/** The proof against every build of small random inventories, and on large ones. */
import { prod, sum } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { fastSearch } from '../fastSearch'
import { provenBest } from '../proof'
import type { SearchProblem } from '../searchProblem'
import { setRuleOf } from '../setRules'
import type { Art } from './searchProblems'
import {
  atk,
  bestOf,
  countOf,
  damage,
  emblem,
  energy,
  inventory,
  noblesse,
  problemOf,
  r,
  random,
  sets,
  troupe,
} from './searchProblems'

const none = Number.NEGATIVE_INFINITY
/** Any build that meets the requirements, far from the best */
const anyOf = (problem: SearchProblem) => {
  const { constraints, rules } = problem
  const plain = { ...problem, objective: prod(damage, 1e-9) }
  const [flower, plume, sands, goblet, circlet] = [
    'flower',
    'plume',
    'sands',
    'goblet',
    'circlet',
  ].map((slot) => problem.arts.filter((art) => art.slotKey === slot) as Art[])
  for (const a of flower)
    for (const b of plume)
      for (const c of sands)
        for (const d of goblet)
          for (const e of circlet) {
            const arts = [a, b, c, d, e]
            if (!bestOf({ ...plain, arts, constraints, rules }).met) continue
            return {
              arts,
              value: bestOf({ ...problem, arts }).best,
              feasible: true,
            }
          }
  return undefined
}

describe('proof', () => {
  it.each([
    { name: 'without a requirement', need: undefined },
    { name: 'with an Energy Recharge requirement', need: [1.2, 2.1] },
  ])('finds the best build of small inventories from wherever it starts, $name', async ({
    need,
  }) => {
    let possible = 0
    for (let seed = 1; seed <= 24; seed++) {
      const min = need && need[0] + random(seed)() * (need[1] - need[0])
      const problem = problemOf(
        inventory(seed, 6),
        min === undefined ? [] : [{ value: energy, min }]
      )
      const { best, met } = bestOf(problem)
      const near = await fastSearch(problem)
      const proven = await provenBest(problem, none, near)
      if (!met) {
        expect(proven).toEqual({ best: undefined })
        continue
      }
      possible++
      const { value, arts } = proven!.best!
      expect(value).toBeCloseTo(best, 6)
      expect(bestOf({ ...problem, arts }).best).toBeCloseTo(value, 6)
      for (const [start, floor] of [
        [anyOf(problem), none],
        [undefined, best * 0.8],
        [undefined, none],
      ] as const)
        expect(
          (await provenBest(problem, floor, start))?.best?.value
        ).toBeCloseTo(best, 6)
      for (const start of [near, undefined])
        expect(await provenBest(problem, best * (1 + 1e-6), start)).toEqual({
          best: undefined,
        })
    }
    expect(possible).toBeGreaterThan(18)
  })

  it.each([
    { name: 'without a requirement', needs: [] },
    {
      name: 'with an Energy Recharge requirement',
      needs: [{ value: energy, min: 1.75 }],
    },
  ])('tells apart kinds of builds worth nearly the same, $name', async ({
    needs,
  }) => {
    // (most of the damage is not its own, and each main stat has a hit of its own: no single
    // ceiling is near all of them)
    const alike = sum(
      60_000,
      prod(3, atk),
      prod(3000, energy),
      prod(16, r('em')),
      prod(2, damage)
    )
    for (const seed of [21, 22, 23]) {
      const problem = problemOf(inventory(seed, 13), needs, {
        objective: alike,
      })
      const { best } = bestOf(problem)
      for (const start of [await fastSearch(problem), undefined])
        expect(
          (await provenBest(problem, none, start))?.best?.value
        ).toBeCloseTo(best, 5)
    }
  })

  it('meets several requirements at once', async () => {
    let possible = 0
    for (let seed = 40; seed < 52; seed++) {
      const problem = problemOf(inventory(seed, 6), [
        { value: energy, min: 1.45 },
        { value: r('em'), min: 120 },
        { value: prod(sum(0.05, r('cr')), sum(0.5, r('cd'))), min: 0.2 },
      ])
      const { best, met } = bestOf(problem)
      const proven = await provenBest(problem, 1)
      expect(proven).toBeDefined()
      expect(!!proven!.best).toBe(met > 0)
      if (!met) continue
      possible++
      expect(proven!.best!.value).toBeCloseTo(best, 6)
    }
    expect(possible).toBeGreaterThan(6)
  })

  it('keeps to set rules', async () => {
    const exclusion = {
      rainbow: [2, 4],
      ...Object.fromEntries(
        sets.filter((s) => s !== noblesse).map((s) => [s, [2, 4]])
      ),
      [noblesse]: [2],
    } as Parameters<typeof setRuleOf>[1]
    for (const seed of [3, 4, 8]) {
      const problem = problemOf(inventory(seed), [], {
        rules: (setKeys) => setRuleOf(setKeys, exclusion),
      })
      const { best, met } = bestOf(problem)
      expect(met).toBeGreaterThan(0)
      const proven = await provenBest(problem, 1)
      expect(countOf(proven!.best!.arts, noblesse)).toBeGreaterThanOrEqual(4)
      expect(proven!.best!.value).toBeCloseTo(best, 6)
    }
  })

  it.each([
    { name: 'two sets', needs: { [troupe]: 2, [emblem]: 2 } },
    { name: '4 pieces of a set', needs: { [emblem]: 4 } },
    { name: '4 pieces of a set no damage reads', needs: { [troupe]: 4 } },
  ])('reaches set counts asked for as requirements: $name', async ({
    needs,
  }) => {
    const constraints = Object.entries(needs).map(([set, min]) => ({
      value: r(set),
      min,
    }))
    let possible = 0
    for (let seed = 1; seed <= 12; seed++) {
      const problem = problemOf(inventory(seed, 6), constraints)
      const { best, met } = bestOf(problem)
      const proven = await provenBest(problem, 1)
      expect(proven).toBeDefined()
      expect(!!proven!.best).toBe(met > 0)
      if (!met) continue
      possible++
      expect(proven!.best!.value).toBeCloseTo(best, 6)
    }
    expect(possible).toBeGreaterThan(5)
  })

  it('is done with billions of builds', async () => {
    for (const [seed, needs] of [
      [1, []],
      [2, [{ value: energy, min: 1.7 }]],
      [3, [{ value: energy, min: 5 }]],
    ] as const) {
      const problem = problemOf(inventory(seed, 150), needs)
      const near = (await fastSearch(problem, undefined, true))!
      const proven = await provenBest(problem, none, near)
      expect(proven).toBeDefined()
      expect(!!proven!.best).toBe(near.feasible)
      if (!near.feasible) continue
      expect(proven!.best!.value).toBeGreaterThanOrEqual(near.value)
      // (from nothing: other ceilings, the same build)
      expect((await provenBest(problem, none))?.best?.value).toBeCloseTo(
        proven!.best!.value,
        6
      )
    }
  })

  it('gives up with little effort to spend', async () => {
    const problem = problemOf(inventory(2, 150), [{ value: energy, min: 1.7 }])
    const near = await fastSearch(problem, undefined, true)
    expect(await provenBest(problem, none, near, 0.001)).toBeUndefined()
    // (what is easy to prove takes little)
    const { best } = bestOf(problemOf(inventory(1, 6)))
    const easy = await provenBest(
      problemOf(inventory(1, 6)),
      none,
      undefined,
      0.1
    )
    expect(easy?.best?.value).toBeCloseTo(best, 6)
  })

  it('says so rather than guess', async () => {
    const arts = inventory(5)
    expect(
      await provenBest(
        problemOf(arts.filter((art) => art.slotKey !== 'goblet')),
        1
      )
    ).toBeUndefined()
    // (piece counts no set plan tells)
    const perPiece = prod(damage, sum(1, prod(0.1, r(noblesse))))
    expect(
      await provenBest({ ...problemOf(arts), objective: perPiece }, 1)
    ).toBeUndefined()
    expect(
      await provenBest(problemOf(arts, [{ value: r(emblem), min: 3 }]), 1)
    ).toBeUndefined()
  })
})
