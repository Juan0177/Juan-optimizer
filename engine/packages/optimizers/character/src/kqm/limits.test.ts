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
import { describe, expect, it } from 'vitest'
import type { KqmMains, KqmMainValues, KqmPiece, KqmSets } from './pieces.js'
import {
  fourStarSlots,
  kqmRarity,
  kqmStatValues,
  OFF_SLOTS,
  slotMains,
} from './pieces.js'
import type { KqmProblem, KqmScore } from './problem.js'
import { betterScore, kqmProblem, scoreAt } from './problem.js'
import { placeRolls, UNMADE } from './rolls.js'
import { kqmRollValue, kqmTier } from './standards.js'
import { pieceRolls, pieceSpecs, pieceSplit } from './tierPacking.js'

const MAIN_VALUES: KqmMainValues = {
  hp: 4780,
  atk: 311,
  hp_: 0.466,
  atk_: 0.466,
  eleMas: 186.5,
  enerRech_: 0.518,
  critRate_: 0.311,
  critDMG_: 0.622,
  pyro_dmg_: 0.466,
  fourStarSets: ['Instructor'],
  fourStarMains: {
    hp: 3571,
    atk: 232,
    hp_: 0.348,
    atk_: 0.348,
    eleMas: 139.3,
    enerRech_: 0.387,
    critRate_: 0.232,
    critDMG_: 0.464,
    pyro_dmg_: 0.348,
  },
}

