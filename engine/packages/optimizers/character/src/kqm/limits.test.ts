import type {
  KqmCustomStandard,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import {
  bruteForce,
  expectSeedMatchesBruteForce,
  holds,
  MAIN_VALUES,
  placedOf,
  problemOf,
  rng,
} from '../tests/customRollsOracle.js'
import type { KqmMains, KqmSets } from './pieces.js'
import { betterScore, kqmProblem } from './problem.js'
import { placeRolls, UNMADE } from './rolls.js'

describe('Custom set wanted rolls', () => {
  it.each(
    Array.from({ length: 16 }, (_, c) => c)
  )('finds the best layout that holds them, as every layout there is says: seed %i', (c) =>
    expectSeedMatchesBruteForce(c))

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
