/**
 * The fast search against every build of small random inventories: team-like damage (products of
 * sums, a CRIT cap, 2- and 4-piece bonuses, RES, a reaction), with and without requirements.
 */
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import * as solver from '@genshin-optimizer/gi/solver'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  dynRead,
  frac,
  max,
  min,
  precompute,
  prod,
  res,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { describe, expect, it, vi } from 'vitest'
import { fastSearch } from '../fastSearch'
import type { SearchProblem } from '../searchProblem'
import { setPlans } from '../setPlans'
import { meetsSetRules } from '../setRules'

const sets = [
  'GladiatorsFinale',
  'WanderersTroupe',
  'NoblesseOblige',
  'EmblemOfSeveredFate',
  'BlizzardStrayer',
] as const satisfies readonly ArtifactSetKey[]
const [gladiators, troupe, noblesse, emblem, blizzard] = sets
const r = (key: string) => dynRead(key)

type Art = ICachedArtifact & { stats: Record<string, number> }

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function inventory(seed: number, perSlot = 8): Art[] {
  const rand = random(seed)
  const mains = {
    flower: ['hp'],
    plume: ['atk'],
    sands: ['atk_', 'er', 'em'],
    goblet: ['dmg_', 'atk_', 'em'],
    circlet: ['cr', 'cd', 'atk_'],
  }
  const most: Record<string, number> = {
    hp: 4780,
    atk: 311,
    atk_: 0.466,
    er: 0.518,
    em: 187,
    dmg_: 0.466,
    cr: 0.311,
    cd: 0.622,
  }
  return allArtifactSlotKeys.flatMap((slotKey) =>
    Array.from({ length: perSlot }, (_, i) => {
      const pick = <T>(list: readonly T[]) =>
        list[Math.floor(rand() * list.length)]
      const mainStatKey = pick(mains[slotKey])
      const stats: Record<string, number> = {
        [mainStatKey]: most[mainStatKey],
      }
      for (const key of ['atk_', 'atk', 'er', 'em', 'cr', 'cd'])
        if (key !== mainStatKey && rand() < 0.6)
          stats[key] = most[key] * 0.45 * rand()
      const setKey = pick(sets)
      stats[setKey] = 1
      return { id: `${slotKey}${i}`, slotKey, setKey, mainStatKey, stats }
    })
  ) as unknown as Art[]
}

const atk = sum(
  prod(900, sum(1, r('atk_'), threshold(r(gladiators), 2, 0.18, 0))),
  r('atk')
)
const damage = sum(
  prod(
    atk,
    sum(
      1,
      prod(
        min(max(sum(0.05, r('cr'), threshold(r(blizzard), 4, 0.2, 0)), 0), 1),
        sum(0.5, r('cd'))
      )
    ),
    sum(
      1,
      r('dmg_'),
      threshold(r(emblem), 4, 0.35, 0),
      threshold(r(blizzard), 2, 0.15, 0)
    ),
    res(sum(0.1, threshold(r(noblesse), 4, -0.4, 0)))
  ),
  prod(400, sum(1, prod(2.78, frac(r('em'), 1400))))
)
const energy = sum(1, r('er'), threshold(r(emblem), 2, 0.2, 0))

const problemOf = (
  arts: Art[],
  constraints: SearchProblem['constraints'] = [],
  more: Partial<SearchProblem> = {}
): SearchProblem => ({
  arts,
  objective: damage,
  constraints,
  values: (art) => (art as Art).stats,
  ...more,
})

/** The best of every build (that meets the requirements and set rules), and how many do */
function bestOf({ arts, objective, constraints, allowed }: SearchProblem) {
  const bySlot = allArtifactSlotKeys
    .map((slot) => arts.filter((a) => a.slotKey === slot) as Art[])
    .filter((slot) => slot.length)
  const compute = precompute(
    [objective, ...constraints.map((c) => c.value)] as OptNode[],
    {},
    (read) => read.path[1],
    bySlot.length
  )
  let best = Number.NEGATIVE_INFINITY
  let met = 0
  const go = (i: number, build: Art[]) => {
    if (i < bySlot.length) {
      for (const art of bySlot[i]) go(i + 1, [...build, art])
      return
    }
    const [value, ...reached] = compute(
      build.map((a) => ({ values: a.stats })) as never
    )
    if (constraints.some((c, j) => !(reached[j] >= c.min))) return
    if (allowed && !allowed(build)) return
    met++
    best = Math.max(best, value)
  }
  go(0, [])
  return { best, met }
}
const countOf = (arts: readonly ICachedArtifact[], set: ArtifactSetKey) =>
  arts.filter((a) => a.setKey === set).length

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
    } as Parameters<typeof meetsSetRules>[1]
    const problem = problemOf(arts, [], {
      allowed: (build) => meetsSetRules(build, exclusion),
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
      allowed: (build) =>
        choice ? choiceOf(build) === choice : choiceOf(build) !== undefined,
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
      const plansFor = (allowed: SearchProblem['allowed']) =>
        setPlans({
          setKeys: sets,
          slotsWith: sets.map(() => new Set(allArtifactSlotKeys.keys())),
          counts: () => true,
          valuesOf: ({ a, n, b }) => [a + 10 * n + 100 * b],
          allowed,
        }).map(({ a, n, b }) => [sets[a], n, ...(b < 0 ? [] : [sets[b]])])
      // (2 of a set and any other pieces: 2 more of it are the plan with 4)
      expect(plansFor((build) => fourOf(build) === blizzard)).toEqual([
        [blizzard, 4],
      ])
      expect(
        plansFor((build) => pairOf(build) === `${troupe},${emblem}`)
      ).toEqual([[troupe, 2, emblem]])
      const with4Only = plansFor((build) =>
        meetsSetRules(build, { [emblem]: [2] })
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