function rng(seed: number) {
  let s = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
const pick = <T>(r: () => number, xs: readonly T[]) =>
  xs[Math.floor(r() * xs.length)]

const read = (key: string) => customRead(['dyn', key])

/** ATK, CRIT and maybe EM damage, maybe an ER requirement, at a Custom standard */
function problemOf(r: () => number, standard: KqmCustomStandard) {
  const atk = sum(
    prod(800 * (0.6 + r()), sum(1 + 0.3 * r(), read('atk_'))),
    read('atk')
  )
  const crit = sum(
    1,
    prod(
      min(1, sum(0.05 + 0.5 * r(), read('critRate_'))),
      sum(0.5 + r(), read('critDMG_'))
    )
  )
  const withEm = r() < 0.5
  const em = withEm
    ? sum(1, prod(3 * r(), frac(sum(50, read('eleMas')), constant(1400))))
    : constant(1)
  const withEr = r() < 0.4
  const er = sum(1, read('enerRech_'))
  const formulas = optimize(
    withEr ? [prod(atk, crit, em), er] : [prod(atk, crit, em)],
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
  return kqmProblem({
    source,
    nTerms: 1,
    mins: withEr ? [1.1 + 0.6 * r()] : [],
    scales: [...scales],
    standard,
  })
}

/**
 * Each piece as the game makes it: its rolls (9, 8 for 3-liners, 2 fewer on a 4★ piece) in 4
 * different lines that are not its main stat, upgrades on its lines only, its random lines whole
 * and on other stats where enough are left
 */
function expectGamePieces(
  layout: readonly KqmPiece[],
  sets: KqmSets,
  mains: KqmMains,
  standard: KqmCustomStandard,
  label: string
) {
  const tier = kqmTier(standard)!
  const four = kqmRarity(sets, MAIN_VALUES).four
  const slots = slotMains(mains)
  const fourSlots = fourStarSlots(four, mains)
  layout.forEach((piece, i) => {
    const random = piece.random!
    const ups = Object.values(piece.ups).reduce((a, x) => a + (x ?? 0), 0)
    const randomRolls = Object.values(random).reduce((a, x) => a + (x ?? 0), 0)
    expect(piece.lines.length + ups + randomRolls, label).toBeCloseTo(
      tier.pieceRolls - (fourSlots[i] ? 2 : 0),
      9
    )
    expect(new Set(piece.lines).size, label).toBe(piece.lines.length)
    expect(piece.lines, label).not.toContain(slots[i])
    for (const k of Object.keys(piece.ups))
      expect(piece.lines, label).toContain(k)
    expect(Object.keys(random), label).not.toContain(slots[i])
    const randomLines = Object.keys(random).filter(
      (k) => !piece.lines.includes(k as never)
    )
    if (randomLines.length === 4 - piece.lines.length)
      for (const k of randomLines)
        expect(Number.isInteger(random[k as never]), label).toBe(true)
  })
}

/** Each stat's wanted rolls in a layout: a line and its upgrades */
const placedOf = (layout: readonly KqmPiece[]) => {
  const placed: Partial<Record<SubstatKey, number>> = {}
  for (const piece of layout)
    for (const k of piece.lines)
      placed[k] = (placed[k] ?? 0) + 1 + (piece.ups[k] ?? 0)
  return placed
}

const holds = (
  placed: Partial<Record<SubstatKey, number>>,
  standard: KqmCustomStandard
) =>
  Object.entries(standard.limits ?? {}).every(([k, limit]) => {
    const n = placed[k as SubstatKey] ?? 0
    return n >= (limit.min ?? 0) && n <= (limit.max ?? Number.POSITIVE_INFINITY)
  })

/**
 * The best score of every layout there is (each piece's wanted lines on wanted stats and every
 * wanted upgrade on them), of those that hold the limits: piece by piece, layouts with the same
 * stats and the same limited stats' rolls counted once
 */
function bruteForce(
  problem: KqmProblem,
  sets: KqmSets,
  given: KqmMains,
  standard: KqmCustomStandard
): KqmScore {
  if (kqmRarity(sets, MAIN_VALUES).four >= 4 && !given.off) {
    let best = UNMADE
    for (const off of OFF_SLOTS) {
      const s = bruteForce(problem, sets, { ...given, off }, standard)
      if (betterScore(s, best)) best = s
    }
    return best
  }
  const tier = kqmTier(standard)!
  const limits = standard.limits ?? {}
  const wanted = allSubstatKeys.filter((k) => {
    const isRead = problem.columnOf(k) >= 0 && problem.scales.has(k)
    return (isRead || (limits[k]?.min ?? 0) > 0) && limits[k]?.max !== 0
  })
  const specs = pieceSpecs(sets, given, MAIN_VALUES, tier, new Set(wanted))
  const used = allSubstatKeys.filter((k) => problem.columnOf(k) >= 0)
  const limited = Object.keys(limits) as SubstatKey[]
  const slots = slotMains(given)
  const one = new Float64Array(allSubstatKeys.length)
  type State = { rolls: number[]; counts: number[] }
  let states = new Map<string, State>([
    ['', { rolls: used.map(() => 0), counts: limited.map(() => 0) }],
  ])
  specs.forEach((spec, i) => {
    const eligible = wanted.filter((k) => k !== slots[i])
    const { minLines, maxLines, rolls } = pieceSplit(spec, eligible.length)
    let lines = 0
    const pieces: KqmPiece[] = []
    const spread = (
      picked: SubstatKey[],
      at: number,
      left: number,
      ups: KqmPiece['ups']
    ) => {
      if (at === picked.length - 1) {
        pieces.push({ lines: picked, ups: { ...ups, [picked[at]]: left } })
        return
      }
      for (let u = 0; u <= left; u++)
        spread(picked, at + 1, left - u, { ...ups, [picked[at]]: u })
    }
    const choose = (from: number, picked: SubstatKey[]) => {
      if (picked.length === lines) {
        if (!lines) pieces.push({ lines: [], ups: {} })
        else spread(picked, 0, rolls - lines, {})
        return
      }
      for (let p = from; p < eligible.length; p++)
        choose(p + 1, [...picked, eligible[p]])
    }
    for (lines = minLines; lines <= maxLines; lines++) choose(0, [])
    const next = new Map<string, State>()
    for (const state of states.values())
      for (const piece of pieces) {
        pieceRolls(piece, spec, one, true)
        const rolls = used.map(
          (k, u) => state.rolls[u] + one[allSubstatKeys.indexOf(k)]
        )
        const counts = limited.map(
          (k, l) =>
            state.counts[l] +
            (piece.lines.includes(k) ? 1 + (piece.ups[k] ?? 0) : 0)
        )
        const key = `${rolls.map((x) => Math.round(x * 1e6))}|${counts}`
        if (!next.has(key)) next.set(key, { rolls, counts })
      }
    states = next
  })
  const base = problem.statsOf(
    kqmStatValues({ sets, mains: given, rolls: {}, standard }, MAIN_VALUES)
  )
  const stats = new Float64Array(base.length)
  let best = UNMADE
  for (const { rolls, counts } of states.values()) {
    const ok = limited.every((k, l) => {
      const limit = limits[k]!
      return (
        counts[l] >= (limit.min ?? 0) &&
        counts[l] <= (limit.max ?? Number.POSITIVE_INFINITY)
      )
    })
    if (!ok) continue
    stats.set(base)
    used.forEach((k, u) => {
      stats[problem.columnOf(k)] += rolls[u] * kqmRollValue(k, standard)
    })
    const s = scoreAt(problem, stats)
    if (betterScore(s, best)) best = s
  }
  return best
}

const LIMITED: readonly SubstatKey[] = [
  'critRate_',
  'critDMG_',
  'atk_',
  'atk',
  'eleMas',
  'enerRech_',
  'hp_',
]

/** A Custom standard with a few limits: exactly some rolls, a range, or none at all */
function customOf(r: () => number): KqmCustomStandard {
  const liners = r() < 0.35 ? 3 : undefined
  const rolls = 12 + Math.floor(r() * 7)
  const limits: KqmCustomStandard['limits'] = {}
  const count = 1 + Math.floor(r() * 3)
  for (let i = 0; i < count; i++) {
    const k = pick(r, LIMITED)
    const kind = r()
    const n = Math.floor(r() * 9)
    limits[k] =
      kind < 0.25
        ? { max: 0 }
        : kind < 0.6
          ? { min: Math.max(1, n), max: Math.max(1, n) }
          : kind < 0.8
            ? { min: Math.max(1, n - 2), max: n + 3 }
            : { max: n }
  }
  return {
    rolls,
    ...(liners && { liners }),
    ...(r() < 0.3 && { highest: true }),
    limits,
  }
}

describe('Custom set wanted rolls', () => {
  it('finds the best layout that holds them, as every layout there is says', () => {
    for (let c = 0; c < 50; c++) {
      const r = rng(7000 + c)
      const standard = customOf(r)
      const problem = problemOf(r, standard)
      const mains: KqmMains = {
        sands: pick(r, ['atk_', 'eleMas', 'enerRech_'] as const),
        goblet: pick(r, ['atk_', 'pyro_dmg_', 'eleMas'] as const),
        circlet: pick(r, ['critRate_', 'critDMG_', 'atk_'] as const),
      }
      const sets = pick(r, [{}, {}, { Instructor: 4 }, { Instructor: 2 }])
      const t = performance.now()
      const best = bruteForce(problem, sets, mains, standard)
      const t1 = performance.now()
      const exact = placeRolls(problem, sets, mains, MAIN_VALUES, true, true)
      const t2 = performance.now()
      const quick = placeRolls(problem, sets, mains, MAIN_VALUES, true, false)
      if (process.env['VERBOSE'])
        process.stderr.write(
          `${c} ${JSON.stringify(sets)} ${standard.rolls} brute ${Math.round(t1 - t)}ms exact ${Math.round(t2 - t1)}ms quick ${Math.round(performance.now() - t2)}ms\n`
        )
      const label = JSON.stringify({ c, standard, sets, mains })
      if (best === UNMADE) {
        expect(exact.score, label).toBe(UNMADE)
        expect(quick.score, label).toBe(UNMADE)
        continue
      }
      expect(betterScore(best, exact.score), label).toBe(false)
      expect(betterScore(exact.score, best), label).toBe(false)
      expect(holds(placedOf(exact.layout!), standard), label).toBe(true)
      expect(holds(placedOf(quick.layout!), standard), label).toBe(true)
      expectGamePieces(exact.layout!, sets, exact.mains, standard, label)
      expectGamePieces(quick.layout!, sets, quick.mains, standard, label)
    }
  }, 300_000)

  it('searches a mixed 4★/5★ set quickly when damage is not monotone in CRIT Rate (Stellar)', () => {
    // ((1 - CR)·A + CR·B: the exact search enumerates both rarities' rolls, which set rolls now
    // narrow as it goes; checked only at its leaves, a team's run hung on Custom 30 with CRIT DMG
    // exactly 23 and ATK% exactly 2)
    const stellar = (
      subs: readonly SubstatKey[],
      standard: KqmCustomStandard
    ) => {
      const val = (k: string) =>
        subs.includes(k as SubstatKey) ? `(b[0].values["${k}"] ?? 0)` : '0'
      const stmts = [
        `x1=${val('eleMas')}`,
        `x2=${val('critRate_')}`,
        `x3=${val('critDMG_')}`,
        `x4=${val('atk_')}`,
        `x5=${val('atk')}`,
        `x6=${val('enerRech_')}`,
        'x7=x4*(900)+x5+900',
        'x8=Math.max(Math.min(x2+0.2,1),0)',
        'x9=(1-x8)*1.4+x8*(x3+1.5)',
        'x10=(x1+100)*x9+x7+x6*50',
      ]
      return kqmProblem({
        source: `const x0=0\n${stmts.map((x) => `,${x}`).join('\n')};\nreturn [x10]`,
        nTerms: 1,
        mins: [],
        scales: [...subs],
        standard,
      })
    }
    const sets: KqmSets = { Instructor: 2, EmblemOfSeveredFate: 2 }
    const cases: [SubstatKey[], KqmCustomStandard, boolean][] = [
      [
        ['eleMas', 'critRate_', 'critDMG_', 'atk_', 'atk', 'enerRech_'],
        {
          rolls: 30,
          limits: { critDMG_: { min: 23, max: 23 }, atk_: { min: 2, max: 2 } },
        },
        false,
      ],
      [
        ['eleMas', 'critRate_', 'critDMG_', 'atk_'],
        {
          rolls: 15,
          limits: { critDMG_: { min: 10, max: 10 }, atk_: { min: 2, max: 2 } },
        },
        true,
      ],
    ]
    for (const [subs, standard, brute] of cases)
      for (const circlet of ['critDMG_', 'critRate_'] as const) {
        const problem = stellar(subs, standard)
        const mains: KqmMains = {
          sands: 'enerRech_',
          goblet: 'eleMas',
          circlet,
        }
        const label = JSON.stringify({ subs, standard, mains })
        const t0 = performance.now()
        const exact = placeRolls(problem, sets, mains, MAIN_VALUES, true, true)
        const quick = placeRolls(problem, sets, mains, MAIN_VALUES, true, false)
        if (process.env['VERBOSE'])
          process.stderr.write(
            `${label} ${Math.round(performance.now() - t0)}ms\n`
          )
        // (a CRIT DMG circlet on 2 4★ pieces holds 4 + 4 + 6 + 6 = 20 at most: none at 23)
        if (exact.score === UNMADE) {
          expect(quick.score, label).toBe(UNMADE)
          if (brute)
            expect(bruteForce(problem, sets, mains, standard), label).toBe(
              UNMADE
            )
          continue
        }
        expect(holds(placedOf(exact.layout!), standard), label).toBe(true)
        expect(holds(placedOf(quick.layout!), standard), label).toBe(true)
        expect(betterScore(quick.score, exact.score), label).toBe(false)
        if (!brute) continue
        const best = bruteForce(problem, sets, mains, standard)
        expect(betterScore(best, exact.score), label).toBe(false)
        expect(betterScore(exact.score, best), label).toBe(false)
      }
  }, 60_000)

  it('makes no build when no layout holds them, and one with main stats that can', () => {
    const r = rng(1)
    const standard: KqmCustomStandard = {
      rolls: 20,
      limits: { critDMG_: { min: 17, max: 17 } },
    }
    const problem = problemOf(r, standard)
    // (a CRIT DMG circlet leaves 4 pieces of 4 wanted rolls, a line and 3 upgrades at most: 16)
    const cdCirclet: KqmMains = {
      sands: 'atk_',
      goblet: 'pyro_dmg_',
      circlet: 'critDMG_',
    }
    for (const exact of [true, false])
      expect(
        placeRolls(problem, {}, cdCirclet, MAIN_VALUES, true, exact).score
      ).toBe(UNMADE)
    const crCirclet: KqmMains = { ...cdCirclet, circlet: 'critRate_' }
    for (const exact of [true, false]) {
      const found = placeRolls(problem, {}, crCirclet, MAIN_VALUES, true, exact)
      expect(placedOf(found.layout!).critDMG_).toBe(17)
    }
    const tooMany: KqmCustomStandard = {
      rolls: 15,
      limits: { critRate_: { min: 16 } },
    }
    expect(
      placeRolls(problemOf(rng(2), tooMany), {}, crCirclet, MAIN_VALUES).score
    ).toBe(UNMADE)
  })
})
