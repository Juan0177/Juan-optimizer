import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import { constant, precompute } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { fastSearch } from '../fastSearch'
import { nextBuilds, wearsSetsOf } from '../nextBuilds'
import type { SearchProblem } from '../searchProblem'
import { rulesOfPieces } from '../setRules'
import type { Art } from './searchProblems'
import {
  countOf,
  energy,
  inventory,
  problemOf,
  random,
  setOf,
  sets,
} from './searchProblems'

const idsOf = (arts: readonly ICachedArtifact[]) => arts.map((a) => a.id).join()

/** Every build that meets the requirements and set rules, the best first */
function allOf({ arts, objective, constraints, rules }: SearchProblem) {
  const allowed = rules?.(sets)
  const bySlot = allArtifactSlotKeys.map(
    (slot) => arts.filter((a) => a.slotKey === slot) as Art[]
  )
  const compute = precompute(
    [objective, ...constraints.map((c) => c.value)] as OptNode[],
    {},
    (read) => read.path[1],
    bySlot.length
  )
  const found: { ids: string; value: number }[] = []
  const go = (i: number, build: Art[]) => {
    if (i < bySlot.length) {
      for (const art of bySlot[i]) go(i + 1, [...build, art])
      return
    }
    const [value, ...reached] = compute(
      build.map((a) => ({ values: a.stats })) as never
    )
    if (constraints.some((c, j) => !(reached[j] >= c.min))) return
    if (allowed && !allowed(build.map(setOf))) return
    found.push({ ids: idsOf(build), value })
  }
  go(0, [])
  return found.sort((a, b) => b.value - a.value)
}

/** The best build of a small inventory, and the search for the ones after it in the same sets */
async function sameSets(
  arts: Art[],
  constraints: SearchProblem['constraints'] = []
) {
  const best = (await fastSearch(
    problemOf(arts, constraints),
    undefined,
    true
  ))!
  const problem = problemOf(arts, constraints, {
    rules: rulesOfPieces(wearsSetsOf(best.arts)),
  })
  return { best, problem }
}

