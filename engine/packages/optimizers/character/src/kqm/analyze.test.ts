/** What a member's formula is proven to do, once for every main stat choice (`analyzeKqmFormula`) */
import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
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
import { MAIN_VALUES, pick, rng } from '../tests/customRollsOracle.js'
import { analyzeKqmFormula } from '../tests/proofs.js'
import type { KqmMains, KqmSets } from './pieces.js'
import { kqmStatValues } from './pieces.js'
import { kqmProblem, scoreAt } from './problem.js'
import { KQM_SUBSTAT_ROLLS } from './standards.js'
import { SUBSTAT_INDEX } from './tierPacking.js'

type Formula = OptNode
const ROLL_VALUES = allSubstatKeys.map((k) => KQM_SUBSTAT_ROLLS[k])
const MAINS: KqmMains[] = [
  { sands: 'atk_', goblet: 'pyro_dmg_', circlet: 'critRate_' },
  { sands: 'hp_', goblet: 'atk_', circlet: 'critDMG_' },
  { sands: 'enerRech_', goblet: 'eleMas', circlet: 'critRate_' },
]
const read = (key: string) => customRead(['dyn', key])
const less = (formula: Formula) => prod(-1, formula)

function problemOf(formula: Formula) {
  const scales = new Set<string>()
  const source = precomputeSource(
    optimize([formula], {}, () => false),
    {},
    (n) => {
      scales.add(n.path[1] as string)
      return n.path[1] as string
    },
    1
  )
  const problem = kqmProblem({
    source,
    nTerms: 1,
    mins: [],
    scales: [...scales],
  })
  const dag = problem.dag!()!
  const statsWith = (mains: KqmMains, sets: KqmSets = {}) =>
    problem.statsOf(kqmStatValues({ sets, mains, rolls: {} }, MAIN_VALUES))
  return {
    problem,
    statsWith,
    proven: (stats = statsWith(MAINS[0])) =>
      analyzeKqmFormula(dag, stats, ROLL_VALUES),
  }
}
const mayFallWith = (formula: Formula) => {
  const { nonMonoMask } = problemOf(formula).proven()
  return allSubstatKeys.filter((k) => (nonMonoMask >> SUBSTAT_INDEX[k]) & 1)
}

describe('damage through enemy RES', () => {
  const atk = sum(900, prod(900, read('atk_')))
  const lowered = min(0.4, prod(1e-5, read('hp')))
  it('only rises with a stat that lowers it', () => {
    const through = res(sum(0.1, less(lowered)))
    expect(mayFallWith(prod(atk, through))).toEqual([])
    expect(problemOf(prod(atk, through)).proven().monotone).toBe(true)
  })
  it('may fall with one that raises it, and with that one alone', () => {
    expect(mayFallWith(prod(atk, res(sum(0.1, lowered))))).toEqual(['hp'])
    const both = sum(prod(1e-5, read('hp')), less(prod(1e-3, read('eleMas'))))
    expect(mayFallWith(prod(atk, res(both)))).toEqual(['hp'])
    // (what takes away from what lowers it raises it)
    const taken = sum(lowered, less(prod(1e-3, read('eleMas'))))
    expect(mayFallWith(prod(atk, res(less(taken))))).toEqual(['eleMas'])
  })
})

describe('a capped buff less itself with less of its stat', () => {
  const atk = sum(850, prod(850, read('atk_')), read('atk'))
  const buff = (stat: Formula) => min(700, prod(0.2, stat))
  const more = sum(buff(sum(atk, 500)), less(buff(atk)))
  const eleMas = (cap: number) => min(cap, prod(0.1, sum(2000, more)))
  it('is more than nothing: a cap it is always past does not fall with the stat', () => {
    expect(mayFallWith(prod(atk, eleMas(200)))).toEqual([])
    expect(mayFallWith(prod(atk, eleMas(190)))).toEqual([])
  })
  it('falls with the stat below that cap', () => {
    expect(mayFallWith(prod(atk, eleMas(201)))).toEqual(['atk', 'atk_'])
  })
  it('does not count where it never gets past a floor', () => {
    const floored = (floor: number) => max(floor, prod(0.1, sum(2000, more)))
    expect(mayFallWith(prod(atk, floored(210)))).toEqual([])
    expect(mayFallWith(prod(atk, floored(209)))).toEqual(['atk', 'atk_'])
  })
})

const SETS: KqmSets[] = [
  {},
  { EmblemOfSeveredFate: 4 },
  { EmblemOfSeveredFate: 2, GladiatorsFinale: 2 },
]

/** A capped stat less itself with more or less added, capped again near what that comes to */
function randomTaken(r: () => number, stat: Formula): Formula {
  const capped = pick(r, [min, max] as const)
  const cap = r()
  const added = r() - 0.3
  const [from, taken] = [pick(r, [1, 1, 2]), pick(r, [1, 1, 1.5])]
  const apart = sum(
    1,
    prod(from, capped(cap, sum(stat, added))),
    prod(-taken, capped(pick(r, [cap, r()]), stat))
  )
  const near = 1 + pick(r, [0, added, added * from, r()])
  return pick(r, [min, max] as const)(near, apart)
}

