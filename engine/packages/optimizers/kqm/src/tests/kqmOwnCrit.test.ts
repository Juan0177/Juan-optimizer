import type { KqmSets } from '@genshin-optimizer/gi/solver'
import {
  kqmFormulaIR,
  kqmRollValue,
  scoreOf,
} from '@genshin-optimizer/gi/solver'
import { describe, expect, it, vi } from 'vitest'
import { kqmValues } from '../kqmArtifacts'
import { underOwnCrit } from '../kqmOwnCrit'
import type { FoundBuild } from '../kqmRunSearches'
import type { Problem } from '../kqmSpace'
import { compile } from '../kqmSpace'
import type { KqmBuild } from '../kqmTypes'

const sets: KqmSets = { NoblesseOblige: 4 }
const roll = {
  er: kqmRollValue('enerRech_'),
  crit: kqmRollValue('critRate_'),
  atk: kqmRollValue('atk_'),
}

const build = (rolls: KqmBuild['rolls']): KqmBuild => ({
  weapon: { key: 'FavoniusLance', refinement: 5 },
  sets,
  mains: { sands: 'atk_', goblet: 'atk_', circlet: 'atk_' },
  rolls,
})
const amount = (own: KqmBuild, key: string) => kqmValues(own)[key] ?? 0

const read = (key: string) => ({
  operation: 'read' as const,
  type: 'number' as const,
  path: ['art', key],
  operands: [] as const,
})
/** Damage by ATK alone; `needs`: the holder's Energy Recharge, and a teammate's (0.5 worn) */
const problemOf = (needs: [number, number]): Problem =>
  compile(
    {
      graph: kqmFormulaIR([
        read('atk_'),
        read('enerRech_'),
        { operation: 'const', type: 'number', value: 0.5, operands: [] },
      ]),
      nTerms: 1,
      mins: needs,
      scales: ['atk_', 'enerRech_'],
      paths: [
        ['basic', 'enerRech_'],
        ['basic', 'enerRech_'],
      ],
      members: ['KaedeharaKazuha', 'RaidenShogun'],
    },
    'kqms'
  )

const ROLLS = 20
/** The most ATK that meets the holder's requirements and floors: what the search workers find */
const searchSet = async (own: KqmSets, problem: Problem, like: FoundBuild) => {
  const fixed = build({})
  const least = (key: string, size: number) => {
    const min = Math.max(
      0,
      ...problem.mins.filter(
        (_, i) =>
          problem.paths[i].at(-1) === key &&
          problem.members[i] !== 'RaidenShogun'
      )
    )
    return Math.max(0, Math.ceil((min - amount(fixed, key)) / size - 1e-9))
  }
  const er = least('enerRech_', roll.er)
  const crit = least('critRate_', roll.crit)
  const found = build({
    enerRech_: er,
    critRate_: crit,
    atk_: ROLLS - er - crit,
  })
  return {
    ...like,
    build: { ...found, sets: own },
    problem,
    score: scoreOf(problem, kqmValues(found)),
  }
}

/** The team's needs with the holder's CRIT: `perCrit` of a roll's less for each roll of it */
const world = (perCrit: number, base: number, teammate: number) => {
  const known = new Map<number, Problem>()
  const at = (own: KqmBuild) => {
    const crit = own.rolls.critRate_ ?? 0
    let problem = known.get(crit)
    if (!problem)
      known.set(
        crit,
        (problem = problemOf([
          base - perCrit * crit * roll.er,
          teammate - 0.1 * crit,
        ]))
      )
    return problem
  }
  const kept = new Map<string, Problem | undefined>()
  const search = vi.fn(searchSet)
  const run = async (now: KqmBuild, found?: KqmBuild) => {
    const problem = at(now)
    const first = found
      ? { build: found, problem, score: scoreOf(problem, kqmValues(found)) }
      : await searchSet(sets, problem, {} as FoundBuild)
    const [best] = await underOwnCrit([first], {
      every: false,
      member: 'KaedeharaKazuha',
      now,
      problemOf: async ({ build }) => at(build),
      searchSet: search,
      keep: async (key, make) => {
        if (!kept.has(key)) kept.set(key, make())
        return kept.get(key)
      },
    })
    return { first, best, met: scoreOf(at(best.build), kqmValues(best.build)) }
  }
  return { run, search }
}

const fixedEr = amount(build({}), 'enerRech_')

describe('a Favonius holder’s build under its own CRIT', () => {
  it('keeps the CRIT that a teammate’s Energy hangs on, and no more', async () => {
    // (each roll of CRIT gives the teammate 0.1 of what it lacks)
    for (const [teammate, crit] of [
      [0.55, 1],
      [0.7, 2],
      [0.8, 3],
    ]) {
      const { run } = world(0, fixedEr + 5 * roll.er, teammate)
      const { first, best, met } = await run(build({ critRate_: 3 }))
      expect(first.score.deficit).toBe(0)
      expect(first.build.rolls.critRate_).toBe(0)
      expect(best.build.rolls).toEqual({
        enerRech_: 5,
        critRate_: crit,
        atk_: 15 - crit,
      })
      expect([best.score.deficit, met.deficit]).toEqual([0, 0])
    }
  })

  it('gives up no Energy Recharge for less CRIT that the team can do without', async () => {
    // (0.4 of a roll of Energy Recharge for each of CRIT: 4 of them save 1, 3 do as well)
    const { run } = world(0.4, fixedEr + 5 * roll.er, 0.65)
    const { best, met } = await run(build({ critRate_: 4 }))
    expect(best.build.rolls).toEqual({ enerRech_: 4, critRate_: 3, atk_: 13 })
    expect([best.score.deficit, met.deficit]).toEqual([0, 0])
  })

  it('takes the Energy Recharge that its lower CRIT asks for, where that costs less', async () => {
    const { run } = world(0.5, fixedEr + 5 * roll.er, 0.5)
    const { best, met } = await run(build({ critRate_: 4 }))
    // (4 rolls of CRIT save 2 of Energy Recharge: neither is worth ATK here)
    expect(best.build.rolls).toEqual({ enerRech_: 5, critRate_: 0, atk_: 15 })
    expect([best.score.deficit, met.deficit]).toEqual([0, 0])
  })

  it('spares the Energy Recharge that its higher CRIT gives', async () => {
    const { run } = world(0.5, fixedEr + 5 * roll.er, 0.5)
    const { best, met } = await run(
      build({}),
      build({ enerRech_: 5, critRate_: 4, atk_: 11 })
    )
    expect(best.build.rolls).toEqual({ enerRech_: 3, critRate_: 4, atk_: 13 })
    expect([best.score.deficit, met.deficit]).toEqual([0, 0])
  })

  it('leaves a build that holds as it is, without another search', async () => {
    const { run, search } = world(0, fixedEr + 5 * roll.er, 0.5)
    const { first, best } = await run(build({ critRate_: 4 }))
    expect(best.build).toEqual(first.build)
    expect(search).not.toHaveBeenCalled()
  })
})
