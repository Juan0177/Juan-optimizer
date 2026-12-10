import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  teamOptMembers,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { allWeaponKeys } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import type {
  KqmMains,
  KqmSets,
  KqmStandard,
} from '@genshin-optimizer/gi/solver'
import {
  compareScores,
  DEFICIT_TOL,
  kqmProblem,
  scoreOf,
} from '@genshin-optimizer/gi/solver'
import { describe, expect, it } from 'vitest'
import { optimizeTeamKqm } from '../kqm'
import { kqmValues, pref } from '../kqmArtifacts'
import { createProblemScreener } from '../kqmScreen'
import { twoPieceClasses } from '../kqmSearchSizes'
import type { Problem } from '../kqmSpace'

const SPACE_MAINS: KqmMains[] = [
  { sands: 'atk_', goblet: 'atk_', circlet: 'critRate_' },
  { sands: 'atk_', goblet: 'atk_', circlet: 'critDMG_' },
  { sands: 'enerRech_', goblet: 'atk_', circlet: 'critRate_' },
  { sands: 'enerRech_', goblet: 'atk_', circlet: 'critDMG_' },
]

/**
 * Synthetic compiled problem modelling a carry with an ER constraint, CRIT scaling (capped at
 * 100% CR), ATK/EM scaling, 2-piece +20% ER sets, a strong +30% CR/+80 EM 4pc set (NoSU), and a
 * 4★ team-buff set (Instructor).
 */
function syntheticProblem({
  minEr = 1.41,
  erDmgScale = 0,
  standard = 'great',
  baseCritRate = 0.05,
  baseCritDmg = 0.5,
  instructorTeamBonus = 0,
}: {
  minEr?: number
  erDmgScale?: number
  standard?: KqmStandard
  baseCritRate?: number
  baseCritDmg?: number
  instructorTeamBonus?: number
} = {}): Problem {
  const erSets = [
    'SilkenMoonsSerenade',
    'EmblemOfSeveredFate',
    'CelestialGift',
    'PreludeOfTheKingfisherCanopy',
    'TheExile',
  ]
  const setRead = (k: string) => `(b[0].values["${k}"] ?? 0)`
  const erBonus = erSets
    .map((k) => `(${setRead(k)} >= 2 ? 0.2 : 0)`)
    .join(' + ')
  const atkBonus = `(${setRead('GladiatorsFinale')} >= 2 ? 0.18 : 0) + (${setRead('ADayCarvedFromRisingWinds')} >= 4 ? 0.25 : 0)`
  const nosuCr = `(${setRead('NightOfTheSkysUnveiling')} >= 4 ? 0.30 : 0)`
  const nosuEm = `(${setRead('NightOfTheSkysUnveiling')} >= 2 ? 80 : 0)`
  const nosuDmg = `(${setRead('NightOfTheSkysUnveiling')} >= 4 ? 0.10 : 0)`
  const instBonus = `(${setRead('Instructor')} >= 4 ? ${instructorTeamBonus} : 0)`
  const source = `
    const er = 1 + (b[0].values["enerRech_"] ?? 0) + ${erBonus};
    const atk = 1000 * (1 + (b[0].values["atk_"] ?? 0) + ${atkBonus}) + (b[0].values["atk"] ?? 0);
    const cr = Math.min(1, ${baseCritRate} + (b[0].values["critRate_"] ?? 0) + ${nosuCr});
    const cd = ${baseCritDmg} + (b[0].values["critDMG_"] ?? 0);
    const em = (b[0].values["eleMas"] ?? 0) + ${nosuEm};
    const dmg = atk * (1 + cr * cd) * (1 + em / 500 + ${nosuDmg} + er * ${erDmgScale}) + 10000 * ${instBonus};
    return [dmg, er]
  `
  const scales = [
    'enerRech_',
    'atk_',
    'atk',
    'critRate_',
    'critDMG_',
    'eleMas',
    ...erSets,
    'GladiatorsFinale',
    'ADayCarvedFromRisingWinds',
    'NightOfTheSkysUnveiling',
    'Instructor',
  ]
  const spec = {
    id: 'synthetic',
    source,
    nTerms: 1,
    mins: [minEr],
    scales,
    standard,
  }
  return {
    ...kqmProblem(spec),
    spec,
    paths: [['basic', 'enerRech_']],
    members: ['Bennett'],
  }
}

