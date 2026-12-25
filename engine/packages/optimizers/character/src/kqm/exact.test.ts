import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { analyzeKqmFormula } from '../tests/proofs.js'
import {
  expectPackerMatchesLayouts,
  MAIN_VALUES,
  PACKER_FAST_CASES,
} from '../tests/tierPackerOracle.js'
import type { KqmMains, KqmMainValues, KqmSets } from './pieces.js'
import { kqmRarity, kqmRollCaps, kqmStatValues, OFF_SLOTS } from './pieces.js'
import type { KqmProblem, KqmScore } from './problem.js'
import { betterScore, kqmProblem, scoreAt, scoreOf } from './problem.js'
import { kqmTierRolls, placeRolls } from './rolls.js'
import { distinctMains, searchSet } from './search.js'
import type { KqmStandard } from './standards.js'
import { KQM_SUBSTAT_ROLLS, kqmRollValue, kqmTier } from './standards.js'
import { createTierPacker, pieceSpecs, SUBSTAT_INDEX } from './tierPacking.js'

const val = (k: string) => `(b[0].values["${k}"] ?? 0)`
const makeSource = (stmts: string[], ret: string[]) =>
  `const x0=0\n${stmts.map((s) => `,${s}`).join('\n')};\nreturn [${ret.join(',')}]`

function bruteForceKqms(
  problem: KqmProblem,
  sets: KqmSets,
  mains: KqmMains,
  mainValues: KqmMainValues,
  activeSubs: readonly SubstatKey[]
): KqmScore {
  const rarity = kqmRarity(sets, mainValues)
  if (rarity.four >= 4 && !mains.off) {
    let best: KqmScore = {
      total: Number.NEGATIVE_INFINITY,
      deficit: Number.POSITIVE_INFINITY,
    }
    for (const off of OFF_SLOTS) {
      const s = bruteForceKqms(
        problem,
        sets,
        { ...mains, off },
        mainValues,
        activeSubs
      )
      if (betterScore(s, best)) best = s
    }
    return best
  }
  const budget = rarity.rolls
  const caps = kqmRollCaps(mains)
  const baseStats = problem.statsOf(
    kqmStatValues({ sets, mains, rolls: {} }, mainValues)
  )
  const stats = new Float64Array(baseStats)
  const cols = activeSubs.map((k) => problem.columnOf(k))
  const steps = activeSubs.map((k) => KQM_SUBSTAT_ROLLS[k] * rarity.subScale)
  const capArr = activeSubs.map((k) => caps[k])
  const m = activeSubs.length
  const sufCap = new Int32Array(m + 1)
  for (let i = m - 1; i >= 0; i--) sufCap[i] = sufCap[i + 1] + capArr[i]

  const target = Math.min(budget, sufCap[0])
  let best: KqmScore = {
    total: Number.NEGATIVE_INFINITY,
    deficit: Number.POSITIVE_INFINITY,
  }
  const dfs = (i: number, rem: number) => {
    if (i === m) {
      const s = scoreAt(problem, stats)
      if (betterScore(s, best)) best = s
      return
    }
    const lo = Math.max(0, rem - sufCap[i + 1])
    const hi = Math.min(rem, capArr[i])
    const c = cols[i]
    for (let v = lo; v <= hi; v++) {
      if (c >= 0) stats[c] = baseStats[c] + v * steps[i]
      dfs(i + 1, rem - v)
    }
  }
  dfs(0, target)
  return best
}

