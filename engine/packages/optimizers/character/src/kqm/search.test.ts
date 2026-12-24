import type { OptNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  customRead,
  frac,
  max,
  min,
  optimize,
  precomputeSource,
  prod,
  res,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import {
  customOf,
  holds,
  pick,
  placedOf,
  rng,
} from '../tests/customRollsOracle.js'
import { kqmFormulaIR } from './formulaIR.js'
import { splitFormulas } from './formulas.js'
import { kqmsAllocator } from './kqmsAllocator.js'
import type { KqmMains, KqmMainValues, KqmSets } from './pieces.js'
import { kqmStatValues } from './pieces.js'
import type { KqmProblem } from './problem.js'
import { betterScore, kqmProblem, scoreAt, scoreOf, UNMADE } from './problem.js'
import { placeRolls } from './rolls.js'
import { screenSets } from './screenSets.js'
import { distinctMains, searchSet } from './search.js'
import type { KqmStandard } from './standards.js'

const read = (key: string) => customRead(['dyn', key])
/**
 * A problem compiled as KQM compiles one (`precomputeSource`, one slot, no initial values): an ATK ×
 * CRIT hit against resistance, an EM hit with a set threshold, and an Energy Recharge requirement
 */
function compiled() {
  const formulas = optimize(
    [
      prod(
        sum(constant(1), read('atk_')),
        sum(
          constant(1),
          prod(
            min(constant(1), sum(constant(0.05), read('critRate_'))),
            sum(constant(0.5), read('critDMG_'))
          )
        ),
        res(sum(constant(0.1), prod(constant(-1), read('hydro_res_'))))
      ),
      prod(
        threshold(
          read('GildedDreams'),
          constant(4),
          constant(1.5),
          constant(1)
        ),
        frac(read('eleMas'), constant(2000)),
        max(read('atk'), constant(100))
      ),
      sum(constant(1), read('enerRech_')),
    ],
    {},
    () => false
  )
  const scales = new Set<string>()
  const source = precomputeSource(
    formulas,
    {},
    (n) => {
      scales.add(n.path[1] as string)
      return n.path[1] as string
    },
    1
  )
  return { source, scales: [...scales] }
}
/** The compiled source as `precompute` runs it: stats read by name from an object */
const byName = (source: string) =>
  new Function('b', source) as (
    b: { values: Record<string, number> }[]
  ) => number[]

// deterministic random stats, with the cases that read differently: missing, NaN, -0, negative
let seed = 7
const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
const keys = [
  'atk_',
  'critRate_',
  'critDMG_',
  'hydro_res_',
  'GildedDreams',
  'eleMas',
  'atk',
  'enerRech_',
  'pyro_dmg_',
  'NoblesseOblige',
]
function stats(): Record<string, number> {
  const v: Record<string, number> = {}
  for (const k of keys) {
    const x = rand()
    if (x < 0.1) continue
    v[k] =
      x < 0.13
        ? Number.NaN
        : x < 0.16
          ? -0
          : x < 0.3
            ? -rand() * 3
            : k === 'GildedDreams'
              ? Math.floor(rand() * 5)
              : rand() * (k === 'eleMas' || k === 'atk' ? 900 : 2)
  }
  return v
}
const same = (a: ArrayLike<number>, b: ArrayLike<number>) =>
  a.length === b.length && Array.from(a).every((x, i) => Object.is(x, b[i]))

describe('KQM problems read their stats from an array', () => {
  const { source, scales } = compiled()
  const spec = { source, nTerms: 2, mins: [1.2], scales }

  it('prepares the same stats as a materialized build for every rarity and off-piece', () => {
    const problem = kqmProblem(spec)
    const values = {
      atk: 311,
      atk_: 0.466,
      critRate_: 0.311,
      fourStarSets: ['Instructor'],
      fourStarMains: { atk: 232, atk_: 0.348, critRate_: 0.232 },
    }
    for (const sets of [
      { GildedDreams: 4 },
      { GildedDreams: 2, Instructor: 2 },
      { Instructor: 4 },
    ]) {
      const prepare = kqmsAllocator(problem, sets, values)
      for (const off of ['sands', 'goblet', 'circlet'] as const) {
        const mains: KqmMains = {
          sands: 'atk_',
          goblet: 'atk_',
          circlet: 'critRate_',
          off,
        }
        const stats = kqmStatValues({ sets, mains, rolls: {} }, values)
        expect(prepare(mains).baseStats).toEqual(problem.statsOf(stats))
      }
    }
  })

  it('reuses a single greedy allocation and fills the unused rolls', () => {
    const problem = kqmProblem({
      source: 'const a=(b[0].values["atk_"] ?? 0);return [a]',
      scales: ['atk_'],
      nTerms: 1,
      mins: [],
    })
    let tried = 0
    const { score } = problem.tries
    problem.tries.score = (count) => {
      tried += count
      score(count)
    }
    const mains: KqmMains = { sands: 'atk_', goblet: 'atk_', circlet: 'atk_' }
    const winner = searchSet(problem, {}, [mains], { atk_: 0.466 })!
    expect(winner.rolls.atk_).toBe(4)
    expect(Object.values(winner.rolls).reduce((a, b) => a + b, 0)).toBe(20)
    expect(tried).toBe(4)
  })

  it('with the same values as the stats read by name, whole or in parts', () => {
    const ref = byName(source)
    for (const inParts of [false, true]) {
      const problem = kqmProblem(spec, inParts)
      for (let i = 0; i < 500; i++) {
        const v = stats()
        const want = ref([{ values: v }])
        expect(same(problem.valuesAt(problem.statsOf(v)), want)).toBe(true)
        expect(scoreAt(problem, problem.statsOf(v))).toEqual(
          scoreOf(problem, v)
        )
      }
    }
  })

  it('one column per stat read, in the order read; other stats -1', () => {
    const problem = kqmProblem(spec)
    expect([...problem.columns].sort()).toEqual([...scales].sort())
    expect(problem.columns.map((k) => problem.columnOf(k))).toEqual(
      problem.columns.map((_, j) => j)
    )
    expect(problem.columnOf('pyro_dmg_')).toBe(-1)
    expect(problem.statsOf({ atk_: 0.5 })[problem.columnOf('atk_')]).toBe(0.5)
    expect(problem.statsOf({})[problem.columnOf('eleMas')]).toBe(0)
  })

  it('reads in another form go by name, as compiled', () => {
    // (should `precompute` write its reads differently, nothing is rewritten)
    const other = source.replaceAll(' ?? 0)', ' || 0)')
    expect(other).not.toBe(source)
    const ref = byName(other)
    const problem = kqmProblem({ ...spec, source: other })
    expect([...problem.columns].sort()).toEqual([...scales].sort())
    for (let i = 0; i < 200; i++) {
      const v = stats()
      const want = ref([{ values: v }])
      expect(same(problem.valuesAt(problem.statsOf(v)), want)).toBe(true)
    }
  })

  it('in parts, the same values while a few stats change at a time, as a search tries them', () => {
    const ref = byName(source)
    const reads: string[] = []
    const arrayed = source.replace(
      /\(b\[0\]\.values\["([^"]*)"\] \?\? 0\)/g,
      (_, key: string) =>
        `V[${reads.includes(key) ? reads.indexOf(key) : reads.push(key) - 1}]`
    )
    // (each stat its own part, or all in one; parts of one statement each, or as large as allowed)
    for (const bits of [reads.map((_, j) => 1 << j), reads.map(() => 1)])
      for (const functionChars of [1, undefined]) {
        const run = splitFormulas(
          arrayed,
          bits,
          new Float64Array(3),
          functionChars
        )!
        const at = new Float64Array(reads.length)
        for (let i = 0; i < 2000; i++) {
          // one stat or a few changed (and back: what a try leaves differs by a rounding)
          for (let n = 1 + Math.floor(rand() * 3); n > 0; n--) {
            const j = Math.floor(rand() * reads.length)
            const x = rand()
            at[j] =
              x < 0.05
                ? Number.NaN
                : x < 0.1
                  ? -0
                  : x < 0.15
                    ? 0
                    : at[j] + (rand() - 0.5) * 0.3
          }
          const values = Object.fromEntries(reads.map((k, j) => [k, at[j]]))
          expect(same(run(at), ref([{ values }]))).toBe(true)
        }
      }
  })

  it('a source in another form runs whole', () => {
    // (a statement on a line of its own form)
    const other = source.replace('\n,', '\n ,')
    expect(other).not.toBe(source)
    expect(splitFormulas(other, [], new Float64Array(3))).toBeUndefined()
    const ref = byName(other)
    const problem = kqmProblem({ ...spec, source: other }, true)
    for (let i = 0; i < 200; i++) {
      const v = stats()
      expect(
        same(problem.valuesAt(problem.statsOf(v)), ref([{ values: v }]))
      ).toBe(true)
    }
  })

  it('places the same rolls either way', () => {
    // the array kernel against the same formulas read by name (the fallback compiles them as is)
    const viaArray = kqmProblem(spec)
    const viaParts = kqmProblem(spec, true)
    const viaName = kqmProblem({
      ...spec,
      source: source.replace('"use strict";', '"use strict";const b0_=b[0];'),
    })
    // (`b[0]` left in the source: the by-name path)
    expect(viaName.columns.length).toBe(viaArray.columns.length)
    const mainValues = {
      atk_: 0.466,
      critRate_: 0.311,
      critDMG_: 0.622,
      eleMas: 186.5,
      enerRech_: 0.518,
      hp: 4780,
      atk: 311,
    }
    const choices: KqmMains[] = [
      { sands: 'atk_', goblet: 'atk_', circlet: 'critRate_' },
      { sands: 'enerRech_', goblet: 'atk_', circlet: 'critDMG_' },
      { sands: 'eleMas', goblet: 'eleMas', circlet: 'eleMas' },
    ]
    for (const mains of choices)
      for (const sets of [{}, { GildedDreams: 4 }, { NoblesseOblige: 2 }]) {
        const a = placeRolls(viaArray, sets, mains, mainValues)
        const b = placeRolls(viaName, sets, mains, mainValues)
        expect(a).toEqual(b)
        expect(Object.is(a.score.total, b.score.total)).toBe(true)
        expect(placeRolls(viaParts, sets, mains, mainValues)).toEqual(a)
      }
  })
})

describe('a member’s builds', () => {
  /** What 4 pieces give, and to which stat */
  const bonuses = {
    MarechausseeHunter: ['critRate_', 0.36],
    BlizzardStrayer: ['critRate_', 0.4],
    GladiatorsFinale: ['atk_', 0.4],
    HeartOfDepth: ['hydro_dmg_', 0.35],
    WanderersTroupe: ['eleMas', 160],
    EmblemOfSeveredFate: ['enerRech_', 0.2],
    NymphsDream: ['critDMG_', 0.3],
  } as const
  const setsOf = Object.entries(bonuses) as [
    keyof typeof bonuses,
    readonly [string, number],
  ][]
  /** A member's damage: sums that multiply, with caps, a set's threshold and a requirement */
  const memberProblem = (
    seed: number,
    withSets = false,
    standard?: KqmProblem['standard']
  ) => {
    const read = (key: string) =>
      sum(
        customRead(['dyn', key]),
        ...setsOf.flatMap(([set, [stat, amount]]) =>
          withSets && stat === key
            ? [
                threshold(
                  customRead(['dyn', set]),
                  constant(4),
                  constant(amount),
                  constant(0)
                ),
              ]
            : []
        )
      )
    let state = seed
    const random = () =>
      (state = (state * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
    const share = (key: string, scale: number) =>
      prod(constant(random() * scale), read(key))
    const crit = sum(
      constant(1),
      prod(
        min(
          constant(1),
          sum(constant(0.05 + random() * 0.4), read('critRate_'))
        ),
        sum(constant(0.5 + random()), read('critDMG_'))
      )
    )
    const hit = () =>
      prod(
        sum(
          constant(900),
          share('atk_', 1800),
          share('atk', 2),
          share('hp', 0.1)
        ),
        sum(constant(1), read('hydro_dmg_')),
        crit
      )
    const formulas = optimize(
      [
        sum(
          hit(),
          prod(hit(), sum(constant(1), frac(read('eleMas'), constant(1400)))),
          share('eleMas', 3)
        ),
        sum(constant(1), read('enerRech_')),
      ],
      {},
      () => false
    )
    const scales = new Set<string>()
    const source = precomputeSource(
      formulas,
      {},
      (n) => {
        scales.add(n.path[1])
        return n.path[1]
      },
      1
    )
    return kqmProblem({
      source,
      nTerms: 1,
      mins: [1 + Math.floor(random() * 5) * 0.2],
      scales: [...scales],
      standard,
    })
  }
  const values: KqmMainValues = {
    atk_: 0.466,
    critRate_: 0.311,
    critDMG_: 0.622,
    eleMas: 186.5,
    enerRech_: 0.518,
    hp: 4780,
    hp_: 0.466,
    atk: 311,
    hydro_dmg_: 0.466,
  }
  const mains = (['atk_', 'hp_', 'eleMas', 'enerRech_'] as const).flatMap(
    (sands) =>
      (['atk_', 'hydro_dmg_', 'eleMas'] as const).flatMap((goblet) =>
        (['critRate_', 'critDMG_', 'atk_', 'eleMas'] as const).map(
          (circlet): KqmMains => ({ sands, goblet, circlet })
        )
      )
  )
  it.each(
    Array.from({ length: 12 }, (_, i) => i + 1)
  )('a set’s main stats searched together: finds what each by itself does (%i)', (seed) => {
    const problem = memberProblem(seed)
    const together = searchSet(problem, {}, mains, values)!
    const each = mains.map((m) => searchSet(problem, {}, [m], values)!)
    const best = each.reduce((a, b) => (betterScore(b.score, a.score) ? b : a))
    expect(together.score.deficit).toBeCloseTo(best.score.deficit, 9)
    expect(together.score.total / best.score.total).toBeGreaterThan(0.9999)
    expect(together.tried).toBeLessThan(
      each.reduce((all, { tried }) => all + tried, 0)
    )
  })
  it.each(
    (
      ['casual', 'kqms', 'good', 'great', 'top', 'perfect', 23] as const
    ).flatMap((standard, i) =>
      ([{}, { Instructor: 4 }] as KqmSets[]).map((sets) => ({
        standard,
        sets,
        seed: i + 1,
      }))
    )
  )('…with $standard artifacts and $sets', ({ standard, sets, seed }) => {
    const small = { ...values, fourStarSets: ['Instructor'] }
    const problem = memberProblem(seed, false, standard)
    const some = mains.filter((_, i) => i % 5 === seed % 5)
    const together = searchSet(problem, sets, some, small)!
    const each = some.map((m) => placeRolls(problem, sets, m, small))
    const best = each.reduce((a, b) => (betterScore(b.score, a.score) ? b : a))
    expect(together.score.deficit).toBeCloseTo(best.score.deficit, 9)
    expect(together.score.total / best.score.total).toBeGreaterThan(0.9999)
  })
  it.each(
    (['casual', 'kqms', 'good', 'top', 23] as const).flatMap((standard, i) =>
      ([{}, { Instructor: 2 }, { Instructor: 4 }] as KqmSets[])
        // (4★ pieces at Top: seconds each)
        .slice(0, standard === 'top' ? 1 : 3)
        .map((sets, j) => ({ standard, sets, seed: 3 * i + j + 1 }))
    )
  )('…exactly, with $standard artifacts and $sets: as each main stat choice solved by itself', ({
    standard,
    sets,
    seed,
  }) => {
    const small = { ...values, fourStarSets: ['Instructor'] }
    const problem = memberProblem(seed, false, standard)
    const some = mains.filter((_, i) => i % 5 === seed % 5)
    const full = searchSet(problem, sets, some, small, undefined, true)!
    const each = some.map((m) =>
      placeRolls(problem, sets, m, small, true, true)
    )
    const best = each.reduce((a, b) => (betterScore(b.score, a.score) ? b : a))
    expect(full.inexact).toBeUndefined()
    expect(full.score.deficit).toBeCloseTo(best.score.deficit, 9)
    expect(full.score.total / best.score.total).toBeCloseTo(1, 9)
  })
  it.each(
    Array.from({ length: 40 }, (_, i) => i + 1)
  )('…within Custom’s limits on some stats (%i)', (seed) => {
    const r = rng(500 + seed)
    const small = { ...values, fourStarSets: ['Instructor'] }
    const sets: KqmSets = pick(r, [
      {},
      {},
      { Instructor: 2 },
      { Instructor: 4 },
    ])
    const standard = customOf(r)
    const problem = memberProblem(seed, false, standard)
    const some = mains.filter((_, i) => i % 5 === seed % 5)
    const together = searchSet(problem, sets, some, small)
    const best = some
      .map((m) => placeRolls(problem, sets, m, small))
      .reduce((a, b) => (betterScore(b.score, a.score) ? b : a))
    const label = JSON.stringify({ sets, standard })
    if (best.score === UNMADE) return expect(together, label).toBeUndefined()
    expect(holds(placedOf(together!.layout!), standard), label).toBe(true)
    expect(together!.score.deficit, label).toBeCloseTo(best.score.deficit, 9)
    expect(together!.score.total / best.score.total, label).toBeGreaterThan(
      0.999
    )
  })

  it.each(
    (['casual', 'good', 'top', 15] as const).flatMap((standard) =>
      ([2, 4] as const).map((pieces) => ({ standard, pieces }))
    )
  )('finds the best build with $pieces 4★ pieces and $standard artifacts', ({
    standard,
    pieces,
  }) => {
    const small = { ...values, fourStarSets: ['Instructor'] }
    const sets: KqmSets = { Instructor: pieces }
    const ratios = [1, 2, 3, 4, 5, 6].map((seed) => {
      const problem = memberProblem(seed, false, standard)
      const some = mains.filter((_, i) => i % 5 === seed % 5)
      const quick = searchSet(problem, sets, some, small)!
      const exact = searchSet(problem, sets, some, small, undefined, true)!
      expect(quick.score.deficit).toBeCloseTo(exact.score.deficit, 9)
      return quick.score.total / exact.score.total
    })
    expect(Math.min(...ratios)).toBeGreaterThan(0.99)
    expect(ratios.filter((ratio) => ratio > 0.99999).length).toBeGreaterThan(4)
  })

  it('with no main stat to choose from finds nothing', () => {
    expect(searchSet(memberProblem(1), {}, [], values)).toBeUndefined()
  })
  it.each(
    Array.from({ length: 12 }, (_, i) => i + 1)
  )('the best set first, whatever the build it starts from wears (%i)', (seed) => {
    const problem = memberProblem(seed, true)
    const combos = setsOf.map(([set]): KqmSets => ({ [set]: 4 }))
    const builds = combos.map(
      (sets) => searchSet(problem, sets, mains, values)!
    )
    const best = builds.reduce((a, b) =>
      betterScore(b.score, a.score) ? b : a
    )
    for (const from of builds) {
      const scores = screenSets(problem, combos, mains, from, values)
      const first = scores.reduce(
        (top, score, i) => (betterScore(score, scores[top]) ? i : top),
        0
      )
      expect(builds[first].score.total / best.score.total).toBeGreaterThan(
        0.995
      )
      for (const [i, { total, deficit }] of scores.entries()) {
        if (deficit > 1e-6) continue
        expect(total / builds[i].score.total).toBeLessThan(1.0005)
      }
    }
  })
})

describe('main stats that count once', () => {
  const problem = (standard: KqmProblem['standard']) =>
    ({
      scales: new Set(['atk_', 'eleMas', 'critRate_']),
      standard,
    }) as KqmProblem
  const swapped: KqmMains[] = [
    { sands: 'atk_', goblet: 'eleMas', circlet: 'critRate_' },
    { sands: 'eleMas', goblet: 'atk_', circlet: 'critRate_' },
  ]
  it('in another order over the slots, the same build when the slots roll alike', () => {
    expect(distinctMains(problem('kqms'), swapped)).toEqual([swapped[0]])
    expect(distinctMains(problem('great'), swapped)).toEqual([swapped[0]])
  })
  it('each its own when a Custom tier gives the slots different rolls (23: the sands one more)', () => {
    expect(distinctMains(problem(23), swapped)).toEqual(swapped)
    // (20: four a piece, alike again)
    expect(distinctMains(problem(20), swapped)).toEqual([swapped[0]])
  })
})

describe('a stat that only one set reads', () => {
  const crit = min(1, sum(0.05, read('critRate_')))
  const hit = prod(
    sum(1, read('atk_')),
    sum(1, prod(crit, sum(0.5, read('critDMG_')))),
    sum(1, frac(read('eleMas'), constant(1400)))
  )
  const bubbles = threshold(
    read('OceanHuedClam'),
    4,
    prod(2e-4, sum(prod(10000, read('hp_')), read('hp'))),
    0
  )
  const problemOf = (terms: OptNode[], standard: KqmStandard) => {
    const graph = kqmFormulaIR(optimize(terms, {}, () => false))
    const nTerms = terms.length
    return kqmProblem({
      graph,
      nTerms,
      mins: [],
      scales: graph.columns,
      standard,
    })
  }
  const mainValues = {
    ...{ atk_: 0.466, hp_: 0.466, def_: 0.583, eleMas: 186.5, hp: 4780 },
    ...{ critRate_: 0.311, critDMG_: 0.622, pyro_dmg_: 0.466 },
  }
  const mains = (['atk_', 'hp_', 'def_', 'eleMas'] as const).flatMap((sands) =>
    (['critRate_', 'critDMG_', 'hp_'] as const).map((circlet) => ({
      ...{ sands, circlet, goblet: 'pyro_dmg_' as const },
    }))
  )
  const standards: KqmStandard[] = ['kqms', 'casual', 'good', 'top', 20]
  it.each(
    standards.flatMap((s) => [false, true].map((exact) => [s, exact] as const))
  )('takes no rolls with the others (%s, exact %s)', (standard, exact) => {
    const both = problemOf([hit, bubbles], standard)
    const alone = problemOf([hit], standard)
    const search = (problem: KqmProblem, sets: KqmSets) =>
      searchSet(problem, sets, mains, mainValues, undefined, exact)!
    const { rolls, score, mains: chosen } = search(both, {})
    expect({ rolls, score, mains: chosen }).toEqual({
      rolls: search(alone, {}).rolls,
      score: search(alone, {}).score,
      mains: search(alone, {}).mains,
    })
    const clam = search(both, { OceanHuedClam: 4 })
    expect(clam.score.total).toBeGreaterThan(score.total)
    expect([clam.mains.sands, clam.mains.circlet]).toContain('hp_')
  })
})

describe('Custom: each substat’s rolls as set', () => {
  const { source, scales } = compiled()
  // (25 CRIT Rate takes 20 of the set's 25 upgrades: CRIT DMG 10 would not fit)
  const subs = { critRate_: 25, critDMG_: 5, atk_: 4 }
  const problem = kqmProblem({
    source,
    nTerms: 2,
    mins: [1.2],
    scales,
    standard: { subs },
  })
  const mainValues: KqmMainValues = {
    atk_: 0.466,
    critRate_: 0.311,
    critDMG_: 0.622,
    eleMas: 186.5,
    enerRech_: 0.518,
    hp: 4780,
    atk: 311,
    fourStarSets: ['Instructor'],
    fourStarMains: { hp: 3571, atk: 232, atk_: 0.348, critDMG_: 0.464 },
  }
  const crDmg: KqmMains = { sands: 'atk_', goblet: 'atk_', circlet: 'critDMG_' }
  const crRate: KqmMains = { ...crDmg, circlet: 'critRate_' }

  it('places none: the rolls as set, on five pieces that hold them', () => {
    const placed = placeRolls(problem, {}, crDmg, mainValues)
    expect(placed.rolls).toEqual(subs)
    const sums: Record<string, number> = {}
    for (const piece of placed.layout!) {
      expect(piece.lines.length).toBeLessThanOrEqual(4)
      const ups = Object.values(piece.ups).reduce((a, b) => a + b!, 0)
      expect(ups).toBeLessThanOrEqual(5)
      for (const k of piece.lines)
        sums[k] = (sums[k] ?? 0) + 1 + (piece.ups[k] ?? 0)
    }
    expect(sums).toEqual(subs)
  })

  it('skips main stats that leave no room (25 CRIT Rate fits on 4 pieces at most 24)', () => {
    expect(placeRolls(problem, {}, crRate, mainValues).score).toEqual(UNMADE)
    expect(searchSet(problem, {}, [crRate, crDmg], mainValues)?.mains).toEqual(
      crDmg
    )
    expect(searchSet(problem, {}, [crRate], mainValues)).toBeUndefined()
  })

  it('counts a 4★ set’s rolls at its average rarity, as KQMS does', () => {
    const small = kqmProblem({
      source,
      nTerms: 2,
      mins: [1.2],
      scales,
      standard: { subs: { critRate_: 10, critDMG_: 10 } },
    })
    const placed = placeRolls(small, { Instructor: 4 }, crDmg, mainValues)
    // (four 4★ pieces at 0.8 and one 5★: 0.84 a roll)
    expect(placed.rolls.critRate_).toBeCloseTo(8.4, 9)
    expect(placed.rolls.critDMG_).toBeCloseTo(8.4, 9)
  })

  it('keeps apart main stats that differ only on a stat with rolls set', () => {
    const own = {
      scales: new Set(['atk_', 'critRate_']),
      standard: { subs: { hp_: 6 } },
    } as unknown as KqmProblem
    const sands: KqmMains[] = [
      { sands: 'hp_', goblet: 'atk_', circlet: 'critRate_' },
      { sands: 'def_', goblet: 'atk_', circlet: 'critRate_' },
    ]
    expect(distinctMains(own, sands)).toEqual(sands)
    expect(distinctMains({ ...own, standard: 'top' }, sands)).toEqual([
      sands[0],
    ])
  })
})

describe('main stat eligibility in both searches', () => {
  const base: KqmMains = {
    sands: 'hp_',
    goblet: 'pyro_dmg_',
    circlet: 'critRate_',
  }
  it.each([
    false,
    true,
  ])('retains space for required rolls even when damage ignores the stat (exact %s)', (exact) => {
    const problem = kqmProblem({
      source: 'const a=(b[0].values["atk_"] ?? 0);return [a]',
      scales: ['atk_'],
      nTerms: 1,
      mins: [],
      standard: { rolls: 20, limits: { hp_: { min: 17, max: 17 } } },
    })
    const valid = { ...base, sands: 'def_' as const }
    const best = searchSet(problem, {}, [base, valid], {}, undefined, exact)
    expect(best?.mains).toEqual(valid)
    expect(best?.rolls.hp_).toBeCloseTo(17, 8)
  })
  it.each([
    false,
    true,
  ])('keeps the five-star main stat in a fixed off-slot (exact %s)', (exact) => {
    const problem = kqmProblem({
      source: 'const a=(b[0].values["critRate_"] ?? 0);return [a]',
      scales: ['critRate_'],
      nTerms: 1,
      mins: [],
    })
    const values = {
      fourStarSets: ['Instructor'],
      critRate_: 0.311,
      fourStarMains: { critRate_: 0.232 },
    }
    const best = searchSet(
      problem,
      { Instructor: 4 },
      [
        { ...base, off: 'sands' },
        { ...base, off: 'circlet' },
      ],
      values,
      undefined,
      exact
    )
    expect(best?.mains.off).toBe('circlet')
    expect(best?.score.total).toBeCloseTo(0.311 + 10 * 0.0331 * 0.84, 9)
  })
})
