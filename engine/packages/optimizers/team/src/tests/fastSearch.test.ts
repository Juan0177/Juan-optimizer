import {
  allArtifactSetKeys,
  allArtifactSlotKeys,
} from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import * as solver from '@genshin-optimizer/gi/solver'
import {
  constant,
  max,
  min,
  prod,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { describe, expect, it, vi } from 'vitest'
import { fastSearch } from '../fastSearch'
import { wearsSetsOf } from '../nextBuilds'
import type { SearchProblem } from '../searchProblem'
import { setPlans } from '../setPlans'
import type { SetRules } from '../setRules'
import { rulesOfPieces, setRuleOf } from '../setRules'
import type { Art } from './searchProblems'
import {
  atk,
  bestOf,
  bestOfEach,
  countOf,
  damage,
  energy,
  inventory,
  problemOf,
  r,
  random,
  sets,
} from './searchProblems'

const [, troupe, noblesse, emblem, blizzard] = sets

describe('fast search', () => {
  it.each([
    { name: 'without a requirement', need: undefined },
    { name: 'with an Energy Recharge requirement', need: [1.2, 2.1] },
  ])('finds the best build of small inventories, or one close to it, $name', async ({
    need,
  }) => {
    let exact = 0
    let worst = 0
    let possible = 0
    for (let seed = 1; seed <= 24; seed++) {
      const min = need && need[0] + random(seed)() * (need[1] - need[0])
      const problem = problemOf(
        inventory(seed, 6),
        min === undefined ? [] : [{ value: energy, min }]
      )
      const { best, met } = bestOf(problem)
      const found = (await fastSearch(problem))!
      expect(found.feasible).toBe(met > 0)
      if (!met) continue
      possible++
      // (what it says a build is worth is what the build is worth)
      expect(bestOf(problemOf(found.arts as Art[])).best).toBeCloseTo(
        found.value,
        6
      )
      const short = (best - found.value) / best
      worst = Math.max(worst, short)
      if (short < 1e-9) exact++
    }
    expect(possible).toBeGreaterThan(18)
    expect(exact).toBeGreaterThanOrEqual(possible - 1)
    expect(worst).toBeLessThan(0.005)
  })

  it('keeps to set rules', async () => {
    const arts = inventory(3)
    // (only 4 pieces of Noblesse Oblige: every other set is left out, and so are builds without one)
    const exclusion = {
      rainbow: [2, 4],
      ...Object.fromEntries(
        sets.filter((s) => s !== noblesse).map((s) => [s, [2, 4]])
      ),
      [noblesse]: [2],
    } as Parameters<typeof setRuleOf>[1]
    const problem = problemOf(arts, [], {
      rules: (setKeys) => setRuleOf(setKeys, exclusion),
    })
    const { best, met } = bestOf(problem)
    expect(met).toBeGreaterThan(0)
    const found = (await fastSearch(problem))!
    expect(found.feasible).toBe(true)
    expect(countOf(found.arts, noblesse)).toBeGreaterThanOrEqual(4)
    expect(found.value).toBeCloseTo(best, 6)
  })

  it('reaches set counts asked for as requirements, a set no damage reads too', async () => {
    const problem = problemOf(inventory(5), [
      { value: r(troupe), min: 2 },
      { value: r(emblem), min: 2 },
    ])
    const { best, met } = bestOf(problem)
    expect(met).toBeGreaterThan(0)
    const found = (await fastSearch(problem))!
    expect(found.feasible).toBe(true)
    expect(countOf(found.arts, troupe)).toBeGreaterThanOrEqual(2)
    expect(countOf(found.arts, emblem)).toBeGreaterThanOrEqual(2)
    expect(found.value).toBeCloseTo(best, 6)
  })

  it('meets several requirements at once', async () => {
    let possible = 0
    for (let seed = 40; seed < 52; seed++) {
      const problem = problemOf(inventory(seed, 6), [
        { value: energy, min: 1.45 },
        { value: r('em'), min: 120 },
        { value: sum(0.05, r('cr')), min: 0.3 },
      ])
      const { best, met } = bestOf(problem)
      const found = (await fastSearch(problem))!
      expect(found.feasible).toBe(met > 0)
      if (!met) continue
      possible++
      expect(found.value).toBeGreaterThan(best * 0.99)
    }
    expect(possible).toBeGreaterThan(6)
  })

  it('says when no build meets a requirement, with a build that comes close', async () => {
    const arts = inventory(7)
    const found = (await fastSearch(
      problemOf(arts, [{ value: energy, min: 9 }])
    ))!
    expect(found.feasible).toBe(false)
    expect(found.arts).toHaveLength(5)
    const most = bestOf({ ...problemOf(arts), objective: energy }).best
    const reached = bestOf({
      ...problemOf(found.arts as Art[]),
      objective: energy,
    }).best
    expect(reached).toBeGreaterThan(most * 0.9)
  })

  describe('certain that no build meets the requirements', () => {
    const most = (
      problem: SearchProblem,
      objective: SearchProblem['objective']
    ) => bestOf({ ...problem, constraints: [], objective }).best

    it('is so when one asks for more than any build has, and only then', async () => {
      for (let seed = 1; seed <= 12; seed++) {
        const problem = problemOf(inventory(seed, 6))
        const highest = most(problem, energy)
        const asking = (min: number, isCareful: boolean) =>
          fastSearch(
            { ...problem, constraints: [{ value: energy, min }] },
            undefined,
            isCareful
          )
        for (const isCareful of [false, true]) {
          expect(await asking(highest, isCareful)).toMatchObject({
            feasible: true,
            impossible: false,
          })
          expect(await asking(highest * 1.01, isCareful)).toMatchObject({
            feasible: false,
            impossible: true,
            others: [],
          })
        }
      }
    })

    it('is so when builds have enough of each but never of both', async () => {
      let certain = 0
      let none = 0
      for (let seed = 1; seed <= 24; seed++) {
        const problem = problemOf(inventory(seed, 6))
        const problemWith = {
          ...problem,
          constraints: [
            { value: energy, min: most(problem, energy) * 0.9 },
            { value: r('em'), min: most(problem, r('em')) * 0.7 },
          ],
        }
        const { met } = bestOf(problemWith)
        const found = (await fastSearch(problemWith, undefined, true))!
        expect(found.feasible).toBe(met > 0)
        if (met) expect(found.impossible).toBe(false)
        else none++
        if (found.impossible) certain++
      }
      expect(none).toBeGreaterThan(8)
      expect(none).toBeLessThan(24)
      // (where it isn't certain, a proof has the last word)
      expect(certain).toBeGreaterThan(none * 0.4)
    })

    it('is never so of a requirement whose slope can mislead', async () => {
      const limited = min(energy, 1.4)
      for (let seed = 1; seed <= 6; seed++) {
        const found = await fastSearch(
          problemOf(inventory(seed, 6), [{ value: limited, min: 1.5 }]),
          undefined,
          true
        )
        expect(found).toMatchObject({ feasible: false, impossible: false })
      }
    })
  })

  it('says when it had to leave builds untried that may be better', async () => {
    // (all are worth the same, and hardly any keeps to the rules: 5 pieces of 5 sets)
    const arts = inventory(1, 18, { setAt: (i) => sets[Math.max(i - 13, 0)] })
    const problem = problemOf(arts, [], {
      objective: constant(5),
      rules: (setKeys) =>
        setRuleOf(
          setKeys,
          Object.fromEntries(sets.map((set) => [set, [2, 4]]))
        ),
    })
    const found = (await fastSearch(problem, undefined, true))!
    expect(found).toMatchObject({ cutShort: true, feasible: false })
    const own = allArtifactSlotKeys.map(
      (slot, s) => arts.filter(({ slotKey }) => slotKey === slot)[13 + s]
    )
    const around = await fastSearch({ ...problem, around: own }, 0, true, 6)
    expect(around).toMatchObject({ cutShort: true, feasible: true })
    // (nothing left that is better than what is known already)
    const above = await fastSearch(problem, 6, true)
    expect(above!.cutShort).toBe(false)
    const small = await fastSearch(problemOf(inventory(1)), undefined, true)
    expect(small!.cutShort).toBe(false)
  })

  describe('looking carefully, where the slope at one build misleads', () => {
    const crit = (limit: number) =>
      sum(
        1,
        prod(
          min(
            sum(0.35, prod(1.5, r('cr')), threshold(r(blizzard), 4, 0.4, 0)),
            limit
          ),
          sum(0.5, r('cd'))
        )
      )
    /** So much for each point of `value` past `start`, up to `most` */
    const past = (
      value: SearchProblem['objective'],
      start: number,
      share: number,
      most: number
    ) => min(max(prod(share, sum(value, -start)), 0), most)
    const with4 = (set: string, bonus: SearchProblem['objective']) =>
      sum(1, threshold(r(set), 4, bonus, 0))
    it.each([
      {
        name: 'a stat at its cap, and a set that gives it too',
        objective: prod(atk, crit(1)),
      },
      {
        name: 'a bonus from a stat past what builds usually have',
        objective: prod(damage, sum(1, past(r('em'), 150, 0.004, 0.5))),
      },
      {
        name: 'a set that is worth more with more of a stat',
        objective: prod(damage, with4(blizzard, past(r('em'), 0, 0.0025, 0.8))),
      },
      {
        name: 'a set whose bonus by a stat is soon at its cap',
        objective: prod(damage, with4(blizzard, past(r('er'), 0, 0.9, 0.35))),
      },
      {
        name: 'a set that needs a stat no other build has a use for',
        objective: prod(damage, with4(noblesse, past(energy, 1.4, 1.5, 0.6))),
      },
    ])('finds the best build with $name', async ({ objective }) => {
      for (let seed = 1; seed <= 20; seed++) {
        const problem = { ...problemOf(inventory(seed, 7)), objective }
        const found = (await fastSearch(problem, undefined, true))!
        expect(found.cutShort).toBe(false)
        expect(found.value).toBeCloseTo(bestOf(problem).best, 6)
      }
    })
  })

  it('leaves a slot without pieces empty', async () => {
    const problem = problemOf(
      inventory(9).filter((a) => a.slotKey !== 'goblet')
    )
    const found = (await fastSearch(problem))!
    expect(found.arts.map((a) => a.slotKey)).toEqual(
      allArtifactSlotKeys.filter((s) => s !== 'goblet')
    )
    expect(found.value).toBeCloseTo(bestOf(problem).best, 6)
    expect(await fastSearch(problemOf([]))).toBeUndefined()
  })

  it('follows a damage most of which the pieces do not change', async () => {
    for (let seed = 60; seed < 66; seed++) {
      const problem = {
        ...problemOf(inventory(seed, 6)),
        objective: sum(5_000_000, damage),
      }
      const { best } = bestOf(problem)
      const found = (await fastSearch(problem))!
      expect((best - found.value) / (best - 5_000_000)).toBeLessThan(0.005)
    }
  })

  it.each([
    { shares: [3, 2200, 16, 1.5], from: 1, to: 24 },
    { shares: [1, 1500, 12, 1], from: 100, to: 111 },
  ])('finds the best of builds of several kinds that are worth more together than the slopes say, by $shares', async ({
    shares: [byAtk, byEnergy, byEm, byDamage],
    from,
    to,
  }) => {
    // (hits that scale with different stats: the logarithm of their sum bends up between them)
    const alike = sum(
      prod(byAtk, atk),
      prod(byEnergy, energy),
      prod(byEm, r('em')),
      prod(byDamage, damage)
    )
    for (let seed = from; seed <= to; seed++) {
      const problem = problemOf(inventory(seed, 7), [], { objective: alike })
      const found = (await fastSearch(problem, undefined, true))!
      expect(found.value).toBeCloseTo(bestOf(problem).best, 6)
    }
  })

  describe('where no slope shows what the pieces do', () => {
    const formulasRead = async (problem: SearchProblem) => {
      let count = 0
      const { kqmProblem } = solver
      const spy = vi.spyOn(solver, 'kqmProblem').mockImplementation((given) => {
        const made = kqmProblem(given)
        const valuesAt: typeof made.valuesAt = (stats) => {
          count++
          return made.valuesAt(stats)
        }
        return { ...made, valuesAt }
      })
      const found = await fastSearch(problem, undefined, true)
      spy.mockRestore()
      return { count, found: found! }
    }
    const bonus = threshold(r(noblesse), 2, 3, 0)

    it('does not try them all where they do nothing', async () => {
      const objective = sum(5, bonus)
      const problem = { ...problemOf(inventory(2)), objective }
      const { best } = bestOf(problem)
      const { found, count } = await formulasRead(problem)
      expect(found.value).toBe(best)
      expect(count).toBeLessThan(2000)
      const needs = [{ value: energy, min: 1.4 }]
      const needy = await formulasRead({ ...problem, constraints: needs })
      expect(needy.found.feasible).toBe(true)
      expect(needy.found.value).toBe(
        bestOf({ ...problem, constraints: needs }).best
      )
      expect(needy.count).toBeLessThan(2000)
    })

    it.each([
      {
        name: 'they do little',
        objective: prod(
          1000,
          sum(1, prod(1e-4, r('atk_'))),
          sum(1, prod(1e-4, r('cr')))
        ),
      },
      {
        name: 'what they do is little beside the teammates’ damage',
        objective: sum(5_000_000, prod(0.001, damage)),
      },
    ])('does not try them all where $name', async ({ objective }) => {
      // (248,832 builds, all worth nearly the same)
      for (const needs of [[], [{ value: energy, min: 1.5 }]]) {
        const problem = problemOf(inventory(1, 12), needs, { objective })
        const { found, count } = await formulasRead(problem)
        expect(found.value).toBe(bestOf(problem).best)
        expect(found.cutShort).toBe(false)
        expect(count).toBeLessThan(40_000)
      }
    })

    it('finds a threshold far from the usual builds', async () => {
      const problem = {
        ...problemOf(inventory(4, 6)),
        objective: sum(5, threshold(r('em'), 520, 1, 0), bonus),
      }
      const { best, met } = bestOf(problem)
      const { found } = await formulasRead(problem)
      expect(met).toBeGreaterThan(5000)
      expect(found.value).toBe(best)
    })
  })

  it('still finds the best build above a damage already reached', async () => {
    for (let seed = 1; seed <= 6; seed++) {
      const problem = problemOf(inventory(seed), [{ value: energy, min: 1.4 }])
      const free = (await fastSearch(problem))!
      const above = (await fastSearch(problem, free.value * 0.999))!
      expect(above.value).toBeCloseTo(free.value, 6)
      // (nothing above it: what it has is no more than the best)
      const none = await fastSearch(problem, free.value * 1.5)
      expect(none!.value).toBeLessThanOrEqual(free.value * (1 + 1e-9))
    }
  })

  it('gives the best builds seen with other set bonuses too', async () => {
    let distinct = 0
    for (let seed = 1; seed <= 12; seed++) {
      const { others, ...found } = (await fastSearch(
        problemOf(inventory(seed))
      ))!
      for (const { arts, value } of others) {
        expect(arts.map((a) => a.slotKey)).toEqual(allArtifactSlotKeys)
        expect(value).toBeLessThanOrEqual(found.value)
      }
      distinct += new Set(others.map(({ value }) => value)).size
    }
    expect(distinct).toBeGreaterThan(20)
  })

  describe('in given sets', () => {
    const pairs = sets.flatMap((a, i) => sets.slice(i + 1).map((b) => [a, b]))
    const wears = (
      arts: readonly Pick<ICachedArtifact, 'setKey'>[],
      worn: readonly string[]
    ) =>
      worn.every(
        (set) =>
          arts.filter((art) => art.setKey === set).length >=
          (worn.length > 1 ? 2 : 4)
      )

    it.each([
      { name: 'without a requirement', min: undefined },
      { name: 'with a requirement', min: 1.4 },
    ])('finds the best build that wears them, $name', async ({ min }) => {
      let possible = 0
      for (let seed = 1; seed <= 12; seed++) {
        const problem = problemOf(
          inventory(seed, 6),
          min === undefined ? [] : [{ value: energy, min }]
        )
        for (const worn of [...sets.map((set) => [set]), ...pairs]) {
          const { best, met } = bestOf({
            ...problem,
            rules: rulesOfPieces((build) => wears(build, worn)),
          })
          const found = await fastSearch(
            { ...problem, sets: worn },
            undefined,
            true
          )
          expect(!!found?.feasible).toBe(met > 0)
          if (!met) continue
          possible++
          expect(wears(found!.arts, worn)).toBe(true)
          expect(found!.value).toBeCloseTo(best, 6)
        }
      }
      expect(possible).toBeGreaterThan(70)
    })

    it('finds none of a set the pool lacks', async () => {
      const problem = problemOf(
        inventory(1).filter((art) => art.setKey !== emblem)
      )
      expect(await fastSearch({ ...problem, sets: [emblem] })).toBeUndefined()
      expect(
        await fastSearch({ ...problem, sets: [troupe, emblem] })
      ).toBeUndefined()
    })
  })

  describe('around a build', () => {
    /** Builds with the bonuses of each set, of each two sets, of one set's 2 pieces, and of none */
    const builds = (arts: readonly Art[], seed: number) => {
      const rand = random(seed)
      const wanted = [
        ...sets.map((set) => [set, set, set, set]),
        ...sets.flatMap((a, i) => sets.slice(i + 1).map((b) => [a, a, b, b])),
        ...sets.map((set) => [set, set]),
        [],
      ]
      return wanted.flatMap((worn) => {
        const left = allArtifactSlotKeys.toSorted(() => rand() - 0.5)
        const build = left.map((slot, i) => {
          const list = arts.filter(
            ({ slotKey, setKey }) =>
              slotKey === slot && (!worn[i] || setKey === worn[i])
          )
          return list[Math.floor(rand() * list.length)]
        })
        return build.includes(undefined as never) ? [] : [build]
      })
    }

    it.each([
      { name: 'without a requirement', min: undefined, least: 70 },
      { name: 'with a requirement', min: 1.2, least: 40 },
    ])('finds the best one with its set bonuses, $name', async ({
      min,
      least,
    }) => {
      let met = 0
      let isBest = 0
      for (let seed = 1; seed <= 12; seed++) {
        const problem = problemOf(
          inventory(seed, 6),
          min === undefined ? [] : [{ value: energy, min }]
        )
        for (const around of builds(problem.arts as Art[], seed)) {
          const own = bestOf({ ...problem, arts: around })
          const same = { ...problem, rules: rulesOfPieces(wearsSetsOf(around)) }
          const found = await fastSearch({ ...same, around }, undefined, true)
          if (!own.met) {
            expect(found).toBeUndefined()
            continue
          }
          met++
          const { best } = bestOf(same)
          if (own.best === best) isBest++
          expect(found!.feasible).toBe(true)
          expect(found!.value).toBeCloseTo(best, 6)
          expect(wearsSetsOf(around)(found!.arts)).toBe(true)
          // (from the best one: none is better)
          const again = await fastSearch(
            { ...same, around: found!.arts },
            undefined,
            true
          )
          expect(again!.value).toBe(found!.value)
        }
      }
      expect(met).toBeGreaterThan(least)
      expect(isBest).toBeLessThan(met * 0.2)
    })

    it('finds none around a build with a piece the member may not take', async () => {
      const problem = problemOf(inventory(3))
      const [around] = builds(problem.arts as Art[], 3)
      const arts = problem.arts.filter((art) => art !== around[2])
      expect(await fastSearch({ ...problem, around })).toBeDefined()
      expect(await fastSearch({ ...problem, arts, around })).toBeUndefined()
    })
  })

  describe('of several choices of sets', () => {
    type Worn = readonly Pick<ICachedArtifact, 'setKey'>[]
    const of = (arts: Worn, count: number) =>
      sets.filter((set) => arts.filter((a) => a.setKey === set).length >= count)
    const pairOf = (arts: Worn) => {
      const pair = of(arts, 2)
      return pair.length === 2 ? pair.join() : undefined
    }
    const fourOf = (arts: Worn): string | undefined => of(arts, 4)[0]
    const pairs = sets.flatMap((a, i) =>
      sets.slice(i + 1).map((b) => `${a},${b}`)
    )
    const held = (
      problem: SearchProblem,
      choiceOf: (arts: Worn) => string | undefined,
      choice?: string
    ): SearchProblem => ({
      ...problem,
      rules: rulesOfPieces((build) =>
        choice ? choiceOf(build) === choice : choiceOf(build) !== undefined
      ),
    })

    it.each([
      { name: 'the three best pairs', choiceOf: pairOf, all: pairs, wanted: 3 },
      {
        name: 'the three best pairs, with a requirement',
        choiceOf: pairOf,
        all: pairs,
        wanted: 3,
        min: 1.5,
      },
      {
        name: 'every set with 4 pieces',
        choiceOf: fourOf,
        all: sets,
        wanted: sets.length,
      },
      {
        name: 'every set with 4 pieces, with a requirement',
        choiceOf: fourOf,
        all: sets,
        wanted: sets.length,
        min: 1.3,
      },
    ])('finds the best build of each of $name', async ({
      choiceOf,
      all,
      wanted,
      min,
    }) => {
      let possible = 0
      for (let seed = 1; seed <= 20; seed++) {
        const problem = problemOf(
          inventory(seed, 5),
          min === undefined ? [] : [{ value: energy, min }]
        )
        const best = all
          .map((choice) => ({
            choice,
            ...bestOf(held(problem, choiceOf, choice)),
          }))
          .filter(({ met }) => met)
          .sort((a, b) => b.best - a.best)
          .slice(0, wanted)
        const found = await fastSearch(
          held(problem, choiceOf),
          undefined,
          true,
          wanted
        )
        const ranked = (found?.others ?? []).filter(({ feasible }) => feasible)
        expect(ranked.map(({ arts }) => choiceOf(arts))).toEqual(
          best.map(({ choice }) => choice)
        )
        for (const [i, { value }] of ranked.entries()) {
          expect(value).toBeCloseTo(best[i].best, 6)
          // (one choice searched alone: the same)
          const alone = held(problem, choiceOf, best[i].choice)
          const own = await fastSearch(alone, undefined, true)
          expect(own!.value).toBeCloseTo(best[i].best, 6)
          const only = await fastSearch(alone, undefined, true, 2)
          expect(only!.others.map((build) => build.value)).toEqual([
            expect.closeTo(best[i].best, 6),
          ])
        }
        possible += best.length
      }
      expect(possible).toBeGreaterThan(30)
    })

    it('finds the three best pairs of hundreds that are much alike', async () => {
      const many = allArtifactSetKeys.slice(0, 24)
      const pairIn = (arts: Worn) =>
        many
          .filter((set) => arts.filter((a) => a.setKey === set).length === 2)
          .join()
      for (let seed = 51; seed <= 55; seed++) {
        // (one piece of each set per slot, but no flower: every build is two pairs)
        const arts = inventory(seed, many.length, {
          setAt: (i) => many[i],
          alike: 0.3,
        }).filter(({ slotKey }) => slotKey !== 'flower')
        const problem = {
          ...problemOf(arts, [{ value: energy, min: 1.65 }]),
          rules: rulesOfPieces((build) => pairIn(build).includes(',')),
        }
        const best = bestOfEach(problem, pairIn)
        expect(best.length).toBeGreaterThan(150)
        const found = await fastSearch(problem, undefined, true, 3)
        expect(
          found!.others.map(({ arts, value }) => ({
            choice: pairIn(arts),
            value,
          }))
        ).toEqual(
          best.slice(0, 3).map(({ choice, value }) => ({
            choice,
            value: expect.closeTo(value, 6),
          }))
        )
      }
    })

    it('finds as many where no piece changes the damage', async () => {
      const found = await fastSearch(
        {
          ...held(
            problemOf(inventory(2), [{ value: energy, min: 1.4 }]),
            pairOf
          ),
          objective: constant(5),
        },
        undefined,
        true,
        3
      )
      const ranked = found!.others.filter(({ feasible }) => feasible)
      expect(ranked.map(({ value }) => value)).toEqual([5, 5, 5])
      expect(new Set(ranked.map(({ arts }) => pairOf(arts))).size).toBe(3)
    })

    it('looks only at the set bonuses the rules leave', () => {
      const plansFor = (rules: SetRules) =>
        setPlans({
          setKeys: sets,
          slotsWith: sets.map(() => new Set(allArtifactSlotKeys.keys())),
          counts: () => true,
          valuesOf: ({ a, n, b }) => [a + 10 * n + 100 * b],
          allowed: rules(sets),
        }).map(({ a, n, b }) => [sets[a], n, ...(b < 0 ? [] : [sets[b]])])
      // (2 of a set and any other pieces: 2 more of it are the plan with 4)
      expect(
        plansFor(rulesOfPieces((build) => fourOf(build) === blizzard))
      ).toEqual([[blizzard, 4]])
      expect(
        plansFor(
          rulesOfPieces((build) => pairOf(build) === `${troupe},${emblem}`)
        )
      ).toEqual([[troupe, 2, emblem]])
      const with4Only = plansFor((setKeys) =>
        setRuleOf(setKeys, { [emblem]: [2] })
      )
      expect(with4Only).toContainEqual([emblem, 4])
      expect(with4Only).not.toContainEqual([emblem, 2])
      expect(with4Only).toContainEqual([troupe, 2])
    })
  })

  it('has nothing to follow without damage', async () => {
    expect(
      await fastSearch({ ...problemOf(inventory(1)), objective: constant(0) })
    ).toBeUndefined()
  })
})