function bruteForceNonSpillTier(
  problem: KqmProblem,
  sets: KqmSets,
  mains: KqmMains,
  mainValues: KqmMainValues,
  wantedSubs: readonly SubstatKey[]
): KqmScore {
  const rarity = kqmRarity(sets, mainValues)
  if (rarity.four >= 4 && !mains.off) {
    let best: KqmScore = {
      total: Number.NEGATIVE_INFINITY,
      deficit: Number.POSITIVE_INFINITY,
    }
    for (const off of OFF_SLOTS) {
      const s = bruteForceNonSpillTier(
        problem,
        sets,
        { ...mains, off },
        mainValues,
        wantedSubs
      )
      if (betterScore(s, best)) best = s
    }
    return best
  }
  const tier = kqmTier(problem.standard)!
  const wantedIndices = wantedSubs.map((k) => SUBSTAT_INDEX[k])
  const specs = pieceSpecs(sets, mains, mainValues, tier, new Set(wantedSubs))
  const baseStats = problem.statsOf(
    kqmStatValues(
      { sets, mains, rolls: {}, standard: problem.standard },
      mainValues
    )
  )
  const stats = new Float64Array(baseStats)
  const cols = wantedSubs.map((k) => problem.columnOf(k))
  const rVals = wantedSubs.map((k) => kqmRollValue(k, problem.standard))
  const m = wantedSubs.length

  const idx5: number[] = []
  const idx4: number[] = []
  specs.forEach((s, i) => (s.scale === 1 ? idx5 : idx4).push(i))

  if (idx4.length === 0) {
    const packer = createTierPacker(specs, wantedIndices)
    const cur = new Int32Array(m)
    const suf = new Int32Array(m + 1)
    for (let i = m - 1; i >= 0; i--) suf[i] = suf[i + 1] + packer.maxRolls[i]
    let best: KqmScore = {
      total: Number.NEGATIVE_INFINITY,
      deficit: Number.POSITIVE_INFINITY,
    }
    const dfs = (i: number, rem: number) => {
      if (i === m) {
        if (rem !== 0 || !packer.isPackable(cur)) return
        const s = scoreAt(problem, stats)
        if (betterScore(s, best)) best = s
        return
      }
      const lo = Math.max(0, rem - suf[i + 1])
      const hi = Math.min(rem, packer.maxRolls[i])
      const c = cols[i]
      for (let v = lo; v <= hi; v++) {
        cur[i] = v
        if (c >= 0) stats[c] = baseStats[c] + v * rVals[i]
        dfs(i + 1, rem - v)
      }
    }
    dfs(0, packer.totalRolls)
    return best
  }

  const packer5 = createTierPacker(
    idx5.map((i) => specs[i]),
    wantedIndices
  )
  const packer4 = createTierPacker(
    idx4.map((i) => specs[i]),
    wantedIndices
  )
  const scaleHi = specs[idx5[0]].scale
  const scaleLo = specs[idx4[0]].scale
  const collectPackable = (packer: ReturnType<typeof createTierPacker>) => {
    const out: Int32Array[] = []
    const cur = new Int32Array(m)
    const suf = new Int32Array(m + 1)
    for (let i = m - 1; i >= 0; i--) suf[i] = suf[i + 1] + packer.maxRolls[i]
    const dfs = (i: number, rem: number) => {
      if (i === m) {
        if (rem === 0 && packer.isPackable(cur)) out.push(new Int32Array(cur))
        return
      }
      const lo = Math.max(0, rem - suf[i + 1])
      const hi = Math.min(rem, packer.maxRolls[i])
      for (let v = lo; v <= hi; v++) {
        cur[i] = v
        dfs(i + 1, rem - v)
      }
    }
    dfs(0, packer.totalRolls)
    return out
  }
  const vecs5 = collectPackable(packer5)
  const vecs4 = collectPackable(packer4)
  let best: KqmScore = {
    total: Number.NEGATIVE_INFINITY,
    deficit: Number.POSITIVE_INFINITY,
  }
  for (const r5 of vecs5) {
    for (const r4 of vecs4) {
      for (let i = 0; i < m; i++) {
        const c = cols[i]
        if (c >= 0)
          stats[c] =
            baseStats[c] + (r5[i] * scaleHi + r4[i] * scaleLo) * rVals[i]
      }
      const s = scoreAt(problem, stats)
      if (betterScore(s, best)) best = s
    }
  }
  return best
}

