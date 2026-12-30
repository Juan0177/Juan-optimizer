import type { CharacterKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOptKqm } from '@genshin-optimizer/gi/db'
import { kqmRollCaps } from '@genshin-optimizer/gi/solver'
import { getWeaponStat } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { kqmSets } from '../kqmArtifacts'
import {
  kqmConstellation,
  kqmMemberConstellation,
  kqmMemberLevel,
  kqmMemberStandard,
  kqmResultStandardChanged,
  kqmTalentLevel,
} from '../kqmSettings'
import { kqmTeamOverrides } from '../kqmTeam'
import type { KqmBuild } from '../kqmTypes'
import { KQM_THREE_STARS, kqmWeaponSource } from '../kqmWeaponSources'
import {
  kqmDefaultExcludedWeapons,
  kqmExcludedWeapons,
  kqmRefinement,
  kqmWeaponGroup,
  kqmWeapons,
} from '../kqmWeapons'
import { ayaka, baselineEr, run, setup, shenhe } from './kqmTestTeam'

/** Without the last digits: a sum has others in another order */
const rounded = (value: unknown) =>
  JSON.parse(
    JSON.stringify(value, (_, own) =>
      typeof own === 'number' ? Number(own.toPrecision(12)) : own
    )
  )

describe('KQM Standards builds (slow)', () => {
  it('standards set per member: each member’s builds and rankings are its own standard’s', async () => {
    const { database, teamId, teamOpt } = setup()
    const kqm = {
      ...teamOpt.kqm!,
      standard: 'great' as const,
      memberStandards: { [ayaka]: 'top' as const },
    }
    expect(kqmMemberStandard(ayaka, kqm)).toBe('top')
    expect(kqmMemberStandard(shenhe, kqm)).toBe('great')
    expect(kqmMemberStandard(shenhe, teamOpt.kqm)).toBe('kqms')
    const result = (await run(database, teamId, { ...teamOpt, kqm }))!
    const placed = (b: KqmBuild) =>
      Object.values(b.rolls).reduce((a, n) => a + (n ?? 0), 0)
    for (const [ck, standard] of [
      [ayaka, 'top'],
      [shenhe, 'great'],
    ] as const) {
      const b = result.builds[ck]!
      expect(b.standard).toBe(standard)
      expect(b.layout).toHaveLength(5)
      // (no 4★ sets here: 9 rolls a piece, never more than 45 on the set)
      expect(placed(b)).toBeCloseTo(45, 6)
      const caps = kqmRollCaps(b.mains, standard)
      for (const [k, n] of Object.entries(b.rolls) as [SubstatKey, number][])
        expect(n).toBeLessThanOrEqual(caps[k] + 1e-9)
      for (const o of result.rankings[ck]!.sets) {
        expect(o.standard).toBe(standard)
        expect(placed(o)).toBeLessThanOrEqual(45 + 1e-9)
      }
    }
    expect(kqmResultStandardChanged(result, kqm)).toBe(false)
    expect(kqmResultStandardChanged(result, teamOpt.kqm)).toBe(true)
    // (a run from before the tiers' current model: out of date, whatever its standards)
    expect(result.tiers).toBeGreaterThanOrEqual(2)
    expect(kqmResultStandardChanged({ ...result, tiers: undefined }, kqm)).toBe(
      true
    )
    // (model 3 re-split Good and Great only: Shenhe's Great is out of date, Ayaka's Top is not)
    expect(kqmResultStandardChanged({ ...result, tiers: 2 }, kqm)).toBe(true)
    expect(
      kqmResultStandardChanged({ ...result, tiers: 2, optimized: [ayaka] }, kqm)
    ).toBe(false)
    // (a better standard on one member: more damage than the team's Great for both)
    const even = (await run(database, teamId, {
      ...teamOpt,
      kqm: { ...teamOpt.kqm!, standard: 'great' },
    }))!
    expect(result.after.total).toBeGreaterThan(even.after.total)
  }, 300_000)
  it('uses only free weapons by default (4★, the four 3★ and the free 5★ Exaiphanes Blade), at their source’s refinement', async () => {
    const { database, teamId, teamOpt } = setup()
    const result = (await run(database, teamId, teamOpt))!
    for (const ck of [ayaka, shenhe])
      for (const w of [
        result.builds[ck]!.weapon,
        ...result.rankings[ck]!.weapons.map((o) => o.weapon),
      ]) {
        expect(getWeaponStat(w.key)?.rarity).toBe(
          w.key === 'ExaiphanesBlade'
            ? 5
            : KQM_THREE_STARS.includes(w.key)
              ? 3
              : 4
        )
        const source = kqmWeaponSource(w.key)
        expect(['gacha', 'starglitter']).not.toContain(source)
        expect(w.refinement).toBe(
          source === 'bp' || source === 'quest' || source === 'console' ? 1 : 5
        )
      }
    // the table: some known weapons
    expect(kqmWeaponSource('PrototypeRancour')).toBe('craft')
    expect(kqmWeaponSource('TheBlackSword')).toBe('bp')
    expect(kqmWeaponSource('FavoniusSword')).toBe('standard')
    expect(kqmWeaponSource('TheAlleyFlash')).toBe('gacha')
    expect(kqmWeaponSource('BlackcliffLongsword')).toBe('starglitter')
    // the standard wish pool's 4★ (any banner): in by default, at R5; event-wish-only ones out
    expect(kqmRefinement('SacrificialFragments')).toBe(5)
    expect(kqmDefaultExcludedWeapons()).not.toContain('SacrificialFragments')
    expect(kqmWeapons(ayaka).map((w) => w.key)).toContain('SacrificialSword')
    expect(kqmDefaultExcludedWeapons()).toContain('TheAlleyFlash')
    expect(kqmDefaultExcludedWeapons()).toContain('BlackcliffLongsword')
    // (a free copy from a world quest: a reward, R1)
    expect(kqmWeaponSource('MoonweaversDawn')).toBe('quest')
    // a list saved before the standard wish pool was its own: those are on again; one saved
    // since keeps them as it has them
    expect(
      kqmExcludedWeapons({
        refinement5: 1,
        refinement4: 5,
        excludedWeapons: [
          'SacrificialSword',
          'TheAlleyFlash',
          'MoonweaversDawn',
        ],
      })
    ).toEqual(new Set(['TheAlleyFlash']))
    expect(
      kqmExcludedWeapons({
        refinement5: 1,
        refinement4: 5,
        excludedWeapons: ['SacrificialSword', 'TheAlleyFlash'],
        weaponList: 2,
      })
    ).toEqual(new Set(['SacrificialSword', 'TheAlleyFlash']))
    expect(kqmWeaponSource('TheCatch')).toBe('fishing')
    expect(kqmRefinement('TheBlackSword')).toBe(1)
    expect(kqmRefinement('PrototypeRancour')).toBe(5)
    // the only 3★: Harbinger of Dawn, Slingshot, Thrilling Tales of Dragon Slayers, Black Tassel, in at R5
    for (const [character, weapon] of [
      ['Bennett', 'HarbingerOfDawn'],
      ['Fischl', 'Slingshot'],
      ['Sucrose', 'ThrillingTalesOfDragonSlayers'],
      ['Chevreuse', 'BlackTassel'],
    ] as const) {
      const offered = kqmWeapons(character)
      expect(offered.find((w) => w.key === weapon)?.refinement).toBe(5)
      expect(kqmDefaultExcludedWeapons()).not.toContain(weapon)
      expect(
        offered
          .filter((w) => getWeaponStat(w.key)?.rarity === 3)
          .map((w) => w.key)
      ).toEqual([weapon])
    }
    // the free 5★: in by default (a sword user gets it), at R1
    expect(kqmWeaponSource('ExaiphanesBlade')).toBe('quest')
    expect(kqmRefinement('ExaiphanesBlade')).toBe(1)
    expect(kqmDefaultExcludedWeapons()).not.toContain('ExaiphanesBlade')
    expect(kqmWeapons(ayaka).map((w) => w.key)).toContain('ExaiphanesBlade')
    expect(kqmDefaultExcludedWeapons()).toContain('MistsplitterReforged')
    // the standard banner's 5★: their own group, off by default, at its setting (R1)
    expect(kqmWeaponSource('SkywardBlade')).toBe('standard')
    expect(kqmWeaponGroup('SkywardBlade')).toBe('standard5')
    expect(kqmDefaultExcludedWeapons()).toContain('SkywardBlade')
    expect(kqmRefinement('SkywardBlade')).toBe(1)
    expect(
      kqmRefinement('SkywardBlade', {
        refinement5: 1,
        refinement4: 5,
        refinementStandard5: 2,
      })
    ).toBe(2)
    // (an old list had them off with the wish 5★: they stay off)
    expect(
      kqmExcludedWeapons({
        refinement5: 1,
        refinement4: 5,
        excludedWeapons: ['SkywardBlade'],
      })
    ).toEqual(new Set(['SkywardBlade']))
    // the groups turned on and off together, and their refinement settings
    expect(kqmWeaponGroup('TheBlackSword')).toBe('bp')
    // (the standard wish pool's 4★: a group of their own, on by default at R5)
    expect(kqmWeaponGroup('FavoniusSword')).toBe('standard4')
    expect(kqmDefaultExcludedWeapons()).not.toContain('FavoniusSword')
    expect(
      kqmRefinement('FavoniusSword', {
        refinement5: 1,
        refinement4: 5,
        refinementStandard4: 1,
      })
    ).toBe(1)
    expect(kqmWeaponGroup('TheAlleyFlash')).toBe('wish4')
    expect(kqmWeaponGroup('BlackcliffLongsword')).toBe('wish4')
    expect(kqmWeaponGroup('MistsplitterReforged')).toBe('wish5')
    expect(kqmWeaponGroup('ExaiphanesBlade')).toBeUndefined()
    expect(kqmWeaponGroup('PrototypeRancour')).toBeUndefined()
    expect(
      kqmRefinement('TheBlackSword', {
        refinement5: 1,
        refinement4: 5,
        refinementBp: 3,
      })
    ).toBe(3)
    expect(
      kqmRefinement('TheAlleyFlash', { refinement5: 1, refinement4: 3 })
    ).toBe(3)
    // (the standard wish pool's: R5 whatever the event-wish setting)
    expect(
      kqmRefinement('FavoniusSword', { refinement5: 1, refinement4: 3 })
    ).toBe(5)
    expect(
      kqmRefinement('TheBlackSword', {
        refinement5: 1,
        refinement4: 5,
        refinements: { TheBlackSword: 4 },
      })
    ).toBe(4)
    // 5★ allowed again, and Blizzard Strayer left out
    const all = (await run(database, teamId, {
      ...teamOpt,
      kqm: {
        talents: 10,
        energyRecharge: { ...baselineEr },
        refinement5: 1,
        refinement4: 5,
        excludedWeapons: [],
        excludedSets: ['BlizzardStrayer'],
      },
    }))!
    expect(
      all.rankings[ayaka]!.weapons.some(
        (o) => getWeaponStat(o.weapon.key)?.rarity === 5
      )
    ).toBe(true)
    for (const ck of [ayaka, shenhe])
      for (const o of all.rankings[ck]!.sets)
        expect(o.sets['BlizzardStrayer']).toBeUndefined()
  }, 300_000)
  it('counts a member’s effects as KQM mode sets them, over the rules', async () => {
    const { database, teamId, teamOpt } = setup()
    const first = (await run(database, teamId, teamOpt))!
    const assumed = first.assumed[ayaka] ?? []
    expect(assumed.length).toBeGreaterThan(0)
    // every effect counted by rule for her, turned off in KQM mode
    const passives: Record<string, Record<string, string>> = {}
    for (const { path } of assumed)
      (passives[path[0]] ??= {})[path[path.length - 1]] = ''
    const second = (await run(database, teamId, {
      ...teamOpt,
      kqm: {
        talents: 10,
        energyRecharge: { ...baselineEr },
        refinement5: 1,
        refinement4: 5,
        passives: { [ayaka]: passives },
      },
    }))!
    for (const { path } of second.assumed[ayaka] ?? [])
      expect(passives[path[0]]?.[path[path.length - 1]]).toBeUndefined()
  }, 300_000)
  it("builds for the team's enemy: its level and RES", async () => {
    const { database, teamId, teamOpt } = setup()
    const base = (await run(database, teamId, teamOpt))!.after.total
    // Cryo RES 10% -> 70% (the team deals Cryo DMG; Shenhe's burst shreds 15% at KQM's talent
    // 10): from -5% (halved: x1.025) to 55% (x0.45), the same builds
    database.teams.set(teamId, (team) => {
      team.enemyOverride.cryo_enemyRes_ = 70
    })
    const resisted = (await run(database, teamId, teamOpt))!.after.total
    expect(resisted / base).toBeCloseTo(0.45 / 1.025, 6)
    database.teams.set(teamId, (team) => {
      team.enemyOverride.enemyLevel = 110
    })
    expect((await run(database, teamId, teamOpt))!.after.total).toBeLessThan(
      resisted
    )
  }, 300_000)
  it('builds at 10/10/10 talents by default (KQM Standards), 9/9/9 when chosen', async () => {
    const { database, teamId, teamOpt } = setup()
    const { talents: _, ...standard } = teamOpt.kqm!
    const nine = (await run(database, teamId, {
      ...teamOpt,
      kqm: { ...standard, talents: 9 },
    }))!
    const ten = (await run(database, teamId, { ...teamOpt, kqm: standard }))!
    expect(kqmTalentLevel({ ...standard, talents: undefined })).toBe(10)
    expect(ten.after.total).toBeGreaterThan(nine.after.total * 1.03)
    // per member too: talents are every member's
    for (const k of [ayaka, shenhe])
      expect(ten.after.members[k]!).toBeGreaterThan(nine.after.members[k]!)
  }, 300_000)
  it('builds a member at level 95 or 100 where one is set, the others and the saved characters as they are', async () => {
    const { database, teamId, teamOpt } = setup()
    const snapshot = JSON.stringify(database.chars.values)
    const at = (levels?: TeamOptKqm['levels']) =>
      run(database, teamId, { ...teamOpt, kqm: { ...teamOpt.kqm!, levels } })
    const base = (await at())!
    const [at95, at100, others] = [
      (await at({ [ayaka]: 95 }))!,
      (await at({ [ayaka]: 100 }))!,
      (await at({ [shenhe]: 100 }))!,
    ]
    expect(at95.after.members[ayaka]!).toBeGreaterThan(
      base.after.members[ayaka]!
    )
    expect(at100.after.members[ayaka]!).toBeGreaterThan(
      at95.after.members[ayaka]!
    )
    expect(others.after.members[shenhe]!).toBeGreaterThan(
      base.after.members[shenhe]!
    )
    // (what the page counts its builds with is what the run found them with)
    const levelIn = (levels?: TeamOptKqm['levels']) =>
      kqmTeamOverrides(
        database,
        teamId,
        { ...teamOpt, kqm: { ...teamOpt.kqm!, levels } },
        base
      ).characters
    expect(levelIn({ [ayaka]: 100 })?.[ayaka]?.level).toBe(100)
    expect(levelIn({ [ayaka]: 100 })?.[shenhe]?.level).toBe(90)
    expect(levelIn()?.[ayaka]?.level).toBe(90)
    expect(kqmMemberLevel(ayaka, { levels: { [ayaka]: 95 } })).toBe(95)
    expect(kqmMemberLevel(ayaka, undefined)).toBe(90)
    expect(JSON.stringify(database.chars.values)).toBe(snapshot)
  }, 300_000)
  it("uses C6 for 4★, C1 for the free constellation event's limited 5★ (C2 standard, else C0) and the chosen talents (10/10/10) in search, rankings and evaluation without changing saved characters", async () => {
    const { database, teamId, teamOpt } = setup()
    database.chars.set(ayaka, { constellation: 6, level: 40, ascension: 2 })
    const fischl: CharacterKey = 'Fischl'
    database.chars.set(fischl, {
      key: fischl,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    database.weapons.new({
      key: 'TheStringless',
      level: 90,
      ascension: 6,
      refinement: 1,
      location: fischl,
      lock: false,
    })
    teamOpt.kqm!.energyRecharge![fischl] = 100
    const fischlId = database.teamChars.new(fischl)
    database.teams.set(teamId, (team) => {
      team.loadoutData[2] = { teamCharId: fischlId } as LoadoutDatum
    })
    teamOpt.attacks[fischl] = [
      { path: ['skill', 'ozDmg'], hits: 10, hitMode: 'avgHit' },
    ]
    const snapshot = JSON.stringify(database.chars.values)
    const result = (await run(database, teamId, teamOpt))!
    expect(result.after.members[fischl]).toBeGreaterThan(0)
    // (Ayaka and Shenhe are in the free constellation event: C1; standard 5★ C2; others C0)
    expect(kqmConstellation(ayaka)).toBe(1)
    expect(kqmConstellation(fischl)).toBe(6)
    expect(kqmConstellation('Diluc')).toBe(2)
    expect(kqmConstellation('YumemizukiMizuki')).toBe(2)
    expect(kqmConstellation('Furina')).toBe(0)
    expect(kqmConstellation('TravelerCryo')).toBe(6)
    expect(result.constellations).toEqual({
      [ayaka]: 1,
      [shenhe]: 1,
      [fischl]: 6,
    })
    expect(JSON.stringify(database.chars.values)).toBe(snapshot)
    // The same run with the saved characters already at the standards gives identical output.
    database.chars.set(ayaka, { constellation: 1, level: 90, ascension: 6 })
    database.chars.set(shenhe, { constellation: 1 })
    database.chars.set(fischl, {
      constellation: 6,
      talent: { auto: 10, skill: 10, burst: 10 },
    })
    database.chars.set(ayaka, { talent: { auto: 10, skill: 10, burst: 10 } })
    database.chars.set(shenhe, { talent: { auto: 10, skill: 10, burst: 10 } })
    const standard = (await run(database, teamId, teamOpt))!
    expect(standard.after.total).toBeCloseTo(result.after.total, 5)
    expect(rounded(standard.rankings)).toEqual(rounded(result.rankings))
    // A chosen constellation over the standard one (C3: her burst +3 levels): used for the build,
    // the saved one untouched
    const chosen = (await run(database, teamId, {
      ...teamOpt,
      kqm: { ...teamOpt.kqm!, constellations: { [ayaka]: 3 } },
    }))!
    expect(chosen.constellations[ayaka]).toBe(3)
    expect(chosen.constellations[fischl]).toBe(6)
    expect(chosen.after.members[ayaka]).toBeGreaterThan(
      standard.after.members[ayaka]!
    )
    expect(database.chars.get(ayaka)?.constellation).toBe(1)
    expect(
      kqmMemberConstellation(ayaka, { constellations: { [ayaka]: 2 } })
    ).toBe(2)
    expect(kqmMemberConstellation(fischl, undefined)).toBe(6)
    expect(standard.builds).toEqual(result.builds)
    // Team optimize's kept members still get a KQM build, at the KQM constellation
    database.chars.set(ayaka, { constellation: 6 })
    const kept = (await run(database, teamId, { ...teamOpt, keep: [ayaka] }))!
    expect(kept.constellations[ayaka]).toBe(1)
    expect(kept.builds[ayaka]).toBeDefined()
  }, 300_000)
  it('supports an explicit no-set-bonus comparison', async () => {
    const { database, teamId, teamOpt } = setup()
    const result = (await run(database, teamId, {
      ...teamOpt,
      kqm: {
        talents: 10,
        energyRecharge: { ...baselineEr },
        refinement5: 1,
        refinement4: 5,
        excludedSets: kqmSets(),
      },
    }))!
    for (const build of Object.values(result.builds))
      expect(build!.sets).toEqual({})
  }, 300_000)
  it('uses 100% (no requirement) for a member without a valid ER target', async () => {
    const { database, teamId, teamOpt } = setup()
    for (const value of [undefined, 99]) {
      teamOpt.kqm!.energyRecharge = { [ayaka]: 130, [shenhe]: value as number }
      const result = (await run(database, teamId, teamOpt))!
      expect(result.energyRecharge[shenhe]!.target).toBe(100)
      expect(result.energyRecharge[ayaka]!.target).toBe(130)
    }
  }, 300_000)
  it('allocates rolls to an explicit ER target and reports impossible targets', async () => {
    const { database, teamId, ayakaId, teamOpt } = setup()
    const configId = database.teamChars.get(ayakaId)!.optConfigId
    // (the Optimize tab's ER floor is not KQM's: KQM's ER target decides)
    database.optConfigs.set(configId, {
      statFilters: {
        [JSON.stringify(['basic', 'enerRech_'])]: [
          { value: 999, disabled: false },
        ],
      },
    })
    teamOpt.keep = [shenhe]
    teamOpt.kqm!.excludedWeapons = kqmWeapons(ayaka, undefined, { all: true })
      .map((w) => w.key)
      .filter((key) => key !== 'PrototypeRancour')
    teamOpt.kqm!.weaponList = 2
    const low = (await run(database, teamId, teamOpt))!
    expect(low.energyRecharge[ayaka]!.minimum).toBeCloseTo(100)
    expect(low.after.unmet[ayaka] ?? []).toEqual([])
    teamOpt.kqm!.energyRecharge![ayaka] = 150
    const high = (await run(database, teamId, teamOpt))!
    expect(high.energyRecharge[ayaka]!.value).toBeGreaterThanOrEqual(150)
    expect(high.builds[ayaka]!.rolls.enerRech_ ?? 0).toBeGreaterThan(
      low.builds[ayaka]!.rolls.enerRech_ ?? 0
    )
    teamOpt.kqm!.energyRecharge![ayaka] = 300
    const impossible = (await run(database, teamId, teamOpt))!
    expect(impossible.energyRecharge[ayaka]!.value).toBeLessThan(300)
    expect(
      impossible.after.shortfalls![ayaka]!.some(
        (s) => s.path.at(-1) === 'enerRech_'
      )
    ).toBe(true)
    // a requirement no build meets does not mark every ranked option: only one the chosen
    // build meets does (here none)
    const ranked = impossible.rankings[ayaka]!
    expect([...ranked.sets, ...ranked.weapons].some((o) => !o.unmet)).toBe(true)
    expect(ranked.sets[0].total).toBeCloseTo(impossible.after.total, 0)
    // (one further from it than the chosen build is marked, and says so: its ER)
    const further = [...ranked.sets, ...ranked.weapons].filter((o) => o.unmet)
    expect(further.length).toBeGreaterThan(0)
    for (const o of further) {
      expect(o.shortfalls?.map((s) => s.path.at(-1))).toContain('enerRech_')
      // (whose it is: a teammate's ER can hang on this member's weapon, a player report)
      expect(
        o.shortfalls?.find((s) => s.path.at(-1) === 'enerRech_')?.characterKey
      ).toBe(ayaka)
    }
  }, 300_000)
})
