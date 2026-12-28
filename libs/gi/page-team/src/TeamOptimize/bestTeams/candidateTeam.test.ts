import { calculateEnergyRecharge } from '@genshin-optimizer/engine/energy'
import { startsWithoutEnergy } from '@genshin-optimizer/engine/fight'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  allElementWithPhyKeys,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm, initTeamOpt } from '@genshin-optimizer/gi/db'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CandidateTeam, SearchSetting } from './candidateTeam'
import { candidateSettings, prepareTeam, searchSnapshot } from './candidateTeam'
import { savedLoadout } from './savedLoadout'
import type { FindBestTeamsArgs } from './search'
import { findBestTeams } from './search'
import { bossEnemy, neutralEnemy, seasonShown } from './stygian/season'
import {
  A,
  byTable,
  companions,
  type mocked,
  type RunArgs,
  searchCase,
  text,
} from './testRuns'
import { stored } from './testTeams'

let database: ArtCharDatabase
let args: Omit<FindBestTeamsArgs, 'run'>

beforeEach(() => {
  vi.clearAllMocks()
  ;({ database, args } = searchCase())
})

describe('what each team is run with', () => {
  /** The first call of the team with these companions */
  const callOf = (run: ReturnType<typeof mocked>, team: string) =>
    run.mock.calls.map(([a]) => a).find((a) => companions(a) === team)!
  const memberOf = (a: RunArgs, key: CharacterKey) =>
    teamOptMembers(a.database, a.teamId).find((m) => m.characterKey === key)!

  it('the enemy of the open tab, on the team and in KQM’s settings', async () => {
    database.teams.set(args.openTeamId, (team) => {
      team.enemyOverride = { ...team.enemyOverride, enemyLevel: 95 }
      team.enemyPreset = 'teamBoss'
      team.teamOpt = {
        ...initTeamOpt(),
        kqm: {
          ...defaultTeamOptKqm,
          attacks: {},
          enemy: {
            enemyOverride: { ...team.enemyOverride, enemyLevel: 103 },
          } as never,
        },
      }
    })
    for (const [kqmTab, level, preset] of [
      [true, 103, undefined],
      [false, 95, 'teamBoss'],
    ] as const) {
      const run = byTable()
      await findBestTeams({ ...args, kqmTab, run })
      const call = callOf(run, A)
      const team = call.database.teams.get(call.teamId)!
      expect(team.enemyOverride.enemyLevel).toBe(level)
      expect(team.enemyPreset).toBe(preset)
      expect(call.teamOpt.kqm!.enemy!.enemyOverride.enemyLevel).toBe(level)
      expect(call.teamOpt.kqm!.enemy!.enemyPreset).toBe(preset)
    }
  })

  it('real members on the build and switches of the open team, else of another team, which is named', async () => {
    const [arts] = [allArtifactSlotKeys].map((slots) =>
      Object.fromEntries(
        slots.map((slot) => [
          slot,
          database.arts.new({
            setKey: 'CrimsonWitchOfFlames',
            slotKey: slot,
            level: 16,
            rarity: 5,
            mainStatKey:
              slot === 'flower' ? 'hp' : slot === 'plume' ? 'atk' : 'eleMas',
            location: '',
            lock: false,
            substats: [],
          }),
        ])
      )
    )
    const weaponId = database.weapons.new({
      key: 'DragonsBane',
      level: 90,
      ascension: 6,
      refinement: 5,
      location: '',
      lock: false,
    })
    const buildId = database.builds.new({
      name: 'chosen',
      characterKey: 'HuTao',
      weaponId,
      artifactIds: arts as never,
    })
    const switches = (value: string) => ({
      conditional: { HuTao: { sanguine: value } },
      bonusStats: { atk: Number(value) },
    })
    const loadout = (key: CharacterKey, value: string) =>
      database.teamChars.new(key, switches(value) as never)
    // (Yelan in two other teams, the first one edited last)
    const otherTeam = (value: string, lastEdit: number) =>
      database.teams.new({
        name: `Team of ${value}`,
        loadoutData: [{ teamCharId: loadout('Yelan', value) }] as never,
        lastEdit,
      })
    otherTeam('3', 2_000_000_000_000)
    otherTeam('4', 1_000_000_000_000)
    database.teams.set(args.openTeamId, {
      loadoutData: [
        { teamCharId: loadout('HuTao', '2'), buildType: 'real', buildId },
      ] as never,
    })
    const run = byTable()
    const { rows } = await findBestTeams({ ...args, run })
    const call = callOf(run, A)
    const huTao = memberOf(call, 'HuTao')
    expect(huTao.weaponId).toBe(weaponId)
    expect(huTao.artifactIds).toEqual(arts)
    expect(huTao.teamChar.bonusStats).toEqual({ atk: 2 })
    expect(huTao.teamChar.conditional.HuTao).toEqual({ sanguine: '2' })
    expect(rows[0]!.sources.HuTao).toEqual({ kind: 'own', from: 'team' })
    const yelan = memberOf(call, 'Yelan')
    expect(yelan.weaponId).toBe(database.chars.get('Yelan')!.equippedWeapon)
    expect(yelan.teamChar.bonusStats).toEqual({ atk: 3 })
    expect(rows[0]!.sources.Yelan).toEqual({
      kind: 'own',
      from: 'equipped',
      team: 'Team of 3',
    })
    expect(rows[0]!.sources.Xingqiu).toEqual({ kind: 'own', from: 'equipped' })
    // (no loadout of his: no switches)
    expect(memberOf(call, 'Xingqiu').teamChar.bonusStats).toEqual({})
  })

  it('the rotation of the open tab: Team optimize’s is not KQM’s', async () => {
    const team: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']
    const openTeamId = database.teams.new({
      loadoutData: team.map((k) => ({
        teamCharId: database.teamChars.new(k),
      })) as never,
    })
    const [mine, kqms] = [
      `${text('HuTao', team.slice(1))} -> Yelan N1`,
      `${text('HuTao', team.slice(1))} -> Yelan N2`,
    ]
    const timing = JSON.stringify({ edits: {}, swapFrames: 20 })
    database.teams.setRotationFields(openTeamId, { Text: mine, Timing: timing })
    database.teams.setRotationFields(`${openTeamId}_kqm`, { Text: kqms })
    const before = stored(database)
    for (const [kqmTab, written, saved] of [
      [false, mine, timing],
      [true, kqms, ''],
    ] as const) {
      const run = byTable()
      const { rows } = await findBestTeams({
        ...args,
        openTeamId,
        kqmTab,
        run,
      })
      const row = rows.find((r) => r.current)!
      expect(row.rotation).toMatchObject({ kind: 'written', text: written })
      expect(row.timing).toBe(saved)
      // (first of all)
      expect(companions(run.mock.calls[0]![0])).toBe(A)
      expect(rows.filter((r) => r.current)).toHaveLength(1)
    }
    expect(stored(database)).toBe(before)
  })
})