describe('analyzeKqmFormula proofs', () => {
  it('proves monotonicity, crit concavity, and flat dominance on standard formulas', () => {
    const source = makeSource(
      [
        `x1=${val('atk_')}`,
        `x2=${val('atk')}`,
        `x3=${val('critRate_')}`,
        `x4=${val('critDMG_')}`,
        `x5=${val('enerRech_')}`,
        'x6=x1*(900)',
        'x7=x6+x2+900',
        'x8=x3+0.05',
        'x9=Math.min(x8,1)',
        'x10=Math.max(x9,0)',
        'x11=x4+0.5',
        'x12=x10*x11',
        'x13=x12+1',
        'x14=x7*x13',
        'x15=x5+1',
      ],
      ['x14', 'x15']
    )
    const prob = kqmProblem({
      source,
      nTerms: 1,
      mins: [1.3],
      scales: ['atk_', 'atk', 'critRate_', 'critDMG_', 'enerRech_'],
    })
    expect(prob.dag?.()).toBeDefined()
    const base = prob.statsOf(
      kqmStatValues(
        {
          sets: {},
          mains: { sands: 'atk_', goblet: 'pyro_dmg_', circlet: 'critRate_' },
          rolls: {},
        },
        MAIN_VALUES
      )
    )
    const rollVals = allSubstatKeys.map((k) => KQM_SUBSTAT_ROLLS[k])
    const an = analyzeKqmFormula(prob.dag!()!, base, rollVals)
    expect(an.monotone).toBe(true)
    expect(an.nonMonoMask).toBe(0)
    expect(an.critConcave).toBe(true)
    expect(an.flatDominatedBy).toEqual({ atk: 'atk_' })
    expect(an.damageMask & (1 << SUBSTAT_INDEX.enerRech_)).toBe(0)
    expect(an.constraintMask).toBe(1 << SUBSTAT_INDEX.enerRech_)
  })

  it('proves monotone CR in shared Lunar/Stellar (1 - cr)*B + cr*A when A >= B, and detects non-monotone CR when B > A', () => {
    const buildShared = (nonCritFactor: number) =>
      kqmProblem({
        source: makeSource(
          [
            `x1=${val('eleMas')}`,
            `x2=${val('critRate_')}`,
            `x3=${val('critDMG_')}`,
            `x4=${val('atk_')}`,
            `x5=${val('atk')}`,
            'x6=x4*(900)',
            'x7=x6+x5+900',
            'x8=x2+0.2',
            'x9=Math.min(x8,1)',
            'x10=Math.max(x9,0)',
            'x11=x10*(-1)',
            'x12=x11+1',
            'x13=x3+0.5',
            'x14=x13+1',
            'x15=x10*x14',
            `x16=x12*(${nonCritFactor})`,
            'x17=x15+x16',
            'x18=x1+100',
            'x19=x18*x17',
            'x20=x19+x7',
          ],
          ['x20']
        ),
        nTerms: 1,
        mins: [],
        scales: ['eleMas', 'critRate_', 'critDMG_', 'atk_', 'atk'],
      })
    const rollVals = allSubstatKeys.map((k) => KQM_SUBSTAT_ROLLS[k])

    // A = 1.5 + critDMG_ >= 1.4 = B everywhere -> proven monotone in CR (still non-concave)
    const monoProb = buildShared(1.4)
    expect(monoProb.dag?.()).toBeDefined()
    const anMono = analyzeKqmFormula(
      monoProb.dag!()!,
      monoProb.statsOf({}),
      rollVals
    )
    expect(anMono.monotone).toBe(true)
    expect(anMono.nonMonoMask).toBe(0)
    expect(anMono.critConcave).toBe(false)
    expect(anMono.flatDominatedBy).toEqual({ atk: 'atk_' })

    // B = 1.6 can exceed A = 1.5 + critDMG_ at low CD -> must remain non-monotone in CR
    const nonMonoProb = buildShared(1.6)
    expect(nonMonoProb.dag?.()).toBeDefined()
    const anNonMono = analyzeKqmFormula(
      nonMonoProb.dag!()!,
      nonMonoProb.statsOf({}),
      rollVals
    )
    expect(anNonMono.monotone).toBe(false)
    expect(anNonMono.nonMonoMask).toBe(1 << SUBSTAT_INDEX.critRate_)
    expect(anNonMono.critConcave).toBe(false)
    expect(anNonMono.flatDominatedBy).toEqual({ atk: 'atk_' })
  })

  it('disables critConcave when base critRate_ is negative (Kokomi-style)', () => {
    const source = makeSource(
      [
        `x1=${val('critRate_')}`,
        `x2=${val('critDMG_')}`,
        'x3=x1+(-0.95)',
        'x4=Math.min(x3,1)',
        'x5=Math.max(x4,0)',
        'x6=x2+0.5',
        'x7=x5*x6',
        'x8=x7+1',
      ],
      ['x8']
    )
    const prob = kqmProblem({
      source,
      nTerms: 1,
      mins: [],
      scales: ['critRate_', 'critDMG_'],
    })
    expect(prob.dag?.()).toBeDefined()
    const an = analyzeKqmFormula(
      prob.dag!()!,
      prob.statsOf({}),
      allSubstatKeys.map((k) => KQM_SUBSTAT_ROLLS[k])
    )
    expect(an.monotone).toBe(true)
    expect(an.critConcave).toBe(false)
  })
})