describe('KQM requirement-aware set screening', () => {
  it('ranks a non-ER BiS set ahead of +20% ER sets even when current rolls rely on 2pc ER', () => {
    const problem = syntheticProblem({ minEr: 1.41, standard: 'great' })
    // Current build wears SMS (20% ER) and only 4 ER rolls (~22% ER) -> 142% ER on SMS, 122% without it
    const current = {
      mains: {
        sands: 'atk_',
        goblet: 'atk_',
        circlet: 'critDMG_',
      } as KqmMains,
      rolls: { enerRech_: 4, critRate_: 10, critDMG_: 10, atk_: 6, eleMas: 6 },
      standard: 'great' as KqmStandard,
    }
    const candidates: KqmSets[] = [
      { SilkenMoonsSerenade: 4 },
      { EmblemOfSeveredFate: 4 },
      { CelestialGift: 4 },
      { PreludeOfTheKingfisherCanopy: 4 },
      { TheExile: 4 },
      { EmblemOfSeveredFate: 2, GladiatorsFinale: 2 },
      { EmblemOfSeveredFate: 2, SilkenMoonsSerenade: 2 },
      { NightOfTheSkysUnveiling: 4 },
      { ADayCarvedFromRisingWinds: 4 },
    ]
    // Raw fixed-roll scoreOf puts all 7 ER combos (deficit 0) ahead of NoSU (deficit > 0)
    const rawRanked = [...candidates].sort((a, b) =>
      compareScores(
        scoreOf(problem, kqmValues({ ...current, sets: a })),
        scoreOf(problem, kqmValues({ ...current, sets: b }))
      )
    )
    expect(rawRanked.slice(0, 6)).not.toContainEqual({
      NightOfTheSkysUnveiling: 4,
    })

    // Requirement-aware screener funds ER from substats and ranks NoSU #1 with deficit 0
    const screen = createProblemScreener(problem, current, SPACE_MAINS)
    const screened = candidates
      .map((sets) => ({ sets, score: screen(sets) }))
      .sort((a, b) => compareScores(a.score, b.score))
    expect(screened[0].sets).toEqual({ NightOfTheSkysUnveiling: 4 })
    expect(screened[0].score.deficit).toBeLessThanOrEqual(DEFICIT_TOL)
  })

  it('handles warm-up with empty rolls without letting ER sets crowd out damage sets', () => {
    const problem = syntheticProblem({ minEr: 1.41, standard: 'great' })
    const current = {
      mains: {
        sands: 'atk_',
        goblet: 'atk_',
        circlet: 'critRate_',
      } as KqmMains,
      rolls: {},
      standard: 'great' as KqmStandard,
    }
    const screen = createProblemScreener(problem, current, SPACE_MAINS)
    const nosu = screen({ NightOfTheSkysUnveiling: 4 })
    const sms = screen({ SilkenMoonsSerenade: 4 })
    expect(nosu.deficit).toBeLessThanOrEqual(DEFICIT_TOL)
    expect(sms.deficit).toBeLessThanOrEqual(DEFICIT_TOL)
    expect(nosu.total).toBeGreaterThan(sms.total)
  })

  it('uses ER sands when substats cannot cover ER, and preserves deficit when only 2pc+2pc ER suffices', () => {
    const current = {
      mains: {
        sands: 'atk_',
        goblet: 'atk_',
        circlet: 'critDMG_',
      } as KqmMains,
      rolls: { enerRech_: 4, critRate_: 10, critDMG_: 10, atk_: 6, eleMas: 6 },
      standard: 'great' as KqmStandard,
    }

    // At 220% ER, NoSU satisfies ER with an ER sands and still beats plain ER sets
    const midEr = syntheticProblem({ minEr: 2.2, standard: 'great' })
    const screenMid = createProblemScreener(midEr, current, SPACE_MAINS)
    expect(
      screenMid({ NightOfTheSkysUnveiling: 4 }).deficit
    ).toBeLessThanOrEqual(DEFICIT_TOL)
    expect(screenMid({ NightOfTheSkysUnveiling: 4 }).total).toBeGreaterThan(
      screenMid({ EmblemOfSeveredFate: 4 }).total
    )

    // At 300% ER on Great (4 non-sands pieces hold at most 21 ER rolls = 115.7% + 51.8% ER sands
    // + 100% base = 267.5%), 2pc+2pc ER (+40%) reaches 307.5% while 20% ER sets stay short
    const extremeEr = syntheticProblem({ minEr: 3.0, standard: 'great' })
    const screenExtreme = createProblemScreener(extremeEr, current, SPACE_MAINS)
    const doubleEr = screenExtreme({
      EmblemOfSeveredFate: 2,
      SilkenMoonsSerenade: 2,
    })
    const singleEr = screenExtreme({ EmblemOfSeveredFate: 4 })
    const noEr = screenExtreme({ NightOfTheSkysUnveiling: 4 })
    expect(doubleEr.deficit).toBeLessThanOrEqual(DEFICIT_TOL)
    expect(singleEr.deficit).toBeGreaterThan(DEFICIT_TOL)
    expect(noEr.deficit).toBeGreaterThan(singleEr.deficit)
  })

  it('prices freed ER rolls so 2pc ER still counts in twoPieceClasses when ER is already met', () => {
    const needsEr = syntheticProblem({ minEr: 1.41, standard: 'great' })
    const current = {
      mains: {
        sands: 'atk_',
        goblet: 'atk_',
        circlet: 'critDMG_',
      } as KqmMains,
      rolls: { enerRech_: 8, critRate_: 8, critDMG_: 10, atk_: 5, eleMas: 5 },
      standard: 'great' as KqmStandard,
    }
    const screen = createProblemScreener(needsEr, current, SPACE_MAINS)
    const classes = twoPieceClasses(
      ['EmblemOfSeveredFate', 'SilkenMoonsSerenade', 'GladiatorsFinale'],
      (k) => screen({ [k]: 2 }),
      screen({}),
      pref
    )
    const erClass = classes.find((c) => c.sets.includes('EmblemOfSeveredFate'))
    expect(erClass?.gains).toBe(true)
    expect(erClass?.sets).toEqual([
      'EmblemOfSeveredFate',
      'SilkenMoonsSerenade',
    ])

    // When no ER is needed (target 100%, 0 ER rolls), 2pc ER must not gain fake value
    const noErNeed = syntheticProblem({ minEr: 1.0, standard: 'great' })
    const screenZero = createProblemScreener(
      noErNeed,
      {
        ...current,
        rolls: { critRate_: 12, critDMG_: 12, atk_: 6, eleMas: 6 },
      },
      SPACE_MAINS
    )
    expect(screenZero({ EmblemOfSeveredFate: 2 }).total).toBeCloseTo(
      screenZero({}).total,
      6
    )
  })

  it('does not screen out 4-star Instructor on tight 5-star ER', () => {
    const problem = syntheticProblem({
      minEr: 1.41,
      standard: 'kqms',
      instructorTeamBonus: 0.35,
    })
    // KQMS 5★ build with 6 ER rolls + 2 fixed = 8 * 5.51% = 44.08% -> 144.08% ER on 5★,
    // but only 137% on 4★ Instructor (0.84 subScale) -> raw scoreOf gives deficit > 0
    const current = {
      mains: {
        sands: 'atk_',
        goblet: 'atk_',
        circlet: 'critDMG_',
      } as KqmMains,
      rolls: { enerRech_: 6, critRate_: 7, critDMG_: 7 },
      standard: 'kqms' as KqmStandard,
    }
    expect(
      scoreOf(problem, kqmValues({ ...current, sets: { Instructor: 4 } }))
        .deficit
    ).toBeGreaterThan(DEFICIT_TOL)

    const screen = createProblemScreener(problem, current, SPACE_MAINS)
    const inst = screen({ Instructor: 4 })
    const plain = screen({ ADayCarvedFromRisingWinds: 4 })
    expect(inst.deficit).toBeLessThanOrEqual(DEFICIT_TOL)
    expect(inst.total).toBeGreaterThan(plain.total)
  })

  it('rescues high-CR sets from 100% CRIT Rate overcap on CR-circlet builds', () => {
    // Base CR 32.6% (e.g. CR weapon) + CR circlet (31.1%) + 12 CR rolls (39.7%) = 103.4% CR
    const problem = syntheticProblem({
      minEr: 1.0,
      standard: 'great',
      baseCritRate: 0.326,
    })
    const current = {
      mains: {
        sands: 'atk_',
        goblet: 'atk_',
        circlet: 'critRate_',
      } as KqmMains,
      rolls: { critRate_: 12, critDMG_: 12, atk_: 6, eleMas: 6 },
      standard: 'great' as KqmStandard,
    }
    const screen = createProblemScreener(problem, current, SPACE_MAINS)
    const nosu = screen({ NightOfTheSkysUnveiling: 4 })
    const atkSet = screen({ ADayCarvedFromRisingWinds: 4 })
    expect(nosu.total).toBeGreaterThan(atkSet.total)
  })

  it('keeps fixed substats untouched for Custom own-rolls standards', () => {
    const own: KqmStandard = { subs: { critRate_: 10, critDMG_: 10 } }
    const problem = syntheticProblem({ minEr: 1.41, standard: own })
    const current = {
      mains: {
        sands: 'atk_',
        goblet: 'atk_',
        circlet: 'critDMG_',
      } as KqmMains,
      rolls: { critRate_: 10, critDMG_: 10 },
      standard: own,
    }
    // Without ER sands in spaceMains, fixed own rolls cannot invent ER substats
    const noErSandsMains = SPACE_MAINS.filter((m) => m.sands !== 'enerRech_')
    const screen = createProblemScreener(problem, current, noErSandsMains)
    expect(screen({ NightOfTheSkysUnveiling: 4 }).deficit).toBeGreaterThan(
      DEFICIT_TOL
    )
  })

  it('never degrades ER-scaling damage when excess ER is better kept', () => {
    // Huge ER damage multiplier (Emblem/Raiden-like): keeping excess ER beats trading it off
    const problem = syntheticProblem({
      minEr: 1.0,
      erDmgScale: 2.0,
      standard: 'great',
    })
    const current = {
      mains: {
        sands: 'atk_',
        goblet: 'atk_',
        circlet: 'critDMG_',
      } as KqmMains,
      rolls: { enerRech_: 10, critRate_: 10, critDMG_: 10, atk_: 6 },
      standard: 'great' as KqmStandard,
    }
    const screen = createProblemScreener(problem, current, SPACE_MAINS)
    const raw = scoreOf(
      problem,
      kqmValues({ ...current, sets: { EmblemOfSeveredFate: 4 } })
    )
    expect(screen({ EmblemOfSeveredFate: 4 }).total).toBeGreaterThanOrEqual(
      raw.total - 1e-6
    )
  })
})