describe('the next best builds in the same sets', () => {
  it.each([
    { name: 'without a requirement', need: undefined },
    { name: 'with an Energy Recharge requirement', need: [1.2, 1.9] },
  ])('are the ones trying every build finds, $name', async ({ need }) => {
    let possible = 0
    let missed = 0
    for (let seed = 1; seed <= 24; seed++) {
      const min = need && need[0] + random(seed)() * (need[1] - need[0])
      const { best, problem } = await sameSets(
        inventory(seed, 7),
        min === undefined ? [] : [{ value: energy, min }]
      )
      if (!best.feasible) continue
      const every = allOf(problem).slice(0, 6)
      const found = await nextBuilds(problem, best.arts, 6)
      expect(found).toHaveLength(every.length)
      possible += every.length
      for (const [i, { value }] of every.entries())
        if (Math.abs(found[i].value - value) > 1e-6) missed++
    }
    expect(possible).toBeGreaterThan(80)
    expect(missed).toBe(0)
  })

  it('keep the set bonuses, are all different, the best first', async () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { best, problem } = await sameSets(inventory(seed, 8))
      const wears = wearsSetsOf(best.arts)
      const found = await nextBuilds(problem, best.arts, 6)
      expect(new Set(found.map((b) => idsOf(b.arts))).size).toBe(found.length)
      for (const [i, build] of found.entries()) {
        expect(build.arts.map((a) => a.slotKey)).toEqual(allArtifactSlotKeys)
        expect(wears(build.arts)).toBe(true)
        expect(build.feasible).toBe(true)
        if (i)
          expect(build.value).toBeLessThanOrEqual(
            found[i - 1].value * (1 + 1e-9)
          )
      }
    }
  })

  it('start from any build of those sets and find the same ones', async () => {
    const { best, problem } = await sameSets(inventory(4, 8))
    const found = await nextBuilds(problem, best.arts, 6)
    const again = await nextBuilds(problem, found.at(-1)!.arts, 6)
    expect(again.map((b) => idsOf(b.arts))).toEqual(
      found.map((b) => idsOf(b.arts))
    )
  })

  it('are none but the build itself with no other piece to wear', async () => {
    const [flower, plume, sands, goblet, circlet] = allArtifactSlotKeys.map(
      (slot) => inventory(2).find((a) => a.slotKey === slot)!
    )
    const only = [flower, plume, sands, goblet, circlet]
    const found = await nextBuilds(problemOf(only), only, 6)
    expect(found.map((b) => idsOf(b.arts))).toEqual([idsOf(only)])
  })

  it('are none when the build has an empty slot or the count is 0', async () => {
    const { best, problem } = await sameSets(inventory(3))
    expect(await nextBuilds(problem, best.arts.slice(1), 6)).toEqual([])
    expect(await nextBuilds(problem, best.arts, 0)).toEqual([])
  })

  it('never go under a requirement, from a build that misses it too', async () => {
    const constraints = [{ value: energy, min: 1.35 }]
    const { best, problem } = await sameSets(inventory(6, 8), constraints)
    expect(best.feasible).toBe(true)
    const poor = problemOf(problem.arts as Art[], [], {
      rules: problem.rules,
    })
    const from = (await nextBuilds(poor, best.arts, 6))[0]
    const found = await nextBuilds(problem, from.arts, 6)
    const met = new Set(allOf(problem).map((b) => b.ids))
    expect(found.length).toBeGreaterThan(0)
    for (const build of found) expect(met.has(idsOf(build.arts))).toBe(true)
  })

  it('are given for damage the pieces do not change, all worth the same', async () => {
    const { best, problem } = await sameSets(inventory(5))
    const found = await nextBuilds(
      { ...problem, objective: constant(1000) },
      best.arts,
      6
    )
    expect(found).toHaveLength(6)
    expect(new Set(found.map((b) => b.value))).toEqual(new Set([1000]))
  })

  it('stop when told to', async () => {
    const { best, problem } = await sameSets(inventory(5))
    expect(await nextBuilds(problem, best.arts, 6, () => true)).toEqual([])
  })
})

describe('the sets a build wears', () => {
  const build = (...keys: ArtifactSetKey[]) =>
    keys.map((setKey) => ({ setKey }))
  const [a, b, c, d, e] = sets
  it('are its 4 pieces, whatever the fifth is', () => {
    const wears = wearsSetsOf(build(a, a, a, a, b))
    expect(wears(build(c, a, a, a, a))).toBe(true)
    expect(wears(build(a, a, a, a, a))).toBe(true)
    expect(wears(build(a, a, a, b, b))).toBe(false)
    expect(wears(build(b, b, b, b, a))).toBe(false)
  })
  it('are its two pairs, in any slots', () => {
    const wears = wearsSetsOf(build(a, a, b, b, c))
    expect(wears(build(b, a, b, a, d))).toBe(true)
    expect(wears(build(a, a, a, b, b))).toBe(true)
    expect(wears(build(a, a, c, c, b))).toBe(false)
    expect(wears(build(a, a, a, a, b))).toBe(false)
  })
  it('are one pair, or none at all', () => {
    expect(wearsSetsOf(build(a, a, b, c, d))(build(c, a, b, a, e))).toBe(true)
    expect(wearsSetsOf(build(a, a, b, c, d))(build(a, a, b, b, d))).toBe(false)
    expect(wearsSetsOf(build(a, b, c, d, e))(build(e, d, c, b, a))).toBe(true)
    expect(wearsSetsOf(build(a, b, c, d, e))(build(a, a, c, d, e))).toBe(false)
  })
  it('count 3 pieces as 2', () => {
    const wears = wearsSetsOf(build(a, a, a, b, b))
    expect(wears(build(a, a, b, b, b))).toBe(true)
    expect(countOf(inventory(1), a)).toBeGreaterThan(0)
  })
})