describe('createTierPacker Hall feasibility oracle vs exhaustive piece layouts', () => {
  it.each(
    PACKER_FAST_CASES
  )('says a count fits exactly when some layout of game pieces holds it: $name', (c) =>
    expectPackerMatchesLayouts(c))
})

describe('exact KQMS & tier solvers vs exhaustive brute force', () => {
  it('escapes a +100% threshold jump on a 0-marginal-value stat (KQMS & tier)', () => {
    const source = makeSource(
      [
        `x1=${val('hp_')}`,
        `x2=${val('critRate_')}`,
        `x3=${val('critDMG_')}`,
        `x4=${val('atk_')}`,
        'x5=(x1>=(0.24))?(2):(1)',
        'x6=x4+1',
        'x7=x2+0.05',
        'x8=Math.min(x7,1)',
        'x9=Math.max(x8,0)',
        'x10=x3+0.5',
        'x11=x9*x10',
        'x12=x11+1',
        'x13=x6*x12*x5',
      ],
      ['x13']
    )
    const subs: SubstatKey[] = ['hp_', 'atk_', 'critRate_', 'critDMG_']
    const mains: KqmMains = {
      sands: 'atk_',
      goblet: 'pyro_dmg_',
      circlet: 'critRate_',
    }

    for (const standard of ['kqms', 'casual', 'good'] as KqmStandard[]) {
      const prob = kqmProblem({
        source,
        nTerms: 1,
        mins: [],
        scales: subs,
        standard,
      })
      expect(prob.dag?.()).toBeDefined()
      const quick = placeRolls(prob, {}, mains, MAIN_VALUES, true, false)
      const exact = placeRolls(prob, {}, mains, MAIN_VALUES, true, true)
      const bf =
        standard === 'kqms'
          ? bruteForceKqms(prob, {}, mains, MAIN_VALUES, subs)
          : bruteForceNonSpillTier(prob, {}, mains, MAIN_VALUES, subs)
      expect(exact.score.total).toBeGreaterThan(quick.score.total * 1.4)
      expect(exact.score.total).toBeCloseTo(bf.total, 6)
    }
  })

  it('matches brute force on non-monotone objectives (both 5★ and 4★ mixed sets)', () => {
    const source = makeSource(
      [
        `x1=${val('atk_')}`,
        `x2=${val('critRate_')}`,
        `x3=${val('critDMG_')}`,
        'x4=(x1>=(0.15))?(0.5):(1)',
        'x5=x1+1',
        'x6=x2+0.2',
        'x7=Math.min(x6,1)',
        'x8=Math.max(x7,0)',
        'x9=x3+0.5',
        'x10=x8*x9',
        'x11=x10+1',
        'x12=x5*x11*x4',
      ],
      ['x12']
    )
    const subs: SubstatKey[] = ['atk_', 'critRate_', 'critDMG_']
    const mains: KqmMains = {
      sands: 'eleMas',
      goblet: 'pyro_dmg_',
      circlet: 'critRate_',
    }
    for (const [standard, sets] of [
      ['kqms', {}],
      ['casual', {}],
      ['casual', { Instructor: 4 }],
      ['casual', { Instructor: 2 }],
    ] as [KqmStandard, KqmSets][]) {
      const prob = kqmProblem({
        source,
        nTerms: 1,
        mins: [],
        scales: subs,
        standard,
      })
      expect(prob.dag?.()).toBeDefined()
      const exact = placeRolls(prob, sets, mains, MAIN_VALUES, true, true)
      const bf =
        standard === 'kqms'
          ? bruteForceKqms(prob, sets, mains, MAIN_VALUES, subs)
          : bruteForceNonSpillTier(prob, sets, mains, MAIN_VALUES, subs)
      expect(exact.score.total).toBeCloseTo(bf.total, 6)
    }
  })

  it('matches brute force where some stats may lower the damage and the others never do', () => {
    const subs: SubstatKey[] = ['atk_', 'eleMas', 'critRate_', 'critDMG_']
    /** What a stat's drop is worth past some of it, by the stat */
    const DROPS = {
      atk_: [0.25, 0.7],
      eleMas: [90, 0.6],
      critRate_: [0.4, 0.8],
      critDMG_: [0.9, 0.75],
    } as Record<SubstatKey, [number, number]>
    const mains: KqmMains = {
      sands: 'enerRech_',
      goblet: 'pyro_dmg_',
      circlet: 'heal_',
    }
    const cases: SubstatKey[][] = [
      [],
      ...subs.map((key) => [key]),
      ['atk_', 'eleMas'],
      ['eleMas', 'critDMG_'],
      ['critRate_', 'critDMG_'],
      subs,
    ]
    for (const drops of cases)
      for (const base of [0, 0.35]) {
        const source = makeSource(
          [
            `x1=${val('atk_')}`,
            `x2=${val('eleMas')}`,
            `x3=${val('critRate_')}`,
            `x4=${val('critDMG_')}`,
            ...drops.map((key, i) => {
              const [from, worth] = DROPS[key]
              const x = `x${1 + subs.indexOf(key)}`
              return `x${20 + i}=(${x}>=(${from}))?(${worth}):(1)`
            }),
            `x5=x1+${1 + base}`,
            'x6=x2*(0.004)',
            'x7=x6+1',
            'x8=x3+0.05',
            'x9=Math.min(x8,1)',
            'x10=x4+0.5',
            'x11=x9*x10',
            'x12=x11+1',
            `x13=${['x5', 'x7', 'x12', ...drops.map((_, i) => `x${20 + i}`)].join('*')}`,
            'x14=x3+0.05',
          ],
          ['x13', 'x14']
        )
        const problem = (standard: KqmStandard) =>
          kqmProblem({
            source,
            nTerms: 1,
            mins: [base],
            scales: subs,
            standard,
          })
        const prob = problem('kqms')
        const proven = analyzeKqmFormula(
          prob.dag!()!,
          prob.statsOf({}),
          allSubstatKeys.map((k) => KQM_SUBSTAT_ROLLS[k])
        )
        for (const key of subs)
          expect(!(proven.nonMonoMask & (1 << SUBSTAT_INDEX[key])), key).toBe(
            !drops.includes(key)
          )
        const exact = placeRolls(prob, {}, mains, MAIN_VALUES, true, true)
        const best = bruteForceKqms(prob, {}, mains, MAIN_VALUES, subs)
        expect(exact.score.total, `${drops} ${base}`).toBeCloseTo(best.total, 9)
        expect(exact.score.deficit).toBeCloseTo(best.deficit, 9)
        const other = problem('casual')
        for (const sets of [{}, { Instructor: 2 }] as KqmSets[]) {
          const placed = placeRolls(other, sets, mains, MAIN_VALUES, true, true)
          const tried = bruteForceNonSpillTier(
            other,
            sets,
            mains,
            MAIN_VALUES,
            subs
          )
          const what = `casual ${drops} ${base} ${Object.keys(sets)}`
          expect(placed.score.total, what).toBeCloseTo(tried.total, 9)
          expect(placed.score.deficit, what).toBeCloseTo(tried.deficit, 9)
        }
      }
  })

  it('meets an ER requirement on Custom 10 with the 1 roll it needs, a second line on a piece', () => {
    const source = makeSource(
      [
        `x1=${val('eleMas')}`,
        `x2=${val('critRate_')}`,
        `x3=${val('critDMG_')}`,
        `x4=${val('enerRech_')}`,
        'x5=x1+200',
        'x6=x2+0.25',
        'x7=Math.min(x6,1)',
        'x8=Math.max(x7,0)',
        'x9=x3+0.5',
        'x10=x8*x9',
        'x11=x10+1',
        'x12=x5*x11',
        'x13=x4+1',
      ],
      ['x12', 'x13']
    )
    const subs: SubstatKey[] = ['eleMas', 'critRate_', 'critDMG_', 'enerRech_']
    const mains: KqmMains = {
      sands: 'eleMas',
      goblet: 'eleMas',
      circlet: 'critRate_',
    }
    const prob = kqmProblem({
      source,
      nTerms: 1,
      mins: [1.04],
      scales: subs,
      standard: 10,
    })
    expect(prob.dag?.()).toBeDefined()
    const exact = placeRolls(prob, {}, mains, MAIN_VALUES, true, true)
    const bf = bruteForceNonSpillTier(prob, {}, mains, MAIN_VALUES, subs)
    expect(exact.score.deficit).toBeLessThan(1e-9)
    expect(exact.score.total).toBeCloseTo(bf.total, 6)
    expect(exact.rolls.enerRech_).toBe(1)
    expect(exact.layout).toBeDefined()
    const fromLayout = kqmTierRolls(
      exact.layout!,
      {},
      exact.mains,
      MAIN_VALUES,
      10,
      new Set(subs)
    )
    expect(fromLayout.enerRech_).toBe(1)
  })

  it('matches brute force on mixed 4★/5★ sets (4pc Instructor & 2pc Instructor) with ER & shared Lunar CR', () => {
    const source = makeSource(
      [
        `x1=${val('eleMas')}`,
        `x2=${val('critRate_')}`,
        `x3=${val('critDMG_')}`,
        `x4=${val('atk_')}`,
        `x5=${val('atk')}`,
        `x6=${val('enerRech_')}`,
        'x7=x4*(800)',
        'x8=x7+x5+800',
        'x9=x2+0.2',
        'x10=Math.min(x9,1)',
        'x11=Math.max(x10,0)',
        'x12=x11*(-1)',
        'x13=x12+1',
        'x14=x3+0.5',
        'x15=x14+1',
        'x16=x11*x15',
        'x17=x13*(1.1)',
        'x18=x16+x17',
        'x19=x1+100',
        'x20=x19*x19',
        'x21=x20*x18',
        'x22=x8*(10)',
        'x23=x21+x22',
        'x24=x6+1',
      ],
      ['x23', 'x24']
    )
    const subs: SubstatKey[] = [
      'eleMas',
      'critRate_',
      'critDMG_',
      'atk_',
      'atk',
      'enerRech_',
    ]
    const mains: KqmMains = {
      sands: 'atk_',
      goblet: 'eleMas',
      circlet: 'critRate_',
    }
    for (const [standard, sets] of [
      ['casual', { Instructor: 4 }],
      ['casual', { Instructor: 2 }],
      ['good', { Instructor: 4 }],
      ['kqms', { Instructor: 4 }],
    ] as [KqmStandard, KqmSets][]) {
      const prob = kqmProblem({
        source,
        nTerms: 1,
        mins: [1.18],
        scales: subs,
        standard,
      })
      expect(prob.dag?.()).toBeDefined()
      const exact = placeRolls(prob, sets, mains, MAIN_VALUES, true, true)
      const bf =
        standard === 'kqms'
          ? bruteForceKqms(prob, sets, mains, MAIN_VALUES, subs)
          : bruteForceNonSpillTier(prob, sets, mains, MAIN_VALUES, subs)
      expect(exact.score.deficit).toBeCloseTo(bf.deficit, 6)
      expect(exact.score.total).toBeCloseTo(bf.total, 4)
      if (standard !== 'kqms') {
        expect(exact.layout).toBeDefined()
        const fromLayout = kqmTierRolls(
          exact.layout!,
          sets,
          exact.mains,
          MAIN_VALUES,
          standard,
          new Set(subs)
        )
        const recomputed = scoreOf(
          prob,
          kqmStatValues(
            { sets, mains: exact.mains, rolls: fromLayout, standard },
            MAIN_VALUES
          )
        )
        expect(recomputed.total).toBeCloseTo(exact.score.total, 6)
      }
    }
  })

  it('escapes a multi-piece threshold jump on random-line spill (9 read substats on Custom 10)', () => {
    // 9 read substats -> only 1 unread substat, while Custom 10's pieces (2 wanted lines each, the
    // fewest that spill least) keep 2 random lines -> share.read > 0
    const subs: SubstatKey[] = [
      'hp',
      'hp_',
      'atk',
      'atk_',
      'def_',
      'eleMas',
      'enerRech_',
      'critRate_',
      'critDMG_',
    ]
    const source = makeSource(
      [
        `x1=${val('hp')}`,
        `x2=${val('hp_')}`,
        `x3=${val('atk')}`,
        `x4=${val('atk_')}`,
        `x5=${val('def_')}`,
        `x6=${val('eleMas')}`,
        `x7=${val('enerRech_')}`,
        `x8=${val('critRate_')}`,
        `x9=${val('critDMG_')}`,
        // Threshold 0.3 requires 5 rolls of def_ (a line on every piece), which greedy misses
        'x10=(x5>=(0.3))?(4):(1)',
        'x11=x8+0.1',
        'x12=Math.min(x11,1)',
        'x13=Math.max(x12,0)',
        'x14=x9+0.5',
        'x15=x13*x14',
        'x16=x15+1',
        'x17=x4*(900)',
        'x18=x1*(0.01)',
        'x19=x2*(10)',
        'x20=x6*(0.5)',
        'x21=x7*(10)',
        'x22=x17+x3+x18+x19+x20+x21+900',
        'x23=x22*x16*x10',
      ],
      ['x23']
    )
    const mains: KqmMains = {
      sands: 'atk_',
      goblet: 'electro_dmg_',
      circlet: 'critRate_',
    }
    const prob = kqmProblem({
      source,
      nTerms: 1,
      mins: [],
      scales: subs,
      standard: 10,
    })
    expect(prob.dag?.()).toBeDefined()
    const quick = placeRolls(prob, {}, mains, MAIN_VALUES, true, false)
    const exact = placeRolls(prob, {}, mains, MAIN_VALUES, true, true)
    expect(exact.score.total).toBeGreaterThan(quick.score.total * 2.5)
    expect(exact.layout).toBeDefined()
    const fromLayout = kqmTierRolls(
      exact.layout!,
      {},
      exact.mains,
      MAIN_VALUES,
      10,
      new Set(subs)
    )
    const recomputed = scoreOf(
      prob,
      kqmStatValues(
        { sets: {}, mains: exact.mains, rolls: fromLayout, standard: 10 },
        MAIN_VALUES
      )
    )
    expect(recomputed.total).toBeCloseTo(exact.score.total, 6)
  })

  it('searchSet exact=true searches all distinctMains and matches inParts=true vs false', () => {
    // Threshold `hp_ >= 0.72` needs an HP% sands (0.466) + 6 HP% substat rolls (2 fixed + 4 free),
    // so greedy screen never activates it and ranks all HP% sands outside top 6 (`MAINS_SEARCHED`).
    const source = makeSource(
      [
        `x1=${val('hp_')}`,
        `x2=${val('atk_')}`,
        `x3=${val('eleMas')}`,
        `x4=${val('critRate_')}`,
        `x5=${val('critDMG_')}`,
        `x6=${val('electro_dmg_')}`,
        'x7=(x1>=(0.72))?(5):(1)',
        'x8=x3*(0.002)',
        'x9=x2+x8+x6+1',
        'x10=x4+0.05',
        'x11=Math.min(x10,1)',
        'x12=Math.max(x11,0)',
        'x13=x5+0.5',
        'x14=x12*x13',
        'x15=x14+1',
        'x16=x9*x15*x7',
      ],
      ['x16']
    )
    const spec = {
      source,
      nTerms: 1,
      mins: [],
      scales: [
        'hp_',
        'atk_',
        'eleMas',
        'critRate_',
        'critDMG_',
        'electro_dmg_',
      ],
      standard: 'kqms' as KqmStandard,
    }
    const probMono = kqmProblem(spec, false)
    const probSplit = kqmProblem(spec, true)
    expect(probSplit.dag?.()).toBeDefined()
    const allMains: KqmMains[] = []
    for (const sands of ['atk_', 'eleMas', 'hp_'] as const)
      for (const goblet of ['atk_', 'eleMas', 'electro_dmg_'] as const)
        for (const circlet of [
          'atk_',
          'eleMas',
          'critRate_',
          'critDMG_',
        ] as const)
          allMains.push({ sands, goblet, circlet })

    expect(distinctMains(probSplit, allMains).length).toBeGreaterThan(10)
    const quick = searchSet(
      probSplit,
      {},
      allMains,
      MAIN_VALUES,
      undefined,
      false
    )!
    const exactSplit = searchSet(
      probSplit,
      {},
      allMains,
      MAIN_VALUES,
      undefined,
      true
    )!
    const exactMono = searchSet(
      probMono,
      {},
      allMains,
      MAIN_VALUES,
      undefined,
      true
    )!
    expect(exactSplit.mains.sands).toBe('hp_')
    expect(exactSplit.score.total).toBeGreaterThan(quick.score.total * 3)
    expect(exactSplit.score.total).toBeCloseTo(exactMono.score.total, 9)
    expect(exactSplit.rolls).toEqual(exactMono.rolls)
  })
})