describe('KQM all-sets Flins team regression', () => {
  it('picks Night of the Skys Unveiling for Flins and Silken Moons Serenade for Columbina with all sets allowed', async () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    const roster: CharacterKey[] = ['Flins', 'Ineffa', 'Columbina', 'Sucrose']
    const constellations: Partial<Record<CharacterKey, number>> = {
      Flins: 1,
      Ineffa: 0,
      Columbina: 0,
      Sucrose: 6,
    }
    for (const key of roster) {
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: constellations[key] ?? 0,
      })
    }
    const ids = roster.map((k) => database.teamChars.new(k))
    const teamId = database.teams.new({
      loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
    })
    const allowedWeapons: WeaponKey[] = [
      'CalamityQueller',
      'FracturedHalo',
      'SacrificialJade',
      'WanderingEvenstar',
    ]
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      kqm: {
        refinement5: 1,
        refinement4: 5,
        weaponList: 2,
        constellations,
        memberStandards: {
          Flins: 'great',
          Ineffa: 'great',
          Columbina: 'great',
        },
        energyRecharge: {
          Flins: 141,
          Ineffa: 105.3,
          Columbina: 131.9,
          Sucrose: 100,
        },
        excludedSets: [],
        excludedWeapons: allWeaponKeys.filter(
          (k) => !allowedWeapons.includes(k)
        ),
        excludedWeaponMembers: {
          FracturedHalo: ['Flins'],
        },
      },
    }
    const members = teamOptMembers(database, teamId)
    const replay = writtenKqmReplay({
      database,
      teamId,
      members,
      gender: 'F',
      names: members.map(({ characterKey }) => ({
        characterKey,
        name: characterKey,
      })),
      teamOpt,
      text: 'Ineffa E Q? -> Columbina E Q? -> Sucrose E D -> Flins E N1 E Q N4 D N3 E Q N4 D N3 E Q N3',
      opener: '',
      timing: { edits: {} },
      frameData: {},
    })
    const result = await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      replay,
    })
    expect(result).toBeTruthy()
    expect(result!.builds.Flins?.sets).toEqual({ NightOfTheSkysUnveiling: 4 })
    expect(result!.builds.Sucrose?.sets).toEqual({ ViridescentVenerer: 4 })
    const supportSets = [
      result!.builds.Columbina?.sets,
      result!.builds.Ineffa?.sets,
    ]
    expect(supportSets).toContainEqual({ SilkenMoonsSerenade: 4 })
    expect(result!.after.unmet).toEqual({})
  }, 180_000)
})
