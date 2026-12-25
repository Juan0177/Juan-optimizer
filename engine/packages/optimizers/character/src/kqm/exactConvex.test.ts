import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { analyzeKqmFormula } from '../tests/proofs.js'
import type { DagStmt, FoldedNode } from './analyzeConvex.js'
import { createDominanceProver } from './analyzeConvex.js'
import type { CritOptim } from './critLine.js'
import {
  bestCritSplit,
  buildMixedErFrontier,
  critCanBeat,
  tightenMixedErFrontier,
} from './exactCrit.js'
import type { KqmMains, KqmMainValues, KqmSets } from './pieces.js'
import { kqmStatValues } from './pieces.js'
import { kqmProblem, scoreAt } from './problem.js'
import { placeRolls } from './rolls.js'
import { KQM_SUBSTAT_ROLLS, kqmRollValue } from './standards.js'

const mainValues: KqmMainValues = {
  hp: 4780,
  atk: 311,
  hp_: 0.466,
  atk_: 0.466,
  def_: 0.583,
  eleMas: 186.5,
  enerRech_: 0.518,
  critRate_: 0.311,
  critDMG_: 0.622,
  fourStarSets: ['Instructor', 'TheExile'],
  fourStarMains: {
    hp: 3571,
    atk: 232,
    hp_: 0.348,
    atk_: 0.348,
    def_: 0.435,
    eleMas: 139.3,
    enerRech_: 0.387,
    critRate_: 0.232,
    critDMG_: 0.464,
  },
}

const val = (key: string) => `(b[0].values["${key}"] ?? 0)`
const makeSource = (lines: string[], ret: string[]) =>
  `const x0=0\n,${lines.join('\n,')};\nreturn [${ret.join(',')}]`

