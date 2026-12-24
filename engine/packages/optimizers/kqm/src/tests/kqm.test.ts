import {
  calculateEnergyRecharge,
  defaultEnergyCalculator,
} from '@genshin-optimizer/engine/energy'
import { evaluateTeamRotation } from '@genshin-optimizer/engine/optimizers/team'
import type { SimGear } from '@genshin-optimizer/engine/sim'
import { isSacrificialWeapon } from '@genshin-optimizer/engine/sim'
import {
  itemConditionals,
  teamRotationNodes,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { initTeamOpt, validateTeamOpt } from '@genshin-optimizer/gi/db'
import {
  KQM_ROLLS,
  KQM_SUBSTAT_ROLLS,
  kqmRollCaps,
} from '@genshin-optimizer/gi/solver'
import { getMainStatValue } from '@genshin-optimizer/gi/util'
import { precompute } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { compareTeamKqm, optimizeTeamKqm } from '../kqm'
import { kqmArtData, kqmBuildRarity, kqmSets, kqmValues } from '../kqmArtifacts'
import { kqmTalentLevel } from '../kqmSettings'
import { kqmTeamOverrides } from '../kqmTeam'
import type { KqmResult } from '../kqmTypes'
import {
  kqmBuiltRefinement,
  kqmCompareRefinements,
  kqmGroupRefinements,
  kqmLockedWeapons,
  kqmRefinement,
  kqmWeaponData,
  kqmWeaponGroup,
  kqmWeapons,
} from '../kqmWeapons'
import {
  ayaka,
  baselineEr,
  expectKqms,
  run,
  setup,
  shenhe,
  standardCharacters,
} from './kqmTestTeam'

describe('KQM Standards builds', () => {
  it('counts 2 rolls of every substat, the main stats at +20, and the caps', () => {
    const mains = {
      sands: 'atk_',
      goblet: 'cryo_dmg_',
      circlet: 'critRate_',
    } as const
    const values = kqmValues({
      sets: { BlizzardStrayer: 4 },
      mains,
      rolls: { critDMG_: 10 },
    })
    const roll = (k: SubstatKey) => KQM_SUBSTAT_ROLLS[k]
    expect(roll('enerRech_') * 100).toBeCloseTo(5.51, 10)
    expect(roll('critRate_') * 100).toBeCloseTo(3.31, 10)
    expect(roll('critDMG_') * 100).toBeCloseTo(6.62, 10)
    expect(values['critDMG_']).toBeCloseTo(12 * roll('critDMG_'), 12)
    expect(values['critRate_']).toBeCloseTo(
      2 * roll('critRate_') + getMainStatValue('critRate_', 5, 20),
      12
    )
    expect(values['atk']).toBeCloseTo(
      2 * roll('atk') + getMainStatValue('atk', 5, 20),
      12
    )
    expect(values['hp']).toBeCloseTo(
      2 * roll('hp') + getMainStatValue('hp', 5, 20),
      12
    )
    expect(values['BlizzardStrayer']).toBe(4)
    const caps = kqmRollCaps(mains)
    // one piece has CRIT Rate / ATK% / ATK / HP as its main stat: 8 free rolls at most
    expect(caps.critRate_).toBe(8)
    expect(caps.atk_).toBe(8)
    expect(caps.atk).toBe(8)
    expect(caps.hp).toBe(8)
    expect(caps.critDMG_).toBe(10)
    // the data the team calculation takes is the same build
    const data = kqmArtData({
      sets: { BlizzardStrayer: 4 },
      mains,
      rolls: { critDMG_: 10 },
    })
    expect(Object.keys(data.artSet ?? {})).toEqual(['BlizzardStrayer'])
  })

  it('finds a team build whose rolls are the best for its sets and main stats', async () => {
    const { database, teamId, teamOpt } = setup()
    const result = (await run(database, teamId, teamOpt))!
    expect(result).toBeTruthy()
    expectKqms(result)
    expect(result.optimized).toEqual([ayaka, shenhe])
    // the reported damage is the team's with those builds, evaluated the regular way
    const gear = Object.fromEntries(
      Object.entries(result.builds).map(([ck, b]) => [ck, kqmArtData(b!)])
    )
    const weapons = Object.fromEntries(
      Object.entries(result.builds).map(([ck, b]) => [
        ck,
        kqmWeaponData(b!.weapon, ck as CharacterKey),
      ])
    )
    // (the rule-based effects the run counted, as it counted them)
    const extraConditionals = Object.fromEntries(
      [ayaka, shenhe].map((ck) => [
        ck,
        itemConditionals(
          {
            attacks: ck === ayaka ? ['burst', 'skill'] : ['skill'],
            auras: ['cryo'],
            otherElements: 0,
          },
          { weapons: [result.builds[ck]!.weapon.key] }
        ).conditional,
      ])
    )
    const again = evaluateTeamRotation(database, teamId, 'F', {
      arts: gear,
      attacks: teamOpt.attacks,
      weapons,
      extraConditionals,
      characters: standardCharacters,
    })!
    expect(again.total).toBeCloseTo(result.after.total, 0)
    // the rankings' best is the result itself
    for (const ck of [ayaka, shenhe]) {
      const r = result.rankings[ck]!
      expect(r.sets[0].total).toBeCloseTo(result.after.total, 0)
      expect(r.weapons[0].total).toBeCloseTo(result.after.total, 0)
      for (const list of [r.sets, r.weapons])
        for (const o of list.filter((o) => !o.unmet))
          expect(o.total).toBeLessThanOrEqual(result.after.total * (1 + 1e-9))
    }

    // Ayaka's free rolls against every way to place them (her sets, main stats, weapon; Shenhe's build)
    const b = result.builds[ayaka]!
    const nodes = teamRotationNodes(database, teamId, 'F', {
      dyn: ayaka,
      arts: { [shenhe]: gear[shenhe] },
      attacks: teamOpt.attacks,
      weapons,
      extraConditionals,
      characters: standardCharacters,
    })!
    const f = precompute(
      nodes.terms.map((t) => t.node),
      {},
      (r) => r.path[1],
      1
    )
    const total = (rolls: Partial<Record<SubstatKey, number>>) =>
      f([
        { values: kqmValues({ sets: b.sets, mains: b.mains, rolls }) },
      ] as never).reduce((a, x) => a + x, 0)
    const caps = kqmRollCaps(b.mains)
    const subs = (
      ['critRate_', 'critDMG_', 'atk_', 'atk', 'enerRech_'] as SubstatKey[]
    ).filter((k) => caps[k] > 0)
    let best = 0
    const place = (
      i: number,
      left: number,
      rolls: Partial<Record<SubstatKey, number>>
    ) => {
      if (i === subs.length) {
        if (left === 0) best = Math.max(best, total(rolls))
        return
      }
      for (let n = 0; n <= Math.min(left, caps[subs[i]]); n++)
        place(i + 1, left - n, { ...rolls, [subs[i]]: n })
    }
    place(0, KQM_ROLLS, {})
    expect(total(b.rolls)).toBeGreaterThanOrEqual(best * (1 - 1e-9))
    // (only stats she scales with get rolls)
    for (const k of Object.keys(b.rolls)) expect(allSubstatKeys).toContain(k)
  }, 300_000)

  it("uses KQM's own settings, not the members' Optimize tab (main stats, sets, stat filters)", async () => {
    const { database, teamId, ayakaId, teamOpt } = setup()
    // the Optimize tab: HP% sands only, every set but Blizzard Strayer left out, a CRIT Rate floor
    const optConfigId = database.teamChars.get(ayakaId)!.optConfigId
    database.optConfigs.set(optConfigId, {
      mainStatKeys: { sands: ['hp_'], goblet: ['hp_'], circlet: ['hp_'] },
      artSetExclusion: Object.fromEntries(
        kqmSets()
          .filter((k) => k !== 'BlizzardStrayer')
          .map((k) => [k, [2, 4]])
      ),
      statFilters: {
        [JSON.stringify(['basic', 'critRate_'])]: [
          { value: 100, disabled: false },
        ],
      },
    })
    // KQM's own choice: Blizzard Strayer and Gladiator's Finale only
    teamOpt.kqm!.excludedSets = kqmSets().filter(
      (k) => k !== 'BlizzardStrayer' && k !== 'GladiatorsFinale'
    )
    const result = (await run(database, teamId, teamOpt))!
    expectKqms(result)
    const build = result.builds[ayaka]!
    // main stats by KQM's rules: a DPS takes no HP% pieces
    expect([
      build.mains.sands,
      build.mains.goblet,
      build.mains.circlet,
    ]).not.toContain('hp_')
    // KQM's sets only, Gladiator's Finale among them (the Optimize tab had left it out)
    const used = result.rankings[ayaka]!.sets.flatMap((o) =>
      Object.keys(o.sets)
    )
    for (const k of used)
      expect(['BlizzardStrayer', 'GladiatorsFinale']).toContain(k)
    expect(used).toContain('GladiatorsFinale')
    // the Optimize tab's CRIT Rate floor is no KQM requirement
    expect(result.after.unmet[ayaka] ?? []).toEqual([])
  }, 300_000)

  it('a locked weapon: every build and ranking of that member uses it, even off in the list, and the others are searched around it', async () => {
    const { database, teamId, teamOpt } = setup()
    // (an event-wish 5★: off in KQM's default list)
    expect(kqmWeapons(ayaka, teamOpt.kqm).map((w) => w.key)).not.toContain(
      'MistsplitterReforged'
    )
    teamOpt.kqm!.lockedWeapons = { [ayaka]: [{ key: 'MistsplitterReforged' }] }
    teamOpt.kqm!.refinements = { MistsplitterReforged: 3 }
    expect(kqmWeapons(ayaka, teamOpt.kqm)).toEqual([
      { key: 'MistsplitterReforged', refinement: 3 },
    ])
    for (const fullSearch of [false, true]) {
      const result = (await run(database, teamId, {
        ...teamOpt,
        kqm: { ...teamOpt.kqm!, fullSearch },
      }))!
      expectKqms(result)
      expect(result.builds[ayaka]!.weapon).toEqual({
        key: 'MistsplitterReforged',
        refinement: 3,
      })
      expect(
        new Set(
          result.rankings[ayaka]!.weapons.map(
            (o) => `${o.weapon.key}@${o.weapon.refinement}`
          )
        )
      ).toEqual(new Set(['MistsplitterReforged@3']))
      expect(result.screenedOut?.[ayaka]?.weapons ?? []).toEqual([])
      expect(result.rankings[shenhe]!.weapons.length).toBeGreaterThan(1)
    }
    // (a weapon of another type, as saved from elsewhere: no lock)
    teamOpt.kqm!.lockedWeapons = { [ayaka]: [{ key: 'CalamityQueller' }] }
    expect(kqmLockedWeapons(ayaka, teamOpt.kqm)).toBeUndefined()
    expect(kqmWeapons(ayaka, teamOpt.kqm).length).toBeGreaterThan(1)
  }, 300_000)

  it('several locked weapons and locked sets: the member’s builds and rankings use only those, each weapon at its own refinement', async () => {
    const { database, teamId, teamOpt } = setup()
    const locked: TeamOpt = {
      ...teamOpt,
      kqm: {
        ...teamOpt.kqm!,
        refinements: { AmenomaKageuchi: 5 },
        lockedWeapons: {
          [ayaka]: [
            { key: 'MistsplitterReforged', refinement: 2 },
            { key: 'AmenomaKageuchi' },
          ],
        },
        lockedSets: { [ayaka]: ['BlizzardStrayer', 'GladiatorsFinale'] },
      },
    }
    const result = (await run(database, teamId, locked))!
    expectKqms(result)
    const weapons = new Set(
      result.rankings[ayaka]!.weapons.map(
        (o) => `${o.weapon.key}@${o.weapon.refinement}`
      )
    )
    expect(weapons).toEqual(
      new Set(['MistsplitterReforged@2', 'AmenomaKageuchi@5'])
    )
    expect(weapons).toContain(
      `${result.builds[ayaka]!.weapon.key}@${result.builds[ayaka]!.weapon.refinement}`
    )
    // (4 pieces of one, or 2 + 2 of the two: never another set)
    const allowed = ['BlizzardStrayer', 'GladiatorsFinale']
    for (const sets of [
      result.builds[ayaka]!.sets,
      ...result.rankings[ayaka]!.sets.map((o) => o.sets),
    ])
      for (const key of Object.keys(sets)) expect(allowed).toContain(key)
    // (the teammate's choice stays free)
    expect(result.rankings[shenhe]!.sets.length).toBeGreaterThan(2)
  }, 300_000)

  it('pairs two sets with the same 2-piece bonus (2-piece ATK + 2-piece ATK)', async () => {
    const { database, teamId, teamOpt } = setup()
    // (two ATK% 2-pieces and one Cryo DMG 2-piece: one bonus class each, ATK% twice)
    teamOpt.kqm!.excludedSets = kqmSets().filter(
      (k) =>
        k !== 'BlizzardStrayer' &&
        k !== 'GladiatorsFinale' &&
        k !== 'ShimenawasReminiscence'
    )
    const result = (await run(database, teamId, teamOpt))!
    expectKqms(result)
    const ranked = result.rankings[ayaka]!.sets.map((o) => o.sets)
    expect(ranked).toContainEqual({
      GladiatorsFinale: 2,
      ShimenawasReminiscence: 2,
    })
  }, 300_000)

  it('meets a member’s requirements', async () => {
    const { database, teamId, ayakaId, teamOpt } = setup()
    const optConfigId = database.teamChars.get(ayakaId)!.optConfigId
    database.optConfigs.set(optConfigId, {
      statFilters: {
        [JSON.stringify(['basic', 'enerRech_'])]: [
          { value: 180, disabled: false },
        ],
      },
    })
    teamOpt.kqm!.energyRecharge![ayaka] = 180
    const result = (await run(database, teamId, teamOpt))!
    expectKqms(result)
    expect(result.after.unmet[ayaka] ?? []).toEqual([])
    expect(result.energyRecharge[ayaka]!.value).toBeGreaterThanOrEqual(180)
  }, 300_000)

  it('builds every member, whatever Team optimize keeps (KQM is for the whole team)', async () => {
    const { database, teamId, teamOpt } = setup()
    const result = (await run(database, teamId, {
      ...teamOpt,
      keep: [shenhe],
    }))!
    expect(Object.keys(result.builds).sort()).toEqual([ayaka, shenhe].sort())
    expect(result.rankings[shenhe]).toBeDefined()
  }, 300_000)

  it('refits one member at another constellation from a run’s builds: its weapon and sets kept, the others’ builds as they were', async () => {
    const { database, teamId, teamOpt } = setup()
    const first = (await run(database, teamId, teamOpt))!
    const at = (constellation: number) => ({
      ...teamOpt,
      kqm: {
        ...teamOpt.kqm!,
        constellations: {
          ...teamOpt.kqm!.constellations,
          [ayaka]: constellation,
        },
      },
    })
    const refit = (await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt: at(6),
      from: first.builds,
      only: ayaka,
      maxRounds: 1,
    }))!
    expect(refit.builds[ayaka]!.weapon).toEqual(first.builds[ayaka]!.weapon)
    expect(refit.builds[ayaka]!.sets).toEqual(first.builds[ayaka]!.sets)
    expect(refit.builds[shenhe]).toEqual(first.builds[shenhe])
    // (no rankings: a quick neighbour of the run) and more damage at C6
    expect(refit.rankings).toEqual({})
    expect(refit.after.total).toBeGreaterThan(first.after.total)
  })

  it('searches one member in full from a run’s builds (searchOnly): it may take another weapon, the others’ builds as they were', async () => {
    const { database, teamId, teamOpt } = setup()
    const first = (await run(database, teamId, teamOpt))!
    // (its weapon left out: it must find another one)
    const without = {
      ...teamOpt,
      kqm: {
        ...teamOpt.kqm!,
        excludedWeapons: [
          ...(teamOpt.kqm!.excludedWeapons ?? []),
          first.builds[ayaka]!.weapon.key,
        ],
      },
    }
    const searched = (await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt: without,
      from: first.builds,
      only: ayaka,
      searchOnly: true,
      maxRounds: 1,
    }))!
    expect(searched.builds[ayaka]!.weapon.key).not.toBe(
      first.builds[ayaka]!.weapon.key
    )
    expect(searched.builds[shenhe]).toEqual(first.builds[shenhe])
    expect(searched.rankings).toEqual({})
  })

  it('ranks a group’s weapons at every refinement ticked, building at the highest', async () => {
    // (the helpers: Favonius is a 4★ standard wish weapon, R5 unless set; R1 ticked too. The
    // Battle Pass's R1 + R5 saved with R1 as the setting, as an older version did: built at R5)
    const kqm = {
      refinement5: 1,
      refinement4: 5,
      compareRefinements: { standard4: [1, 5], bp: [1, 5] },
      refinementBp: 1,
    }
    expect(kqmWeaponGroup('FavoniusSword')).toBe('standard4')
    expect(kqmRefinement('FavoniusSword', kqm)).toBe(5)
    expect(kqmGroupRefinements('standard4', kqm)).toEqual([1, 5])
    expect(kqmCompareRefinements('FavoniusSword', kqm)).toEqual([1])
    expect(kqmWeaponGroup('TheBlackSword')).toBe('bp')
    expect(kqmRefinement('TheBlackSword', kqm)).toBe(5)
    expect(kqmGroupRefinements('bp', kqm)).toEqual([1, 5])
    expect(kqmCompareRefinements('TheBlackSword', kqm)).toEqual([1])
    expect(kqmBuiltRefinement([1, 5])).toBe(5)
    expect(kqmBuiltRefinement([1, 3])).toBe(3)
    expect(kqmBuiltRefinement([2])).toBe(2)
    // (a weapon with its own refinement is not compared; a group with one ticked neither)
    expect(
      kqmCompareRefinements('FavoniusSword', {
        ...kqm,
        refinements: { FavoniusSword: 3 },
      })
    ).toEqual([])
    expect(kqmCompareRefinements('PrototypeRancour', kqm)).toEqual([])
    // the run (a full search, which ranks every weapon): each such weapon ranked twice, R1 marked
    // compared; no build takes a compared one
    const { database, teamId, teamOpt } = setup()
    const result = (await run(database, teamId, {
      ...teamOpt,
      kqm: { ...teamOpt.kqm!, ...kqm, fullSearch: true },
    }))!
    const weapons = result.rankings[ayaka]!.weapons
    const favonius = weapons.filter((o) => o.weapon.key === 'FavoniusSword')
    expect(favonius.map((o) => o.weapon.refinement).sort()).toEqual([1, 5])
    expect(favonius.find((o) => o.weapon.refinement === 1)?.compare).toBe(true)
    expect(favonius.find((o) => o.weapon.refinement === 5)?.compare).toBe(
      undefined
    )
    const blackSword = weapons.filter((o) => o.weapon.key === 'TheBlackSword')
    expect(blackSword.map((o) => o.weapon.refinement).sort()).toEqual([1, 5])
    expect(blackSword.find((o) => o.weapon.refinement === 1)?.compare).toBe(
      true
    )
    expect(blackSword.find((o) => o.weapon.refinement === 5)?.compare).toBe(
      undefined
    )
    for (const ck of [ayaka, shenhe]) {
      const built = result.builds[ck]!.weapon
      expect(
        kqmCompareRefinements(built.key, { ...teamOpt.kqm!, ...kqm })
      ).not.toContain(built.refinement)
    }
  })

  it('rejects an empty weapon selection instead of silently enabling excluded weapons', async () => {
    const { database, teamId, teamOpt } = setup()
    const excludedWeapons = kqmWeapons(ayaka, undefined, { all: true }).map(
      (w) => w.key
    )
    const settings = {
      ...teamOpt,
      kqm: {
        talents: 10 as const,
        energyRecharge: { ...baselineEr },
        refinement5: 1,
        refinement4: 5,
        excludedWeapons,
        weaponList: 2 as const,
      },
    }
    expect(kqmWeapons(ayaka, settings.kqm)).toEqual([])
    await expect(run(database, teamId, settings)).rejects.toThrow(
      'Select at least one weapon'
    )
  })

  it('uses calculator ER constraints for the actual weapons without applying manual reductions twice', async () => {
    const { database, teamId, teamOpt } = setup()
    const settings = defaultEnergyCalculator([ayaka, shenhe], 20)
    settings.members[ayaka]!.skillUses = 2
    settings.members[shenhe]!.skillUses = 2
    settings.members[shenhe]!.burstEvery = 0
    settings.members[shenhe]!.favoniusProcs = 1
    teamOpt.kqm!.energySource = 'calculator'
    teamOpt.kqm!.energyCalculator = settings
    teamOpt.kqm!.energyRecharge = calculateEnergyRecharge(
      [ayaka, shenhe],
      settings
    ).targets
    teamOpt.kqm!.weaponEnergy = { FavoniusLance: { [ayaka]: 100 } }
    // (KQM's own weapon choices: the members' own weapons play no part)
    teamOpt.kqm!.excludedWeapons = [
      ...kqmWeapons(ayaka, undefined, { all: true })
        .map((w) => w.key)
        .filter((key) => key !== 'PrototypeRancour'),
      ...kqmWeapons(shenhe, undefined, { all: true })
        .map((w) => w.key)
        .filter((key) => key !== 'FavoniusLance'),
    ]
    teamOpt.kqm!.weaponList = 2
    const result = (await run(database, teamId, teamOpt))!
    expect(result.builds[shenhe]!.weapon.key).toBe('FavoniusLance')
    // (the weapons' refinements as the run gives them: Favonius's chance follows its refinement)
    const expected = calculateEnergyRecharge(
      [ayaka, shenhe],
      settings,
      { [ayaka]: 'PrototypeRancour', [shenhe]: 'FavoniusLance' },
      {
        [ayaka]: result.builds[ayaka]!.weapon.refinement,
        [shenhe]: result.builds[shenhe]!.weapon.refinement,
      }
    ).targets[ayaka]!
    expect(result.energyRecharge[ayaka]!.minimum).toBeCloseTo(expected, 6)
    expect(result.energyRecharge[ayaka]!.value).toBeGreaterThanOrEqual(expected)
    expect(result.energyRecharge[ayaka]!.minimum).toBeGreaterThan(100)
  }, 300_000)

  it('searches a teammate again when a weapon changes its ER requirement (Favonius), in rankings and picks', async () => {
    const { database, teamId, teamOpt } = setup()
    const settings = defaultEnergyCalculator([ayaka, shenhe], 20)
    settings.members[ayaka]!.skillUses = 2
    settings.members[shenhe]!.skillUses = 2
    settings.members[shenhe]!.burstEvery = 0
    // (Shenhe's Favonius particles: Ayaka gets her off-field share)
    settings.members[shenhe]!.favoniusProcs = 2
    teamOpt.kqm!.energySource = 'calculator'
    teamOpt.kqm!.energyCalculator = settings
    teamOpt.kqm!.energyRecharge = calculateEnergyRecharge(
      [ayaka, shenhe],
      settings
    ).targets
    teamOpt.kqm!.excludedWeapons = [
      ...kqmWeapons(ayaka, undefined, { all: true })
        .map((w) => w.key)
        .filter((key) => key !== 'PrototypeRancour'),
      ...kqmWeapons(shenhe, undefined, { all: true })
        .map((w) => w.key)
        .filter((key) => key !== 'FavoniusLance' && key !== 'TheCatch'),
    ]
    teamOpt.kqm!.weaponList = 2
    const result = (await run(database, teamId, teamOpt))!
    const weaponOf = (key: string) =>
      kqmWeapons(shenhe, teamOpt.kqm).find((w) => w.key === key)!
    const pick = (key: string) =>
      compareTeamKqm({
        database,
        teamId,
        gender: 'F',
        teamOpt,
        result,
        characterKey: shenhe,
        weapon: weaponOf(key),
        sets: result.builds[shenhe]!.sets,
      }).then((r) => r!)
    const favonius = await pick('FavoniusLance')
    const other = await pick('TheCatch')
    const er = (r: KqmResult) => r.energyRecharge[ayaka]!
    // Favonius lowers Ayaka's requirement; without it, she needs more and her build meets it
    expect(er(other).minimum).toBeGreaterThan(er(favonius).minimum + 1)
    expect(er(other).value).toBeGreaterThanOrEqual(er(other).minimum - 1e-6)
    // with Favonius her artifacts are searched again: she uses the ER it frees
    expect(er(favonius).value).toBeLessThan(er(other).minimum)
    // the ranked option whose weapon changes Ayaka's requirement carries her build for it
    const options = result.rankings[shenhe]!.weapons
    const changed = options.find(
      (o) => o.weapon.key !== result.builds[shenhe]!.weapon.key
    )!
    expect(changed.team?.[ayaka]).toBeTruthy()
    // and its total is the team's with it, as a pick of it shows
    const picked = changed.weapon.key === 'FavoniusLance' ? favonius : other
    expect(changed.total).toBeCloseTo(picked.after.total, -1)
  }, 300_000)

  it('searches a teammate again when only the refinement changes its ER requirement (Favonius R1 against R5)', async () => {
    const { database, teamId, teamOpt } = setup()
    const settings = defaultEnergyCalculator([ayaka, shenhe], 20)
    settings.members[ayaka]!.skillUses = 2
    settings.members[shenhe]!.skillUses = 2
    settings.members[shenhe]!.burstEvery = 0
    settings.members[shenhe]!.favoniusProcs = 2
    teamOpt.kqm!.energySource = 'calculator'
    teamOpt.kqm!.energyCalculator = settings
    teamOpt.kqm!.energyRecharge = calculateEnergyRecharge(
      [ayaka, shenhe],
      settings
    ).targets
    teamOpt.kqm!.excludedWeapons = [
      ...kqmWeapons(ayaka, undefined, { all: true })
        .map((w) => w.key)
        .filter((key) => key !== 'PrototypeRancour'),
      ...kqmWeapons(shenhe, undefined, { all: true })
        .map((w) => w.key)
        .filter((key) => key !== 'FavoniusLance'),
    ]
    // (R1 ranked for comparison, the builds at R5)
    teamOpt.kqm!.compareRefinements = {
      [kqmWeaponGroup('FavoniusLance')!]: [1],
    }
    const result = (await run(database, teamId, teamOpt))!
    expect(result.builds[shenhe]!.weapon).toMatchObject({
      key: 'FavoniusLance',
      refinement: 5,
    })
    const r1 = result.rankings[shenhe]!.weapons.find(
      (o) => o.weapon.key === 'FavoniusLance' && o.weapon.refinement === 1
    )!
    expect(r1.compare).toBe(true)
    // fewer procs at R1: Ayaka needs more ER, so her artifacts are searched again for it
    expect(r1.team?.[ayaka]).toBeTruthy()
    expect(r1.unmet).toBe(false)
  }, 300_000)

  it('weighs a Sacrificial play of another length by damage per second', async () => {
    const { database, teamId, teamOpt } = setup()
    teamOpt.kqm!.excludedWeapons = [
      ...kqmWeapons(ayaka, undefined, { all: true })
        .map((w) => w.key)
        .filter((key) => key !== 'SacrificialSword' && key !== 'TheBlackSword'),
      ...kqmWeapons(shenhe, undefined, { all: true })
        .map((w) => w.key)
        .filter((key) => key !== 'FavoniusLance'),
    ]
    // (her Sacrificial Sword's resets play the same hits in half the time)
    const replay = ({ gear }: { gear: Partial<Record<string, SimGear>> }) => {
      const resets = isSacrificialWeapon(gear[ayaka]?.weapon)
      return {
        attacks: teamOpt.attacks,
        rotationTime: resets ? 10 : 20,
        gearAnswers: { [ayaka]: { SacrificialSword: resets } },
      }
    }
    const result = (await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      maxRounds: 2,
      replay,
    }))!
    // (another sword's stats do more over the same hits, Sacrificial twice as much a second)
    expect(result.builds[ayaka]!.weapon.key).toBe('SacrificialSword')
    expect(result.played?.rotationTime).toBe(10)
  }, 300_000)

  it('gives a page the calculation of a result’s builds (kqmTeamOverrides): the same team total', async () => {
    const { database, teamId, teamOpt } = setup()
    const result = (await run(database, teamId, teamOpt))!
    const overrides = kqmTeamOverrides(database, teamId, teamOpt, result)
    const again = evaluateTeamRotation(database, teamId, 'F', {
      ...overrides,
      arts: overrides.arts!,
      attacks: result.played?.attacks ?? teamOpt.attacks,
      onField: teamOpt.onField,
    })!
    expect(again.total).toBeCloseTo(result.after.total, 6)
    // at the KQM constellations and talents, whatever the members' own
    expect(overrides.characters?.[shenhe]?.constellation).toBe(
      result.constellations[shenhe]
    )
    expect(overrides.characters?.[ayaka]?.talent?.auto).toBe(
      kqmTalentLevel(teamOpt.kqm)
    )
  }, 300_000)

  it('counts 4★ sets by KQMS: 0.8 of the substats and 2 fewer rolls a 4★ piece, 4★ main stats, one 5★ off-piece', async () => {
    expect(kqmSets()).toEqual(
      expect.arrayContaining(['Instructor', 'TheExile'])
    )
    const mains = {
      sands: 'atk_',
      goblet: 'cryo_dmg_',
      circlet: 'critRate_',
    } as const
    const five = kqmValues({ sets: { NoblesseOblige: 4 }, mains, rolls: {} })
    // four 4★ pieces and a 5★ circlet (the default off-piece)
    const four = kqmValues({ sets: { Instructor: 4 }, mains, rolls: {} })
    {
      const rarity = kqmBuildRarity({ sets: { Instructor: 4 } })
      expect(rarity.four).toBe(4)
      expect(rarity.subScale).toBeCloseTo(0.84, 12)
      expect(rarity.rolls).toBe(12)
    }
    // substats: (1 + 0.8 x 4) / 5 of a 5★ roll
    expect(four['critDMG_']).toBeCloseTo(five['critDMG_'] * 0.84, 9)
    // main stats: 4★ +16 on the flower, plume, sands and goblet; the 5★ circlet as it is
    const main = (k: 'hp' | 'atk' | 'atk_' | 'cryo_dmg_', rarity: 4 | 5) =>
      getMainStatValue(k, rarity, rarity === 5 ? 20 : 16)
    const sub = (k: 'hp' | 'atk' | 'atk_', scale: number) =>
      2 * KQM_SUBSTAT_ROLLS[k] * scale
    expect(four['hp']).toBeCloseTo(main('hp', 4) + sub('hp', 0.84), 6)
    expect(four['atk']).toBeCloseTo(main('atk', 4) + sub('atk', 0.84), 6)
    expect(four['atk_']).toBeCloseTo(main('atk_', 4) + sub('atk_', 0.84), 9)
    expect(four['cryo_dmg_']).toBeCloseTo(main('cryo_dmg_', 4), 9)
    expect(
      four['critRate_'] - 2 * KQM_SUBSTAT_ROLLS.critRate_ * 0.84
    ).toBeCloseTo(getMainStatValue('critRate_', 5, 20), 9)
    // another off-piece: the 5★ sands, the circlet 4★
    const offSands = kqmValues({
      sets: { Instructor: 4 },
      mains: { ...mains, off: 'sands' },
      rolls: {},
    })
    expect(offSands['atk_']).toBeCloseTo(main('atk_', 5) + sub('atk_', 0.84), 9)
    // a 2-piece of a 4★ set: two 4★ pieces (the flower and plume)
    const two = kqmValues({
      sets: { TheExile: 2, NoblesseOblige: 2 },
      mains,
      rolls: {},
    })
    {
      const rarity = kqmBuildRarity({
        sets: { TheExile: 2, NoblesseOblige: 2 },
      })
      expect(rarity.four).toBe(2)
      expect(rarity.subScale).toBeCloseTo(0.92, 12)
      expect(rarity.rolls).toBe(16)
    }
    expect(two['atk_']).toBeCloseTo(main('atk_', 5) + sub('atk_', 0.92), 9)
    expect(two['hp']).toBeCloseTo(main('hp', 4) + sub('hp', 0.92), 6)

    // a run restricted to Instructor: 12 rolls placed, and an off-piece chosen
    const { database, teamId, teamOpt } = setup()
    teamOpt.kqm!.excludedSets = kqmSets().filter((k) => k !== 'Instructor')
    const result = (await run(database, teamId, teamOpt))!
    const build = result.builds[ayaka]!
    expect(build.sets).toEqual({ Instructor: 4 })
    expect(Object.values(build.rolls).reduce((a, n) => a + (n ?? 0), 0)).toBe(
      12
    )
    expect(['sands', 'goblet', 'circlet']).toContain(build.mains.off)
    expectKqms(result)
  }, 300_000)

  it('compares ER sands against ATK sands with ER substats before selecting a main stat', async () => {
    const { database, teamId, teamOpt } = setup()
    teamOpt.kqm!.excludedSets = kqmSets().filter((k) => k !== 'BlizzardStrayer')
    teamOpt.keep = [shenhe]
    teamOpt.kqm!.energyRecharge![ayaka] = 135
    teamOpt.kqm!.excludedWeapons = kqmWeapons(ayaka, undefined, { all: true })
      .map((w) => w.key)
      .filter((key) => key !== 'PrototypeRancour')
    teamOpt.kqm!.weaponList = 2
    const result = (await run(database, teamId, teamOpt))!
    // an ATK sands meeting 135% with ER substats beats an ER sands
    expect(result.energyRecharge[ayaka]!.value).toBeGreaterThanOrEqual(135)
    expect(result.builds[ayaka]!.mains.sands).toBe('atk_')
    expect(result.builds[ayaka]!.rolls.enerRech_).toBeGreaterThan(0)
  }, 300_000)

  it('keeps valid KQM settings and drops broken ones', () => {
    const kept = validateTeamOpt({
      ...initTeamOpt(),
      kqm: {
        energyRecharge: {
          [ayaka]: 180,
          [shenhe]: 99,
          Nobody: 200,
          Fischl: '200',
          Lisa: Number.POSITIVE_INFINITY,
        },
        refinement5: 2,
        refinement4: 9,
        excludedWeapons: ['WolfsGravestone', 'NotAWeapon'],
        excludedSets: [],
        weaponEnergy: { FavoniusLance: { Shenhe: 20, Nobody: 5 }, Bad: {} },
        passives: { [ayaka]: { BlizzardStrayer: { condition: '' } } },
      },
    })!.kqm!
    expect(kept.energyRecharge).toEqual({ [ayaka]: 180 })
    expect(kept.refinement5).toBe(2)
    expect(kept.refinement4).toBe(5)
    expect(kept.excludedWeapons).toEqual(['WolfsGravestone'])
    // no set left out: the same as none set
    expect(kept.excludedSets).toBeUndefined()
    expect(kept.weaponEnergy).toEqual({ FavoniusLance: { Shenhe: 20 } })
    expect(kept.passives).toEqual({
      [ayaka]: { BlizzardStrayer: { condition: '' } },
    })
    expect(validateTeamOpt({ ...initTeamOpt(), kqm: 'x' })!.kqm).toBeUndefined()
  })
})
