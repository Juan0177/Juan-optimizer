import type {
  KqmCustomStandard,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import {
  constant,
  customRead,
  frac,
  min,
  optimize,
  precomputeSource,
  prod,
  sum,
} from '@genshin-optimizer/gi/wr'
import { expect } from 'vitest'
import { analyzeKqmFormula } from '../kqm/analyze.js'
import type { KqmMains, KqmSets } from '../kqm/pieces.js'
import { kqmStatValues } from '../kqm/pieces.js'
import type { KqmProblem, KqmScore } from '../kqm/problem.js'
import { kqmProblem } from '../kqm/problem.js'
import { placeRollsWithCutoff } from '../kqm/rolls.js'
import { kqmRollValue, kqmTier } from '../kqm/standards.js'
import {
  isUniformPieces,
  pieceSpecs,
  SUBSTAT_INDEX,
} from '../kqm/tierPacking.js'
import { MAIN_VALUES, pick, rng } from './customRollsOracle.js'

type Standard = KqmCustomStandard | 'casual'
const NOT_PLACED: KqmScore = { total: 0, deficit: 0 }

/** One or two stats held to some wanted rolls: exactly so many, at most so many, or none */
export function limitsOf(r: () => number) {
  const limits: NonNullable<KqmCustomStandard['limits']> = {}
  for (let i = 0; i < 1 + r(); i++) {
    const kind = r()
    const n = 1 + Math.floor(r() * 5)
    limits[pick(r, HELD)] =
      kind < 0.3 ? { max: 0 } : kind < 0.6 ? { min: n, max: n } : { max: n }
  }
  return limits
}
const HELD = ['enerRech_', 'eleMas', 'atk', 'hp_', 'critRate_'] as const

/** Damage from every substat but DEF: a piece keeps one or two lines the build does not read */
function manyStats(r: () => number, standard: Standard) {
  const read = (key: SubstatKey) => customRead(['dyn', key])
  const scaling = (base: number, pct: SubstatKey, flat: SubstatKey) =>
    sum(prod(base, sum(1, read(pct))), read(flat))
  const base = sum(
    scaling(800, 'atk_', 'atk'),
    prod(0.06 * r(), scaling(14_000, 'hp_', 'hp')),
    prod(r(), 700, sum(1, read('def_'))),
    prod(1.5 * r(), read('eleMas'))
  )
  const crit = sum(
    1,
    prod(
      min(1, sum(0.05 + 0.4 * r(), read('critRate_'))),
      sum(0.5, read('critDMG_'))
    )
  )
  const er = sum(1, read('enerRech_'))
  const damage = prod(
    base,
    crit,
    sum(1, min(0.3, prod(r(), read('enerRech_')))),
    sum(1, prod(2 * r(), frac(sum(20, read('eleMas')), constant(1400))))
  )
  const withEr = r() < 0.4
  const scales = new Set<string>()
  const source = precomputeSource(
    optimize(withEr ? [damage, er] : [damage], {}, () => false),
    {},
    (n) => {
      scales.add(n.path[1] as string)
      return n.path[1] as string
    },
    1
  )
  return kqmProblem({
    source,
    nTerms: 1,
    mins: withEr ? [1.05 + 0.25 * r()] : [],
    scales: [...scales],
    standard,
  })
}

/** Whether the ceiling is asked: a formula proven to rise with every stat, random rolls on some */
function expectCeiling(
  problem: KqmProblem,
  sets: KqmSets,
  mains: KqmMains,
  standard: Standard,
  label: string
) {
  const read = new Set(allSubstatKeys.filter((k) => problem.scales.has(k)))
  const specs = pieceSpecs(sets, mains, MAIN_VALUES, kqmTier(standard)!, read)
  const mask = [...read].reduce((m, k) => m | (1 << SUBSTAT_INDEX[k]), 0)
  expect(isUniformPieces(specs, mask), label).toBe(false)
  const { monotone } = analyzeKqmFormula(
    problem.dag!()!,
    problem.statsOf(
      kqmStatValues({ sets, mains, rolls: {}, standard }, MAIN_VALUES)
    ),
    allSubstatKeys.map((k) => kqmRollValue(k, standard))
  )
  expect(monotone, label).toBe(true)
}

/** A build that reads so many substats that random rolls land on some, with random main stats */
export function spillCase<T extends Standard>(
  seed: number,
  standardOf: (r: () => number) => T
) {
  const r = rng(9000 + seed)
  const standard = standardOf(r)
  const problem = manyStats(r, standard)
  const mains: KqmMains = {
    sands: pick(r, ['atk_', 'enerRech_', 'hp_'] as const),
    goblet: pick(r, ['pyro_dmg_', 'eleMas'] as const),
    circlet: pick(r, ['critRate_', 'critDMG_'] as const),
  }
  const sets: KqmSets = pick(r, [{}, {}, { Instructor: 2 }])
  const label = JSON.stringify({ seed, standard, mains, sets })
  expectCeiling(problem, sets, mains, standard, label)
  /** The exact search for what beats a build of this score (none: the ceiling rules it out) */
  const against = (score: KqmScore) =>
    placeRollsWithCutoff(
      problem,
      sets,
      mains,
      MAIN_VALUES,
      true,
      true,
      score,
      NOT_PLACED
    )
  return { against, label, mains, problem, sets, standard }
}
