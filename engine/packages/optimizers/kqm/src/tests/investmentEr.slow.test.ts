import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  defaultEnergyCalculator,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import {
  playedAttackStates,
  teamOptMembers,
  withAttackStates,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import {
  investmentEvaluator,
  investmentWorker,
  runInvestmentJob,
} from '../investment'
import { optimizeTeamKqm } from '../kqm'

function buildTeamDb(
  membersSpec: readonly [CharacterKey, WeaponKey][],
  rotationText: string,
  names: { characterKey: CharacterKey; name: string }[],
  kqmOverrides?: Partial<NonNullable<TeamOpt['kqm']>>
) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const loadoutData: LoadoutDatum[] = []
  for (const [key, weapon] of membersSpec) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 10, skill: 10, burst: 10 },
      constellation: 0,
    })
    database.weapons.new({
      key: weapon,
      level: 90,
      ascension: 6,
      refinement: 5,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
    const tcId = database.teamChars.new(key)
    loadoutData.push({ teamCharId: tcId } as LoadoutDatum)
  }
  const teamId = database.teams.new({
    name: 'ER Investment Test Team',
    loadoutData,
  })
  const keys = membersSpec.map(([k]) => k)
  const members = teamOptMembers(database, teamId)
  const rotation = {
    names,
    text: rotationText,
    opener: '',
    timing: { edits: {} },
    frameData: {},
  }
  const baseCalc = defaultEnergyCalculator(
    keys,
    20,
    keys[0],
    Object.fromEntries(keys.map((k) => [k, 0]))
  )
  const teamOpt: TeamOpt = {
    ...initTeamOpt(),
    kqm: {
      refinement5: 1,
      refinement4: 5,
      talents: 10,
      constellations: Object.fromEntries(keys.map((k) => [k, 0])),
      energySource: 'calculator',
      energyCalculator: baseCalc,
      ...kqmOverrides,
    },
  }
  const replay = writtenKqmReplay({
    database,
    teamId,
    members,
    gender: 'F',
    names,
    teamOpt,
    text: rotationText,
    opener: '',
    timing: { edits: {} },
    frameData: {},
  })!
  // Pre-fill calculator from baseline rotation just like the UI does before running KQM
  const initPlayed = replay({
    constellations: teamOpt.kqm!.constellations!,
    gear: {},
    overrides: {},
  })
  teamOpt.kqm!.energyCalculator = {
    ...withRotationEnergy(baseCalc, keys, initPlayed.energy),
    rotationTime: initPlayed.rotationTime ?? 20,
  }
  return { database, teamId, teamOpt, members, rotation, replay }
}

const erScoreOf = (b: {
  mains: { sands: string }
  rolls: Partial<Record<string, number>>
}) => (b.mains.sands === 'enerRech_' ? 10 : 0) + (b.rolls['enerRech_'] ?? 0)