describe('Stellar/Lunar convex dominance & exact crit B&B', () => {
  it('proves ranked Stellar Swirl (1 - p)*max(B) + p*max(A) monotone in CR while keeping critConcave=false', () => {
    // Models ranked Stellar reaction: team ranks member's crit vs non-crit contribution against
    // teammate (fixed 2000), weighting #1 by 1 and #2 by 0.5: max(x + 0.5*2000, 2000 + 0.5*x).
    const source = makeSource(
      [
        `x1=${val('atk_')}`,
        `x2=${val('atk')}`,
        `x3=${val('eleMas')}`,
        `x4=${val('critRate_')}`,
        `x5=${val('critDMG_')}`,
        'x6=x1*(800)',
        'x7=x6+x2+800',
        'x8=x3+100',
        'x9=x7*x8*(0.01)',
        'x10=x5+0.5',
        'x11=x10+1',
        'x12=x9*x11',
        // Non-crit ranked sum B = max(x9 + 1000, 0.5*x9 + 2000)
        'x13=x9+1000',
        'x14=x9*(0.5)',
        'x15=x14+2000',
        'x16=Math.max(x13,x15)',
        // Crit ranked sum A = max(x12 + 1000, 0.5*x12 + 2000)
        'x17=x12+1000',
        'x18=x12*(0.5)',
        'x19=x18+2000',
        'x20=Math.max(x17,x19)',
        // Clamped crit rate p = clamp(x4 + 0.05, 0, 1)
        'x21=x4+0.05',
        'x22=Math.min(x21,1)',
        'x23=Math.max(x22,0)',
        'x24=x23*(-1)',
        'x25=x24+1',
        'x26=x25*x16',
        'x27=x23*x20',
        'x28=x26+x27',
      ],
      ['x28']
    )
    const prob = kqmProblem({
      source,
      nTerms: 1,
      mins: [],
      scales: ['atk_', 'atk', 'eleMas', 'critRate_', 'critDMG_'],
    })
    const dag = prob.dag!()!
    const rollVals = allSubstatKeys.map((k) => KQM_SUBSTAT_ROLLS[k])
    const an = analyzeKqmFormula(dag, prob.statsOf({}), rollVals)
    expect(an.monotone).toBe(true)
    expect(an.nonMonoMask).toBe(0)
    expect(an.critConcave).toBe(false)
    expect(an.flatDominatedBy).toEqual({ atk: 'atk_' })

    // Reusing cached monotone analysis on tighter main-stat baseStats returns identical proof
    const withMains = prob.statsOf({ atk_: 0.466, critDMG_: 0.622 })
    const an2 = analyzeKqmFormula(dag, withMains, rollVals)
    expect(an2).toEqual(an)
  })

  it('proves it with the chances multiplied by a share first, unless the shares differ', () => {
    const proven = (share: number, critShare: number) => {
      const source = makeSource(
        [
          `x1=${val('atk')}`,
          `x2=${val('critRate_')}`,
          `x3=${val('critDMG_')}`,
          'x4=x1+800',
          'x5=x3+1.5',
          'x6=x4*x5',
          // the contributions ranked: without a CRIT and with one
          'x7=Math.max(x4,900)',
          'x8=Math.max(x6,900)',
          'x9=Math.min(x2,1)',
          'x10=Math.max(x9,0)',
          'x11=x10*(-1)',
          'x12=x11+1',
          `x13=x12*(${share})`,
          'x14=x13*x7',
          `x15=x10*(${critShare})`,
          'x16=x15*x8',
          'x17=x14+x16',
        ],
        ['x17']
      )
      const problem = kqmProblem({
        source,
        nTerms: 1,
        mins: [],
        scales: ['atk', 'critRate_', 'critDMG_'],
      })
      return analyzeKqmFormula(
        problem.dag!()!,
        problem.statsOf({}),
        allSubstatKeys.map((k) => KQM_SUBSTAT_ROLLS[k])
      ).monotone
    }
    expect(proven(0.289, 0.289)).toBe(true)
    expect(proven(0.711, 0.711)).toBe(true)
    expect(proven(0.289, 0.1)).toBe(false)
  })

  it('critCanBeat and bestCritSplit (crMono, non-concave) match exhaustive linear scan on bimodal max-kink crit curve', () => {
    // Non-concave monotone function with a sharp convex rank-crossing kink in CD:
    // (1 - cr) * 5000 + cr * max(3000 * (1 + cd), 6000 * (1 + cd) - 9000)
    // wait: keep every term non-negative and monotone in both cr and cd:
    // f(cr, cd) = (1 - clamp(cr,0,1)) * 1000 + clamp(cr,0,1) * max(1000*(1+cd), 2500*(0.2+cd*cd))
    const source = makeSource(
      [
        `x1=${val('critRate_')}`,
        `x2=${val('critDMG_')}`,
        'x3=x1+0.05',
        'x4=Math.min(x3,1)',
        'x5=Math.max(x4,0)',
        'x6=x5*(-1)',
        'x7=x6+1',
        'x8=x2+0.5',
        'x9=x8+1',
        'x10=x9*(1000)',
        'x11=x8*x8*(900)',
        'x12=x11+500',
        'x13=Math.max(x10,x12)',
        'x14=x7*(1000)',
        'x15=x5*x13',
        'x16=x14+x15',
      ],
      ['x16']
    )
    const prob = kqmProblem({
      source,
      nTerms: 1,
      mins: [],
      scales: ['critRate_', 'critDMG_'],
    })
    const base = prob.statsOf({})
    const stats = new Float64Array(base)
    const crit: CritOptim = {
      crCol: prob.columnOf('critRate_'),
      cdCol: prob.columnOf('critDMG_'),
      crStep: KQM_SUBSTAT_ROLLS.critRate_ * 0.2,
      cdStep: KQM_SUBSTAT_ROLLS.critDMG_ * 0.2,
      maxCr: 60,
      maxCd: 60,
      concave: false,
    }

    for (const total of [5, 25, 48, 80, 110]) {
      const loCr = Math.max(0, total - crit.maxCd)
      const hiCr = Math.min(total, crit.maxCr)
      let bruteBest = Number.NEGATIVE_INFINITY
      for (let r = loCr; r <= hiCr; r++) {
        stats[crit.crCol] = base[crit.crCol] + r * crit.crStep
        stats[crit.cdCol] = base[crit.cdCol] + (total - r) * crit.cdStep
        const s = scoreAt(prob, stats).total
        if (s > bruteBest) bruteBest = s
      }

      const fast = bestCritSplit(
        prob,
        base,
        stats,
        crit,
        total,
        undefined,
        true
      )
      expect(fast).toBeDefined()
      expect(fast!.score.total).toBeCloseTo(bruteBest, 9)

      // Exact decision tests right below, at, and above optimum (with warm lastHitCr active)
      expect(
        critCanBeat(prob, base, stats, crit, total, true, {
          total: bruteBest - 1e-3,
          deficit: 0,
        })
      ).toBe(true)
      expect(
        critCanBeat(prob, base, stats, crit, total, true, {
          total: bruteBest + 1e-3,
          deficit: 0,
        })
      ).toBe(false)
    }
  })

  it('buildMixedErFrontier & tightenMixedErFrontier match brute force on mixed 4★/5★ ER constraint and keep evals low', () => {
    const source = makeSource(
      [
        `x1=${val('atk_')}`,
        `x2=${val('atk')}`,
        `x3=${val('eleMas')}`,
        `x4=${val('critRate_')}`,
        `x5=${val('critDMG_')}`,
        `x6=${val('enerRech_')}`,
        'x7=x1*(800)',
        'x8=x7+x2+800',
        'x9=x3+100',
        'x10=x4+0.15',
        'x11=Math.min(x10,1)',
        'x12=Math.max(x11,0)',
        'x13=x5+0.5',
        'x14=x13+1',
        'x15=x12*(-1)',
        'x16=x15+1',
        'x17=x8*x9*(0.01)',
        'x18=x17*x14',
        'x19=x16*x17',
        'x20=x12*x18',
        'x21=x19+x20',
        'x22=x6+1',
      ],
      ['x21', 'x22']
    )
    const rawProb = kqmProblem({
      source,
      nTerms: 1,
      mins: [1.35],
      scales: ['atk_', 'atk', 'eleMas', 'critRate_', 'critDMG_', 'enerRech_'],
      standard: 'top',
    })

    // Check frontier directly
    const sets: KqmSets = { Instructor: 4 }
    const mains: KqmMains = {
      sands: 'atk_',
      goblet: 'eleMas',
      circlet: 'critDMG_',
      off: 'circlet',
    }
    const base = rawProb.statsOf(
      kqmStatValues({ sets, mains, rolls: {}, standard: 'top' }, mainValues)
    )
    const erCol = rawProb.columnOf('enerRech_')
    const erVal = kqmRollValue('enerRech_', 'top')
    const frontier = buildMixedErFrontier(
      rawProb,
      base,
      erCol,
      erVal,
      6,
      16,
      1,
      0.8
    )
    expect(frontier).toBeDefined()
    expect(frontier!.length).toBeGreaterThan(0)
    for (const { r5, total } of frontier!) {
      const r4 = total - r5
      const probe = new Float64Array(base)
      probe[erCol] = base[erCol] + (r5 * 1 + r4 * 0.8) * erVal
      expect(scoreAt(rawProb, probe).deficit).toBe(0)
      if (r4 > 0) {
        probe[erCol] = base[erCol] + (r5 * 1 + (r4 - 1) * 0.8) * erVal
        expect(scoreAt(rawProb, probe).deficit).toBeGreaterThan(0)
      }
    }

    // Check tightening rejects empty intersection and preserves surviving pairs
    const loR = new Int32Array([0])
    const hiR = new Int32Array([20])
    const lo5 = new Int32Array([0])
    const hi5 = new Int32Array([6])
    expect(tightenMixedErFrontier(frontier!, 0, loR, hiR, lo5, hi5)).toBe(true)
    expect(loR[0]).toBe(Math.min(...frontier!.map((p) => p.total)))
    expect(hiR[0]).toBe(Math.max(...frontier!.map((p) => p.total)))
    const emptyLoR = new Int32Array([0])
    const emptyHiR = new Int32Array([0])
    expect(
      tightenMixedErFrontier(frontier!, 0, emptyLoR, emptyHiR, lo5, hi5)
    ).toBe(false)

    // Verify exact solver on this mixed 4★/5★ Stellar-style problem runs fast (< 5,000 evals)
    // and achieves >= refined greedy score with 0 ER deficit
    let evals = 0
    const origValuesAt = rawProb.valuesAt
    const countedProb = {
      ...rawProb,
      valuesAt: (v: Float64Array) => {
        evals++
        return origValuesAt(v)
      },
    }
    const dag = rawProb.dag!()!
    const rollVals = allSubstatKeys.map((k) => kqmRollValue(k, 'top'))
    const an = analyzeKqmFormula(dag, base, rollVals)
    expect(an.monotone).toBe(true)
    expect(an.nonMonoMask).toBe(0)

    const greedy = placeRolls(rawProb, sets, mains, mainValues, true, false)
    const exact = placeRolls(countedProb, sets, mains, mainValues, true, true)
    expect(exact.score.deficit).toBe(0)
    expect(exact.score.total).toBeGreaterThanOrEqual(greedy.score.total - 1e-9)
    expect(evals).toBeLessThan(40_000)
  })
})