describe('the loadout a real member’s switches come from', () => {
  const [OLD, NEW] = [1_000_000_000_000, 2_000_000_000_000]
  const loadout = (atk: number) =>
    database.teamChars.new('Yelan', { bonusStats: { atk } } as never)
  const teamOf = (name: string, atk: number, lastEdit: number, datum = {}) =>
    database.teams.new({
      name,
      lastEdit,
      loadoutData: [{ teamCharId: loadout(atk), ...datum }] as never,
    })
  const from = () => {
    const found = savedLoadout(database, 'Yelan', args.openTeamId)
    return found && [found.teamChar.bonusStats, found.team]
  }
  /** A saved build that is not what Yelan wears */
  const another = () => ({
    buildType: 'real',
    buildId: database.builds.new({
      name: 'another',
      characterKey: 'Yelan',
      weaponId: database.weapons.new({
        key: 'AquaSimulacra',
        level: 90,
        ascension: 6,
        refinement: 1,
        location: '',
        lock: false,
      }),
      artifactIds: {} as never,
    }),
  })

  it('the open team’s before any other', () => {
    teamOf('other', 1, NEW)
    database.teams.set(args.openTeamId, {
      loadoutData: [{ teamCharId: loadout(2) }] as never,
    })
    expect(from()).toEqual([{ atk: 2 }, undefined])
  })

  it('then, of those on the gear worn, the team edited last', () => {
    teamOf('older', 1, OLD - 1)
    teamOf('worn', 2, OLD)
    teamOf('another build', 3, NEW, another())
    expect(from()).toEqual([{ atk: 2 }, 'worn'])
  })

  it('a saved build of the very pieces worn is the gear worn', () => {
    const { equippedArtifacts, equippedWeapon } = database.chars.get('Yelan')!
    const buildId = database.builds.new({
      name: 'as worn',
      characterKey: 'Yelan',
      weaponId: equippedWeapon,
      artifactIds: equippedArtifacts,
    })
    teamOf('as worn', 2, OLD, { buildType: 'real', buildId })
    teamOf('another build', 3, NEW, another())
    expect(from()).toEqual([{ atk: 2 }, 'as worn'])
  })

  it('then the team edited last', () => {
    teamOf('older', 1, OLD, another())
    teamOf('newer', 2, NEW, another())
    expect(from()).toEqual([{ atk: 2 }, 'newer'])
  })

  it('names no team that has no name', () => {
    const id = teamOf('some', 1, NEW)
    database.teams.set(id, { name: '' })
    expect(savedLoadout(database, 'Yelan', args.openTeamId)).toEqual({
      teamChar: expect.objectContaining({ bonusStats: { atk: 1 } }),
    })
  })

  it('then the last one made, in no team', () => {
    loadout(1)
    loadout(2)
    expect(from()).toEqual([{ atk: 2 }, undefined])
  })

  it('then none', () => {
    expect(from()).toBeUndefined()
  })
})