describe('Investment comparison ER accuracy (R1 & constellations)', () => {
  it('keeps the Diluc C1 fight condition on raw replay hits in summaries and full evaluations', async () => {
    const { database, teamId, teamOpt, rotation, replay } = buildTeamDb(
      [['Diluc', 'PrototypeArchaic']],
      'Diluc E N2 E N2 E Q N3',
      [{ characterKey: 'Diluc', name: 'Diluc' }],
      {
        energySource: 'manual',
        lockedWeapons: { Diluc: [{ key: 'PrototypeArchaic' }] },
      }
    )
    const base = await optimizeTeamKqm({
      database,
      teamId,
      teamOpt,
      gender: 'F',
      replay,
      inline: true,
      skipRankings: true,
      maxRounds: 1,
    })
    const played = base!.played!
    const conditioned = {
      ...played,
      attacks: withAttackStates(played.attacks, [
        { owner: 'Diluc', path: ['Diluc', 'DilucC1'], value: 'on' },
      ]),
    }
    const install = investmentWorker(database)
    const input = {
      mode: 'kqm' as const,
      teamId,
      gender: 'F' as const,
      setup: teamOpt,
      from: base!.builds,
      played: conditioned,
      attackStates: playedAttackStates(conditioned),
      cons: {},
      rotation,
    }
    const evaluate = install(input)
    const cons = { Diluc: 1 }
    const cold = await evaluate({ cons })
    expect(cold!.team / cold!.seconds!).toBeCloseTo(9739.87, 2)
    for (const summaryOnly of [true, false]) {
      const warm = await install(input)({ cons, summaryOnly })
      expect(warm?.team).toBeCloseTo(cold!.team, 6)
      expect(warm?.seconds).toBe(cold?.seconds)
    }
    const unconditioned = await install({
      ...input,
      played,
      attackStates: undefined,
    })({ cons })
    expect(unconditioned!.team / unconditioned!.seconds!).toBeCloseTo(
      9047.52,
      2
    )
  })

  it('checks an unchanged teammate against a manual ER target even in summary mode', async () => {
    const { database, teamId, teamOpt, rotation, replay } = buildTeamDb(
      [
        ['Yelan', 'FavoniusWarbow'],
        ['Xingqiu', 'FavoniusSword'],
        ['KaedeharaKazuha', 'SapwoodBlade'],
      ],
      'Xingqiu E Q -> Yelan E Q -> Kazuha tE P Q -> Yelan N4 -> Kazuha tE P -> Yelan N4',
      [
        { characterKey: 'Yelan', name: 'Yelan' },
        { characterKey: 'Xingqiu', name: 'Xingqiu' },
        { characterKey: 'KaedeharaKazuha', name: 'Kazuha' },
      ],
      {
        constellations: { Yelan: 0, Xingqiu: 6, KaedeharaKazuha: 0 },
        energySource: 'manual',
        energyRecharge: { Yelan: 100, Xingqiu: 100, KaedeharaKazuha: 300 },
        lockedWeapons: {
          Yelan: [{ key: 'FavoniusWarbow' }],
          Xingqiu: [{ key: 'FavoniusSword' }],
          KaedeharaKazuha: [{ key: 'SapwoodBlade' }],
        },
      }
    )
    const base = await optimizeTeamKqm({
      database,
      teamId,
      teamOpt,
      gender: 'F',
      replay,
      inline: true,
      skipRankings: true,
      maxRounds: 1,
    })
    expect(base!.energyRecharge.KaedeharaKazuha!.value).toBeLessThan(300)
    const evaluate = investmentEvaluator(database, {
      mode: 'kqm',
      teamId,
      gender: 'F',
      setup: teamOpt,
      from: base!.builds,
      played: base!.played,
      baseEr: { Yelan: 100, Xingqiu: 100, KaedeharaKazuha: 300 },
      cons: {},
      rotation,
    })
    const cons = { Yelan: 1 }
    const summary = await evaluate({ cons })
    const full = await evaluate({ cons, summaryOnly: false })
    expect(full?.unmet).toBe(true)
    expect(summary?.unmet).toBe(true)
    expect(summary?.team).toBeCloseTo(full!.team, 6)
  })

  it('applies Furina C4 flat energy in KQM ER calculator and refits her artifacts for higher DPS', async () => {
    // Non-ER weapon (Harbinger of Dawn) forces Furina to invest ER sands/rolls at C3 (~162% ER);
    // C4 grants 4 flat energy / 5s (no direct damage multiplier!) -> drops ER need & raises DPS!
    const { database, teamId, teamOpt, rotation, replay } = buildTeamDb(
      [
        ['Furina', 'HarbingerOfDawn'],
        ['KaedeharaKazuha', 'IronSting'],
        ['Bennett', 'SapwoodBlade'],
      ],
      'Furina E Q -> Bennett E Q -> Kazuha tE P Q -> Bennett E N2',
      [
        { characterKey: 'Furina', name: 'Furina' },
        { characterKey: 'KaedeharaKazuha', name: 'Kazuha' },
        { characterKey: 'Bennett', name: 'Bennett' },
      ],
      {
        constellations: { Furina: 0, KaedeharaKazuha: 0, Bennett: 6 },
        lockedWeapons: {
          Furina: [{ key: 'HarbingerOfDawn' }],
          KaedeharaKazuha: [{ key: 'IronSting' }],
          Bennett: [{ key: 'SapwoodBlade' }],
        },
      }
    )

    const base = await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      replay,
      skipRankings: true,
      maxRounds: 1,
      inline: true,
    })
    expect(base).toBeTruthy()
    const baseEr = Object.fromEntries(
      Object.entries(base!.energyRecharge).flatMap(([ck, er]) =>
        er ? [[ck, er.minimum]] : []
      )
    )

    // Compare C3 vs C4: Furina C4 ONLY adds flat Energy (no direct damage multiplier!),
    // so C4 > C3 strictly proves the ER calculator received Furina C4's flat energy and refitted her build.
    const c3 = await runInvestmentJob(database, {
      mode: 'kqm',
      teamId,
      gender: 'F',
      setup: teamOpt,
      from: base!.builds,
      played: base!.played,
      attackStates: playedAttackStates(base!.played),
      cons: { Furina: 3 },
      rotation,
      baseEr,
      summaryOnly: true,
    })
    const c4 = await runInvestmentJob(database, {
      mode: 'kqm',
      teamId,
      gender: 'F',
      setup: teamOpt,
      from: base!.builds,
      played: base!.played,
      attackStates: playedAttackStates(base!.played),
      cons: { Furina: 4 },
      rotation,
      baseEr,
      summaryOnly: true,
    })
    expect(c3).toBeTruthy()
    expect(c4).toBeTruthy()
    expect(c4!.team).toBeGreaterThan(c3!.team * 1.03)
    expect(erScoreOf(c4!.builds.Furina!)).toBeLessThan(
      erScoreOf(c3!.builds.Furina!)
    )
  }, 60_000)

  it('names the member who is short, not the upgraded one, in a summary', async () => {
    // Baizhu bursts first with one Skill a rotation and no Energy weapon: no build reaches his ER.
    const names = [
      { characterKey: 'RaidenShogun', name: 'Raiden' },
      { characterKey: 'KaedeharaKazuha', name: 'Kazuha' },
      { characterKey: 'YaeMiko', name: 'Yae' },
      { characterKey: 'Baizhu', name: 'Baizhu' },
    ] satisfies { characterKey: CharacterKey; name: string }[]
    const weapons = [
      ['RaidenShogun', 'TheCatch'],
      ['KaedeharaKazuha', 'FavoniusSword'],
      ['YaeMiko', 'KagurasVerity'],
      ['Baizhu', 'ThrillingTalesOfDragonSlayers'],
    ] satisfies [CharacterKey, WeaponKey][]
    const { database, teamId, teamOpt, rotation, replay } = buildTeamDb(
      weapons,
      'Raiden E -> Baizhu Q -> Yae E E E -> Kazuha tE P Q -> Yae Q E E E -> Baizhu E -> Raiden Q N3C N3C N3C N1C',
      names,
      {
        constellations: { YaeMiko: 3 },
        lockedWeapons: Object.fromEntries(
          weapons.map(([ck, key]) => [ck, [{ key }]])
        ),
      }
    )
    const base = await optimizeTeamKqm({
      database,
      teamId,
      teamOpt,
      gender: 'F',
      replay,
      inline: true,
      skipRankings: true,
    })
    const { value, minimum } = base!.energyRecharge.Baizhu!
    expect(value).toBeLessThan(minimum)
    const evaluate = investmentEvaluator(database, {
      mode: 'kqm',
      teamId,
      gender: 'F',
      setup: teamOpt,
      from: base!.builds,
      played: base!.played,
      attackStates: playedAttackStates(base!.played),
      baseEr: Object.fromEntries(
        Object.entries(base!.energyRecharge).map(([ck, er]) => [ck, er.minimum])
      ),
      cons: {},
      rotation,
    })
    const cons = { YaeMiko: 4 }
    const summary = await evaluate({ cons, summaryOnly: true })
    const full = await evaluate({ cons, summaryOnly: false })
    expect(full!.unmetMembers).toEqual(['Baizhu'])
    expect(summary!.unmetMembers).toEqual(['Baizhu'])
    expect(summary!.team).toBeGreaterThan(base!.after.total * 1.05)
    const own = await evaluate({
      cons: {},
      signatures: { Baizhu: 1 },
      summaryOnly: true,
    })
    expect(own!.unmet).toBe(false)
  }, 60_000)

  it('refits teammates when dropping Favonius for R1 raises their ER requirements', async () => {
    // Double Hydro + Kazuha (20s rotation): Xingqiu holds Favonius Sword so both Yelan and Kazuha
    // have reachable ER after Yelan drops Favonius Warbow for R1 Aqua Simulacra; Kazuha's ER jumps
    // -> Kazuha is automatically refitted to cover the lost Favonius particles and stays feasible!
    const { database, teamId, teamOpt, rotation, replay } = buildTeamDb(
      [
        ['Yelan', 'FavoniusWarbow'],
        ['Xingqiu', 'FavoniusSword'],
        ['KaedeharaKazuha', 'SapwoodBlade'],
      ],
      'Xingqiu E Q -> Yelan E Q -> Kazuha tE P Q -> Yelan N4 -> Kazuha tE P -> Yelan N4',
      [
        { characterKey: 'Yelan', name: 'Yelan' },
        { characterKey: 'Xingqiu', name: 'Xingqiu' },
        { characterKey: 'KaedeharaKazuha', name: 'Kazuha' },
      ],
      {
        constellations: { Yelan: 0, Xingqiu: 6, KaedeharaKazuha: 0 },
        lockedWeapons: {
          Yelan: [{ key: 'FavoniusWarbow' }],
          Xingqiu: [{ key: 'FavoniusSword' }],
          KaedeharaKazuha: [{ key: 'SapwoodBlade' }],
        },
      }
    )

    const base = await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      replay,
      skipRankings: true,
      maxRounds: 1,
      inline: true,
    })
    expect(base).toBeTruthy()
    const baseEr = Object.fromEntries(
      Object.entries(base!.energyRecharge).flatMap(([ck, er]) =>
        er ? [[ck, er.minimum]] : []
      )
    )
    const baseKazuhaBuild = base!.builds.KaedeharaKazuha!

    // Upgrade Yelan from Favonius Warbow -> R1 Aqua Simulacra
    const yelanR1 = await runInvestmentJob(database, {
      mode: 'kqm',
      teamId,
      gender: 'F',
      setup: teamOpt,
      from: base!.builds,
      played: base!.played,
      attackStates: playedAttackStates(base!.played),
      cons: {},
      signatures: { Yelan: 1 },
      rotation,
      baseEr,
      summaryOnly: true,
    })
    expect(yelanR1).toBeTruthy()
    // Kazuha's build was automatically refitted to cover the lost Favonius particles
    expect(erScoreOf(yelanR1!.builds.KaedeharaKazuha!)).toBeGreaterThan(
      erScoreOf(baseKazuhaBuild)
    )
    // And with teammates refitted, the whole team meets its ER target (not left unmet)!
    expect(yelanR1!.unmet).toBe(false)
  }, 60_000)

  it('refits Electro teammates when Xilonen C2 restores 25 flat Electro Energy', async () => {
    // Yae Miko + Fischl + Bennett + Xilonen (2+ PHEC teammates puts Xilonen in sampler mode):
    // Yae sits at ~155% ER at Xilonen C0; Xilonen C2 grants +25 flat Energy to Electro teammates
    // -> Yae's ER drops and her non-raised KQM build is automatically refitted into ATK/Crit!
    const { database, teamId, teamOpt, rotation, replay } = buildTeamDb(
      [
        ['YaeMiko', 'TheWidsith'],
        ['Fischl', 'TheStringless'],
        ['Bennett', 'SapwoodBlade'],
        ['Xilonen', 'FluteOfEzpitzal'],
      ],
      'YaeMiko E E E -> Fischl E -> Xilonen E N2 -> Bennett E Q -> YaeMiko Q E E E N3 N3',
      [
        { characterKey: 'YaeMiko', name: 'YaeMiko' },
        { characterKey: 'Fischl', name: 'Fischl' },
        { characterKey: 'Bennett', name: 'Bennett' },
        { characterKey: 'Xilonen', name: 'Xilonen' },
      ],
      {
        constellations: { YaeMiko: 0, Fischl: 6, Bennett: 6, Xilonen: 0 },
        lockedWeapons: {
          YaeMiko: [{ key: 'TheWidsith' }],
          Fischl: [{ key: 'TheStringless' }],
          Bennett: [{ key: 'SapwoodBlade' }],
          Xilonen: [{ key: 'FluteOfEzpitzal' }],
        },
      }
    )

    const base = await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      replay,
      skipRankings: true,
      maxRounds: 1,
      inline: true,
    })
    expect(base).toBeTruthy()
    const baseEr = Object.fromEntries(
      Object.entries(base!.energyRecharge).flatMap(([ck, er]) =>
        er ? [[ck, er.minimum]] : []
      )
    )
    const baseYaeEr = erScoreOf(base!.builds.YaeMiko!)

    const xiloC2 = await runInvestmentJob(database, {
      mode: 'kqm',
      teamId,
      gender: 'F',
      setup: teamOpt,
      from: base!.builds,
      played: base!.played,
      attackStates: playedAttackStates(base!.played),
      cons: { Xilonen: 2 },
      rotation,
      baseEr,
      summaryOnly: true,
    })
    expect(xiloC2).toBeTruthy()
    // Non-raised Yae Miko was automatically refitted to drop ER rolls/sands!
    expect(erScoreOf(xiloC2!.builds.YaeMiko!)).toBeLessThan(baseYaeEr)
    expect(xiloC2!.team).toBeGreaterThan(base!.after.total)
  }, 60_000)

  it('refits builds when a conditional alt rotation adds extra Skill casts (Yelan C1 E E Q)', async () => {
    const { database, teamId, teamOpt, rotation, replay } = buildTeamDb(
      [
        ['Yelan', 'Slingshot'],
        ['Xingqiu', 'SacrificialSword'],
        ['KaedeharaKazuha', 'IronSting'],
      ],
      'Xingqiu E Q -> Yelan E Q -> Kazuha tE P Q -> Yelan N4 -> Kazuha tE P -> Yelan N4',
      [
        { characterKey: 'Yelan', name: 'Yelan' },
        { characterKey: 'Xingqiu', name: 'Xingqiu' },
        { characterKey: 'KaedeharaKazuha', name: 'Kazuha' },
      ],
      {
        constellations: { Yelan: 0, Xingqiu: 6, KaedeharaKazuha: 0 },
        lockedWeapons: {
          Yelan: [{ key: 'Slingshot' }],
          Xingqiu: [{ key: 'SacrificialSword' }],
          KaedeharaKazuha: [{ key: 'IronSting' }],
        },
      }
    )

    const base = await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      replay,
      skipRankings: true,
      maxRounds: 1,
      inline: true,
    })
    expect(base).toBeTruthy()
    const baseEr = Object.fromEntries(
      Object.entries(base!.energyRecharge).flatMap(([ck, er]) =>
        er ? [[ck, er.minimum]] : []
      )
    )

    const c1Alt = await runInvestmentJob(database, {
      mode: 'kqm',
      teamId,
      gender: 'F',
      setup: teamOpt,
      from: base!.builds,
      played: base!.played,
      attackStates: playedAttackStates(base!.played),
      cons: { Yelan: 1 },
      rotation,
      text: 'Xingqiu E Q -> Yelan E Q -> Kazuha tE P Q -> Yelan E N4 -> Kazuha tE P -> Yelan N4',
      baseEr,
      summaryOnly: true,
    })
    expect(c1Alt).toBeTruthy()
    expect(erScoreOf(c1Alt!.builds.Yelan!)).toBeLessThan(
      erScoreOf(base!.builds.Yelan!)
    )
    expect(c1Alt!.team).toBeGreaterThan(base!.after.total)
  }, 60_000)

  it('flags ER unmet in Inventory mode when swapping off an ER weapon drops below ER filter', async () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    database.chars.set('Furina', {
      key: 'Furina',
      level: 90,
      ascension: 6,
      talent: { auto: 10, skill: 10, burst: 10 },
      constellation: 0,
    })
    const favId = database.weapons.new({
      key: 'FavoniusSword',
      level: 90,
      ascension: 6,
      refinement: 5,
      location: 'Furina',
      lock: false,
    })
    const tcId = database.teamChars.new('Furina')
    const teamChar = database.teamChars.get(tcId)!
    // Require 150% ER (Favonius Sword gives 61.3% -> 161.3% meets; R1 Splendor gives 0% -> 100% unmet!)
    database.optConfigs.set(teamChar.optConfigId, {
      statFilters: {
        [JSON.stringify(['basic', 'enerRech_'])]: [
          { value: 150, disabled: false },
        ],
      },
    })
    const teamId = database.teams.new({
      name: 'Inv ER Test',
      loadoutData: [{ teamCharId: tcId } as LoadoutDatum],
    })
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      attacks: {
        Furina: [
          { path: ['skill', 'crabalettaDmg'], hits: 4, hitMode: 'avgHit' },
        ],
      },
    }

    const baseInv = await runInvestmentJob(database, {
      mode: 'inventory',
      teamId,
      gender: 'F',
      teamOpt,
      result: { builds: {}, weapons: { Furina: favId } },
      cons: {},
    })
    const sigInv = await runInvestmentJob(database, {
      mode: 'inventory',
      teamId,
      gender: 'F',
      teamOpt,
      result: { builds: {}, weapons: { Furina: favId } },
      cons: {},
      signatures: { Furina: 1 },
    })
    expect(baseInv).toBeTruthy()
    expect(sigInv).toBeTruthy()
    expect(baseInv!.unmet).toBe(false)
    expect(sigInv!.unmet).toBe(true)
    // (and who misses it, for the comparison to name)
    expect(baseInv!.unmetMembers).toBeUndefined()
    expect(sigInv!.unmetMembers).toEqual(['Furina'])
  })
})