/** A formula of sums, differences, products, caps, fractions, set effects and enemy RES */
function randomFormula(r: () => number, depth: number): Formula {
  const stat = () => {
    const key = pick(r, allSubstatKeys)
    return prod((0.2 + r()) / (100 * KQM_SUBSTAT_ROLLS[key]), read(key))
  }
  if (!depth) return r() < 0.8 ? stat() : constant(r())
  const inner = () => randomFormula(r, depth - 1)
  switch (Math.floor(r() * 9)) {
    case 8:
      return randomTaken(r, sum(stat(), stat()))
    case 0:
      return sum(inner(), inner(), r())
    case 1:
      return sum(1, inner(), less(inner()))
    case 2:
      return prod(inner(), inner())
    case 3:
      return min(r() * 0.5, inner())
    case 4:
      return max(r() * 0.2, inner())
    case 5:
      return res(sum(r() * 0.5, less(inner())))
    case 6:
      return threshold(
        read(pick(r, ['EmblemOfSeveredFate', 'GladiatorsFinale'] as const)),
        pick(r, [2, 4]),
        r() < 0.3 ? sum(inner(), inner()) : r() < 0.5 ? less(inner()) : inner(),
        r() < 0.6 ? 0 : inner()
      )
    default:
      return frac(sum(0.1, min(r() * 0.5, stat())), constant(1))
  }
}

describe('what is proven of a formula', () => {
  it('holds with every set, main stat and any rolls', () => {
    let safe = 0
    for (let seed = 0; seed < 450; seed++) {
      const r = rng(4000 + seed)
      const { problem, proven, statsWith } = problemOf(
        prod(sum(1, read('pyro_dmg_')), randomFormula(r, 3))
      )
      for (const sets of SETS) {
        const { nonMonoMask, damageMask } = proven(statsWith(MAINS[0], sets))
        for (const mains of MAINS)
          for (let point = 0; point < 3; point++) {
            const stats = statsWith(mains, sets)
            const add = (k: SubstatKey, rolls: number) => {
              const at = problem.columnOf(k)
              if (at >= 0) stats[at] += rolls * KQM_SUBSTAT_ROLLS[k]
            }
            for (const k of allSubstatKeys)
              if (r() < 0.7) add(k, Math.floor(r() * 12))
            const before = scoreAt(problem, stats).total
            for (const k of allSubstatKeys) {
              if ((nonMonoMask >> SUBSTAT_INDEX[k]) & 1) continue
              if (problem.columnOf(k) < 0) continue
              const what = `seed ${seed}, ${k}, ${JSON.stringify({ mains, sets })}`
              safe++
              add(k, 1)
              const { total } = scoreAt(problem, stats)
              const slack = 1e-9 * Math.abs(before)
              expect(total, what).toBeGreaterThanOrEqual(before - slack)
              if (!((damageMask >> SUBSTAT_INDEX[k]) & 1))
                expect(total, what).toBeLessThanOrEqual(before + slack)
              add(k, -1)
            }
          }
      }
    }
    expect(safe).toBeGreaterThan(5000)
  })

  it('counts only the substats that matter with a set', () => {
    const emblem = read('EmblemOfSeveredFate')
    const { proven, statsWith } = problemOf(
      prod(
        sum(900, prod(900, read('atk_')), read('atk')),
        sum(
          1,
          threshold(emblem, 4, min(0.75, prod(0.25, read('enerRech_'))), 0)
        )
      )
    )
    const readWith = (sets: KqmSets) => {
      const { damageMask } = proven(statsWith(MAINS[0], sets))
      return allSubstatKeys.filter((k) => (damageMask >> SUBSTAT_INDEX[k]) & 1)
    }
    expect(readWith({})).toEqual(['atk', 'atk_'])
    expect(readWith({ EmblemOfSeveredFate: 4 })).toEqual([
      'atk',
      'atk_',
      'enerRech_',
    ])
    for (const sets of SETS)
      expect(proven(statsWith(MAINS[0], sets)).flatDominatedBy).toEqual({
        atk: 'atk_',
      })
  })

  it('is proven once for all of a set’s main stats', () => {
    const { proven, statsWith } = problemOf(
      prod(
        sum(900, prod(900, read('atk_'))),
        sum(1, read('pyro_dmg_')),
        sum(1, prod(0.1, read('EmblemOfSeveredFate')))
      )
    )
    const first = proven(statsWith(MAINS[0]))
    for (const mains of MAINS) expect(proven(statsWith(mains))).toBe(first)
    const emblem: KqmSets = { EmblemOfSeveredFate: 4 }
    const other = proven(statsWith(MAINS[0], emblem))
    expect(other).not.toBe(first)
    expect(proven(statsWith(MAINS[1], emblem))).toBe(other)
    expect(proven(statsWith(MAINS[1]))).toBe(first)
  })
})