describe('a search with no open team', () => {
  const members: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']
  const boss = seasonShown('2026-12-24')!.bosses[0]!
  const settingOf = (over: Partial<SearchSetting> = {}): SearchSetting => {
    const snapshot = searchSnapshot(database, '', false)
    return {
      snapshot,
      work: snapshot.clone() as ArtCharDatabase,
      openTeamId: '',
      kqmTab: false,
      standard: args.standard,
      gender: args.gender,
      i18n: args.i18n,
      ...over,
    }
  }
  const prepared = async (setting: SearchSetting) => {
    const team = await prepareTeam(setting, members, {
      kind: 'library',
      text: text('HuTao', members.slice(1)),
      opener: '',
    })
    expect(team).toBeTypeOf('object')
    return team as CandidateTeam
  }

  it('no open team: the enemy given', async () => {
    const before = stored(database)
    const enemy = bossEnemy(boss, 'dire')
    const setting = settingOf({ enemy })
    const team = await prepared(setting)
    const made = setting.work.teams.get(team.teamId)!
    expect(made.enemyPreset).toBe(enemy.enemyPreset)
    expect(made.enemyOverride).toMatchObject(enemy.enemyOverride)
    expect(team.teamOpt.kqm!.enemy).toMatchObject(enemy)
    expect(team.own).toEqual(['HuTao', 'Yelan', 'Xingqiu'])
    for (const k of team.own)
      expect(team.sources[k]).toMatchObject({ kind: 'own', from: 'equipped' })
    expect(team.tc).toEqual(['Zhongli'])
    expect(team.timing).toBe('')
    expect(stored(database)).toBe(before)
  })

  it('no open team, no enemy: the default enemy', async () => {
    const setting = settingOf()
    const team = await prepared(setting)
    const made = setting.work.teams.get(team.teamId)!
    expect(made.enemyPreset).toBeUndefined()
    const enemyOverride = {
      enemyLevel: 100,
      enemyDefRed_: 0,
      enemyDefIgn_: 0,
      ...Object.fromEntries(
        allElementWithPhyKeys.map((e) => [`${e}_enemyRes_`, 10])
      ),
    }
    expect(made.enemyOverride).toEqual(enemyOverride)
    expect(made.conditional).toEqual({ resonance: {}, reaction: {} })
    const kqm = team.teamOpt.kqm!
    expect(kqm.enemy).toEqual({ enemyOverride })
    expect(kqm.teamConditional).toEqual({ resonance: {}, reaction: {} })
    expect(startsWithoutEnergy(made)).toBe(false)
    expect(startsWithoutEnergy(kqm.enemy)).toBe(false)
  })

  it('an enemy given in part has every stat: the damage is worked out from it', async () => {
    const setting = settingOf({ enemy: neutralEnemy('fearless', true) })
    const team = await prepared(setting)
    expect(team.teamOpt.kqm!.enemy).toEqual({
      enemyOverride: setting.work.teams.get(team.teamId)!.enemyOverride,
      fightSettings: { fullEnergy: false },
      freezeImmune: true,
    })
    expect(team.teamOpt.kqm!.enemy!.enemyOverride).toMatchObject({
      enemyLevel: 105,
      pyro_enemyRes_: 10,
    })
  })

  it('a Stygian boss drops no Energy: the Recharge asked for is more', async () => {
    const abyss = await prepared(settingOf())
    const stygian = await prepared(settingOf({ gameMode: 'stygian' }))
    const calculatorOf = ({ teamOpt }: typeof abyss) =>
      teamOpt.kqm!.energyCalculator!
    expect(calculatorOf(abyss).enemyParticles).toBe(9)
    expect(calculatorOf(stygian).enemyParticles).toBe(0)
    const needs = (of: typeof abyss) =>
      Object.values(calculateEnergyRecharge(members, calculatorOf(of)).targets)
    const [most, more] = [needs(abyss), needs(stygian)]
    expect(more.length).toBe(most.length)
    for (const [i, need] of more.entries())
      expect(need).toBeGreaterThanOrEqual(most[i]!)
    expect(more).not.toEqual(most)
  })

  it('the game mode given wins over the open tab’s, whose own is left as it is', () => {
    const setting = settingOf({
      gameMode: 'stygian',
      openTeamId: args.openTeamId,
    })
    const before = stored(setting.snapshot)
    const settings = candidateSettings(
      setting,
      { HuTao: { kind: 'tc', owned: false, constellation: 0 } },
      'HuTao',
      false
    )
    expect(settings.kqm!.energyCalculator!.enemyParticles).toBe(0)
    expect(stored(setting.snapshot)).toBe(before)
  })

  it('the enemy given wins over the open tab’s, whose own is left as it is', () => {
    const enemy = bossEnemy(boss, 'dire')
    const setting = settingOf({ enemy, openTeamId: args.openTeamId })
    const before = stored(setting.snapshot)
    const settings = candidateSettings(setting, {}, 'HuTao', false)
    expect(settings.kqm!.enemy!.enemyPreset).toBe(enemy.enemyPreset)
    expect(stored(setting.snapshot)).toBe(before)
  })

  it('a taken weapon is dealt to no TC member', async () => {
    database.chars.getWithInitWeapon('Zhongli')
    const lance = (key: 'FavoniusLance' | 'BlackTassel') =>
      database.weapons.new({
        key,
        level: 90,
        ascension: 6,
        refinement: 2,
        location: '',
        lock: false,
      })
    const taken = new Set([lance('FavoniusLance')])
    lance('BlackTassel')
    const dealt = async (over: Partial<SearchSetting>) =>
      (
        await prepared(settingOf(over))
      ).teamOpt.kqm!.lockedWeapons!.Zhongli!.map((w) => w.key)
    expect(await dealt({})).toContain('FavoniusLance')
    const without = await dealt({ taken })
    expect(without).toContain('BlackTassel')
    expect(without).not.toContain('FavoniusLance')
  })
})
