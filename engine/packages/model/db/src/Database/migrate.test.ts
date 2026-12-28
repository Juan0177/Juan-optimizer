/**
 * A backup from each older Genshin Optimizer version is read as today's data: each migration step
 * (migrateGOOD, dbVersion 20 to 25) on its own, then a whole 8.x backup imported into today's
 * database (characters, teams, optimize settings).
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { allLocationCharacterKeys } from '@genshin-optimizer/gi/consts'
import type { IGOOD } from '@genshin-optimizer/gi/good'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ArtCharDatabase } from './ArtCharDatabase'
import type { IGO } from './exim'
import { currentDBVersion, migrate, migrateGOOD } from './migrate'

type Lists = Record<string, Record<string, unknown>[] | undefined>
const lists = (good: object) => good as Lists

const migrated = (good: object) => migrateGOOD(good as IGOOD & IGO)

const character = (key: string, extra: object = {}) => ({
  key,
  level: 90,
  constellation: 0,
  ascension: 6,
  talent: { auto: 9, skill: 9, burst: 9 },
  ...extra,
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('migrateGOOD, step by step', () => {
  it('v20: the one Traveler becomes one per element, each with its own element’s targets', () => {
    const anemo = [{ name: 'anemo target', targets: [] }]
    const geo = [{ name: 'geo target', targets: [] }]
    const good = migrated({
      format: 'GOOD',
      version: 2,
      dbVersion: 19,
      characters: [
        character('Traveler', { customMultiTargets: { anemo, geo } }),
        character('Bennett'),
      ],
    })
    const keys = lists(good)['characters']!.map((c) => c['key'])
    expect(keys).not.toContain('Traveler')
    expect(keys).toContain('Bennett')
    for (const k of ['TravelerAnemo', 'TravelerGeo', 'TravelerElectro'])
      expect(keys).toContain(k)
    const byKey = Object.fromEntries(
      lists(good)['characters']!.map((c) => [c['key'], c])
    )
    expect(byKey['TravelerAnemo']!['customMultiTarget']).toEqual(anemo)
    expect(byKey['TravelerGeo']!['customMultiTarget']).toEqual(geo)
    expect(byKey['TravelerElectro']!['customMultiTarget']).toEqual([])
    expect(good.dbVersion).toBe(currentDBVersion)
  })

  it('v21: the old states list becomes its own entries, build settings keyed by id', () => {
    const good = migrated({
      dbVersion: 20,
      states: [
        { key: 'dbMeta', name: 'Old backup' },
        { key: 'ArtifactDisplay', effFilter: ['atk_'] },
        { key: 'WeaponDisplay', rarity: [5] },
        { key: 'CharacterDisplay', sortType: 'level' },
        { key: 'TabOptimize', threads: 4 },
        { key: 'charMeta_Bennett', description: 'support' },
      ],
      buildSettings: [{ key: 'Bennett', statFilters: {} }],
    }) as unknown as Record<string, unknown>
    expect(good['dbMeta']).toMatchObject({ name: 'Old backup' })
    expect(good['display_artifact']).toMatchObject({ effFilter: ['atk_'] })
    expect(good['display_weapon']).toMatchObject({ rarity: [5] })
    expect(good['display_character']).toMatchObject({ sortType: 'level' })
    expect(good['display_optimize']).toMatchObject({ threads: 4 })
    expect(good['charMetas']).toEqual([
      { key: 'charMeta_Bennett', description: 'support', id: 'Bennett' },
    ])
    expect(lists(good)['buildSettings']![0]!['id']).toBe('Bennett')
  })

  it('v22: a stat filter of one number becomes a list of enabled minimums', () => {
    const good = migrated({
      dbVersion: 21,
      buildSettings: [
        {
          id: 'Bennett',
          statFilters: { atk: 1500, enerRech_: 200, hp: [10, 20] },
        },
      ],
    })
    expect(lists(good)['buildSettings']![0]!['statFilters']).toEqual({
      '["basic","atk"]': [{ value: 1500, disabled: false }],
      '["basic","enerRech_"]': [{ value: 200, disabled: false }],
    })
  })

  it('v23: the locations a build could take from become those it may not', () => {
    const allowed = ['Bennett', 'Xiangling']
    const good = migrated({
      dbVersion: 22,
      buildSettings: [
        { id: 'Bennett', allowLocations: allowed },
        { id: 'Xiangling' },
      ],
    })
    const [bennett, xiangling] = lists(good)['buildSettings']!
    expect(bennett!['allowLocations']).toBeUndefined()
    expect(bennett!['excludedLocations']).toEqual(
      allLocationCharacterKeys.filter((l) => !allowed.includes(l))
    )
    expect(xiangling!['excludedLocations']).toBeUndefined()
  })

  it('v24: a character with a target or multi-target gets a team of its own, with its teammates', () => {
    const good = migrated({
      dbVersion: 23,
      characters: [
        character('Bennett', {
          hitMode: 'avgHit',
          conditional: { Bennett: { burst: 'on' } },
          customMultiTarget: [{ name: 'burst', targets: [] }],
          team: ['Xiangling', '', 'Xingqiu'],
          teamConditional: { Xiangling: { c6: 'on' } },
          bonusStats: {},
        }),
        character('Xiangling', { bonusStats: {} }),
      ],
      buildSettings: [
        { id: 'Bennett', optimizationTarget: ['burst', 'dmg'] },
        { id: 'Xiangling' },
      ],
    })
    const { teams, teamchars, optConfigs } = lists(good)
    expect(teams).toHaveLength(1)
    // (an empty slot, "", becomes a member with no key here; the import's validation drops it)
    expect(teams![0]).toMatchObject({
      name: 'Bennett Team',
      teamCharIds: ['teamchar_0', 'teamchar_1', 'teamchar_2', 'teamchar_3'],
    })
    expect(teamchars!.map((t) => t['key'])).toEqual([
      'Bennett',
      'Xiangling',
      '',
      'Xingqiu',
    ])
    expect(teamchars![0]).toMatchObject({
      optConfigId: 'optConfig_0',
      customMultiTargets: [{ name: 'burst', targets: [] }],
    })
    expect(teamchars![1]!['conditional']).toEqual({ c6: 'on' })
    expect(optConfigs).toEqual([
      { id: 'optConfig_0', optimizationTarget: ['burst', 'dmg'] },
    ])
  })

  it('v25: a team’s member ids become its loadouts, with their builds', () => {
    const good = migrated({
      dbVersion: 24,
      teams: [{ id: 'team_0', teamCharIds: ['teamchar_0', undefined, 'gone'] }],
      teamchars: [
        {
          id: 'teamchar_0',
          key: 'Bennett',
          buildType: 'tc',
          buildTcId: 'tc_0',
        },
      ],
    })
    expect(lists(good)['teams']![0]!['loadoutData']).toEqual([
      {
        teamCharId: 'teamchar_0',
        buildType: 'tc',
        buildTcId: 'tc_0',
        buildId: undefined,
        compare: undefined,
        compareType: undefined,
        compareBuildId: undefined,
        compareBuildTcId: undefined,
      },
      undefined,
      undefined,
    ])
  })

  it('leaves data already at a version alone, and refuses a newer one', () => {
    const good = migrated({
      dbVersion: currentDBVersion,
      characters: [character('Traveler')],
    })
    expect(lists(good)['characters']!.map((c) => c['key'])).toEqual([
      'Traveler',
    ])
    expect(() => migrated({ dbVersion: currentDBVersion + 1 })).toThrow(
      `Database version ${currentDBVersion + 1} is not supported`
    )
  })
})

describe('migrate, on the data this browser has', () => {
  it('an entry that can’t be read is left out, and the rest of an old database loads', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const storage = new SandboxStorage({})
    storage.setDBVersion(20)
    const kinds = [
      'state',
      'buildSetting',
      'char',
      'team',
      'teamchar',
      'buildTc',
      'build',
    ]
    for (const kind of kinds) storage.setString(`${kind}_cut`, '{"key":')
    storage.set('buildSetting_Bennett', { optimizationTarget: ['heal'] })
    storage.set(
      'char_Bennett',
      character('Bennett', { team: ['Xiangling', '', ''], teamConditional: {} })
    )

    const database = new ArtCharDatabase(1, storage)
    expect(storage.getDBVersion()).toBe(currentDBVersion)
    expect(database.chars.get('Bennett')?.level).toBe(90)
    expect(database.teams.values.map(({ name }) => name)).toEqual([
      'Bennett Team',
    ])
    for (const kind of kinds)
      expect(storage.getString(`broken_${kind}_cut`), kind).toBe('{"key":')
  })

  it('leaves data of a newer version alone', () => {
    const storage = new SandboxStorage({})
    storage.setDBVersion(currentDBVersion + 1)
    expect(() => migrate(storage)).toThrow(
      `Database version ${currentDBVersion + 1} is not supported`
    )
    expect(storage.getDBVersion()).toBe(currentDBVersion + 1)
  })
})

describe('a whole 8.x backup', () => {
  it('imports into today’s database: characters, a team per target, its settings in today’s shape', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    database.importGOOD(
      {
        format: 'GOOD',
        version: 2,
        source: 'Genshin Optimizer',
        dbVersion: 19,
        characters: [
          character('Traveler', { customMultiTargets: {} }),
          character('Bennett', {
            customMultiTarget: [{ name: 'burst', targets: [] }],
            team: ['Xiangling', '', ''],
            teamConditional: {},
            conditional: {},
            bonusStats: {},
            hitMode: 'avgHit',
          }),
          character('Xiangling'),
        ],
        weapons: [],
        artifacts: [],
        buildSettings: [
          {
            key: 'Bennett',
            statFilters: { enerRech_: 200 },
            allowLocations: ['Bennett'],
          },
        ],
      } as unknown as IGOOD & IGO,
      false,
      false,
      false
    )
    for (const key of ['TravelerAnemo', 'Bennett', 'Xiangling'] as const)
      expect(database.chars.get(key), key).toBeDefined()
    const teams = database.teams.values
    expect(teams.map((t) => t.name)).toEqual(['Bennett Team'])
    const members = teams[0]!.loadoutData.flatMap((l) =>
      l ? [database.teamChars.get(l.teamCharId)!.key] : []
    )
    expect(members).toEqual(['Bennett', 'Xiangling'])
    const bennett = database.teamChars.get(
      teams[0]!.loadoutData[0]!.teamCharId
    )!
    const opt = database.optConfigs.get(bennett.optConfigId)!
    expect(opt.statFilters).toEqual({
      '["basic","enerRech_"]': [{ value: 200, disabled: false }],
    })
    // (every location but Bennett's, kept to the characters the database has, never its own)
    expect([...opt.excludedLocations].sort()).toEqual(['Traveler', 'Xiangling'])
  })
})