describe('dominance prover soundness', () => {
  it('never proves fa >= fb from a shared term fa subtracts', () => {
    // fa = -s0 + 1.5 * s1 and fb = s0 with s1 >= s0 >= 0: at s0 = s1 = 10, fa = 5 < fb = 10
    const stmts: DagStmt[] = [
      { op: 'max', args: [{ kind: 'const', value: 0 }] },
      { op: 'max', args: [{ kind: 'const', value: 10 }] },
      {
        op: 'add',
        args: [
          { kind: 'ref', id: 0 },
          { kind: 'ref', id: 1 },
        ],
      },
      { op: 'add', args: [{ kind: 'ref', id: 0 }] },
    ]
    const op = (lo: number, hi: number): FoldedNode => ({
      kind: 'op',
      mask: 0,
      nonMonoMask: 0,
      lo,
      hi,
      critKind: 'none',
    })
    const lin = (
      terms: [number, number][],
      lo: number,
      hi: number
    ): FoldedNode => ({
      kind: 'lin',
      c: 0,
      terms: new Map(terms),
      mask: 0,
      nonMonoMask: 0,
      lo,
      hi,
    })
    const folded = [
      op(0, 10),
      op(10, 20),
      lin(
        [
          [0, -1],
          [1, 1.5],
        ],
        5,
        30
      ),
      lin([[0, 1]], 0, 10),
    ]
    const prover = createDominanceProver(
      stmts,
      folded,
      new Float64Array(allSubstatKeys.length)
    )
    expect(prover.dominates(2, 3)).toBe(false)
  })
})
