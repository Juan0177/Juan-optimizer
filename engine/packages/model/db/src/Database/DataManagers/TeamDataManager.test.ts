import {
  createMockStorage,
  DBLocalStorage,
  SandboxStorage,
} from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '../ArtCharDatabase'
import { initCharTC } from './BuildTcDataManager'
import { defLoadoutExportSetting, type LoadoutDatum, type Team } from './Team'
import { defaultTeamOptKqm, initTeamOpt } from './TeamOpt'

describe('export and import test', () => {
  const dbStorage = new DBLocalStorage(localStorage)
  const dbIndex = 1
  let database = new ArtCharDatabase(dbIndex, dbStorage)

  beforeEach(() => {
    dbStorage.clear()
    database = new ArtCharDatabase(dbIndex, dbStorage)
  })
  test('exim', () => {
    // Create a team [Raiden, null, bennett, null]

    const raidenId = database.teamChars.new('RaidenShogun', {
      optConfigId: database.optConfigs.new({
        optimizationTarget: ['test'],
      }),
    })
    database.builds.new({ characterKey: 'RaidenShogun' })
    database.buildTcs.new(initCharTC('RaidenShogun', 'EngulfingLightning'))
    expect(database.builds.forCharacter('RaidenShogun').length).toEqual(1)
    expect(database.buildTcs.forCharacter('RaidenShogun').length).toEqual(1)

    const bennettId = database.teamChars.new('Bennett')
    database.builds.new({ characterKey: 'Bennett' })
    database.buildTcs.new(initCharTC('Bennett', 'SapwoodBlade'))
    const teamId = database.teams.new({
      loadoutData: [
        { teamCharId: raidenId } as LoadoutDatum,
        undefined,
        { teamCharId: bennettId } as LoadoutDatum,
      ],
    })

    const dbTeam = database.teams.get(teamId)!
    expect(dbTeam).toBeTruthy()
    expect(dbTeam.loadoutData[0]?.teamCharId).toEqual(raidenId)
    expect(dbTeam.loadoutData[2]?.teamCharId).toEqual(bennettId)

    const exp = database.teams.export(teamId, [
      {
        convertbuilds: [],
        convertEquipped: true,
        convertTcBuilds: [],
        exportCustomMultiTarget: [],
      },
      {
        convertbuilds: [],
        convertEquipped: true,
        convertTcBuilds: [],
        exportCustomMultiTarget: [],
      },
      {
        convertbuilds: [],
        convertEquipped: true,
        convertTcBuilds: [],
        exportCustomMultiTarget: [],
      },
    ])
    expect(exp).toBeTruthy()
    expect((exp as any).loadoutData[0].key).toEqual('RaidenShogun')
    expect((exp as any).loadoutData[0].optConfig.optimizationTarget).toEqual([
      'test',
    ])

    let res: object | undefined
    expect(() => {
      const json = JSON.stringify(exp)
      res = JSON.parse(json)
    }).not.toThrow()
    expect(res).toBeTruthy()
    const importTeamId = database.teams.import(exp)
    const importTeam = database.teams.get(importTeamId)!
    expect(importTeam).toBeTruthy()

    const raidenTeamChar = database.teamChars.get(
      importTeam.loadoutData[0]?.teamCharId
    )
    expect(raidenTeamChar?.key).toEqual('RaidenShogun')
    expect(database.buildTcs.forCharacter('RaidenShogun').length).toEqual(2)
    expect(
      database.optConfigs.get(raidenTeamChar?.optConfigId)?.optimizationTarget
    ).toEqual(['test'])
    const bennettTeamChar = database.teamChars.get(
      importTeam.loadoutData[2]?.teamCharId
    )
    expect(bennettTeamChar?.key).toEqual('Bennett')
    expect(database.buildTcs.forCharacter('Bennett').length).toEqual(2)
  })

  test('keeps KQM Custom rolls through a reload, a team’s export and import, and the database’s', () => {
    const own = {
      subs: { critRate_: 10, critDMG_: 20, atk_: 5, enerRech_: 4 },
      highest: true as const,
    }
    // (the team's Custom, one member's own, and one saved before as wanted rolls)
    const kqm = {
      ...defaultTeamOptKqm,
      standard: { subs: { critRate_: 8, critDMG_: 16 } },
      memberStandards: { Bennett: own, RaidenShogun: 35 },
    }
    const teamCharId = database.teamChars.new('Bennett')
    const teamId = database.teams.new({
      loadoutData: [{ teamCharId } as LoadoutDatum],
      teamOpt: { ...initTeamOpt(), kqm },
    })
    const kqmOf = (db: ArtCharDatabase, id: string) =>
      db.teams.get(id)?.teamOpt?.kqm
    expect(kqmOf(database, teamId)).toEqual(kqm)
    expect(kqmOf(new ArtCharDatabase(dbIndex, dbStorage), teamId)).toEqual(kqm)
    // (each as its file: JSON)
    const file = JSON.parse(
      JSON.stringify(database.teams.export(teamId, [defLoadoutExportSetting()]))
    )
    expect(file.teamOpt.kqm).toEqual(kqm)
    expect(kqmOf(database, database.teams.import(file))).toEqual(kqm)
    const good = JSON.parse(JSON.stringify(database.exportGOOD()))
    const other = new ArtCharDatabase(dbIndex, new SandboxStorage())
    other.importGOOD(good, false, false, false)
    expect(kqmOf(other, teamId)).toEqual(kqm)
  })

  test('migrates saved rotations and preserves both tabs across duplicate and transfer', () => {
    const teamCharId = database.teamChars.new('Bennett')
    const legacyId = 'team_0'
    database.teams.set(legacyId, {
      loadoutData: [{ teamCharId } as LoadoutDatum],
    })
    localStorage.setItem('teamOptRotationText_team_0', 'Bennett E N3')
    localStorage.setItem('teamOptRotationText_team_0_kqm', 'Bennett Q')
    localStorage.setItem('teamOptRotationOpener_team_0_kqm', 'Bennett E')
    localStorage.setItem('teamOptRotationText_team_9', 'Deleted team')
    const others = vi.fn(() => [])
    database.teams.migrateLocalRotations(createMockStorage(), others)
    expect(others).not.toHaveBeenCalled()
    const migration = database.teams.migrateLocalRotations(localStorage)
    expect(migration.migrated.map(({ key }) => key)).toContain(
      'teamOptRotationText_team_0'
    )
    // (a deleted team's rotation is dropped, not left for the user to assign)
    expect(migration.migrated.map(({ key }) => key)).toContain(
      'teamOptRotationText_team_9'
    )
    expect(localStorage.getItem('teamOptRotationText_team_0')).toBe(
      'Bennett E N3'
    )
    database.teams.setRotationField(legacyId, 'Draft', 'Bennett E')

    const copy = database.teams.duplicate(legacyId)
    const imported = database.teams.import(
      database.teams.export(legacyId, [defLoadoutExportSetting()])
    )
    for (const id of [copy, imported]) {
      expect(id).toBeTruthy()
      expect(database.teams.getRotationField(id, 'Text')).toBe('Bennett E N3')
      expect(database.teams.getRotationField(id, 'Draft')).toBeUndefined()
      expect(database.teams.getRotationField(`${id}_kqm`, 'Text')).toBe(
        'Bennett Q'
      )
      expect(database.teams.getRotationField(`${id}_kqm`, 'Opener')).toBe(
        'Bennett E'
      )
    }
    database.teams.remove(legacyId)
    expect(database.teams.getRotationField(legacyId, 'Text')).toBeUndefined()
    expect(
      database.teams.getRotationField(database.teams.new(), 'Text')
    ).toBeUndefined()
  })

  test('gives a team its rotation after a member change, and keeps what the team already has', () => {
    const teamCharId = database.teamChars.new('Bennett')
    database.teams.set('team_0', {
      loadoutData: [{ teamCharId } as LoadoutDatum],
    })
    database.teams.setRotationField('team_0_kqm', 'Text', 'Bennett Q')
    localStorage.setItem('teamOptRotationText_team_0', 'Xiangling E Q')
    localStorage.setItem('teamOptRotationText_team_0_kqm', 'Bennett E')
    localStorage.setItem('teamOptRotationOpener_team_0', 'swap')

    database.teams.migrateLocalRotations(localStorage)
    expect(database.teams.getRotationField('team_0', 'Text')).toBe(
      'Xiangling E Q'
    )
    expect(database.teams.getRotationField('team_0', 'Opener')).toBe('swap')
    expect(database.teams.getRotationField('team_0_kqm', 'Text')).toBe(
      'Bennett Q'
    )
  })

  test('a team ID shared by two slots: a rotation naming members goes to the slot that has them, one naming nobody to both', () => {
    const backup = new ArtCharDatabase(2, new SandboxStorage())
    const legacyId = 'team_0'
    const bennett = database.teamChars.new('Bennett')
    const xiangling = backup.teamChars.new('Xiangling')
    database.teams.set(legacyId, {
      loadoutData: [{ teamCharId: bennett } as LoadoutDatum],
    })
    backup.teams.set(legacyId, {
      loadoutData: [{ teamCharId: xiangling } as LoadoutDatum],
    })
    const textKey = 'teamOptRotationText_team_0'
    const ambiguousKey = 'teamOptRotationTiming_team_0_kqm'
    localStorage.setItem(textKey, 'Xiangling E')
    localStorage.setItem(ambiguousKey, '{"edits":{}}')

    const migration = database.teams.migrateLocalRotations(localStorage, () => [
      backup.teams,
    ])
    expect(migration.migrated.map(({ key }) => key).sort()).toEqual(
      [ambiguousKey, textKey].sort()
    )
    expect(backup.teams.getRotationField(legacyId, 'Text')).toBe('Xiangling E')
    expect(database.teams.getRotationField(legacyId, 'Text')).toBeUndefined()
    for (const teams of [database.teams, backup.teams])
      expect(teams.getRotationField(`${legacyId}_kqm`, 'Timing')).toBe(
        '{"edits":{}}'
      )
    expect(localStorage.getItem(textKey)).toBe('Xiangling E')
    expect(localStorage.getItem(ambiguousKey)).toBe('{"edits":{}}')
  })

  test('rejects an invalid member before importing a valid member or its configuration', () => {
    expect(
      database.teams.import({
        name: 'Invalid team',
        loadoutData: [{ key: 'Bennett' }, { key: 'InvalidCharacter' }],
      })
    ).toBe('')
    expect(database.teams.keys).toHaveLength(0)
    expect(database.teamChars.keys).toHaveLength(0)
    expect(database.optConfigs.keys).toHaveLength(0)
    expect(database.chars.keys).toHaveLength(0)
  })

  test('updates Last edit for team changes and leaves it alone for draft changes', () => {
    const id = database.teams.new({ lastEdit: 1 })
    database.teams.setRotationField(id, 'Draft', 'Bennett E')
    database.teams.initializeSettings(id, (team) => {
      team.enemyHp = 1000
    })
    expect(database.teams.get(id)?.lastEdit).toBe(1)
    database.teams.set(id, { name: 'Edited name' })
    expect(database.teams.get(id)?.lastEdit).toBeGreaterThan(1)
  })

  test('keeps where an imported team came from: its site, an https link, the characters it added', () => {
    const teamId = database.teams.new({
      importedFrom: {
        name: 'Example calcs',
        url: 'javascript:alert(1)',
        added: ['Bennett', 'NotACharacter' as never],
      },
    })
    expect(database.teams.get(teamId)?.importedFrom).toEqual({
      name: 'Example calcs',
      added: ['Bennett'],
    })
    database.teams.set(teamId, {
      importedFrom: { url: 'https://example.com/team' },
    })
    expect(database.teams.get(teamId)?.importedFrom).toEqual({
      url: 'https://example.com/team',
    })
    expect(
      database.teams.get(database.teams.new({}))?.importedFrom
    ).toBeUndefined()
  })

  test('deleting loadout does not delete builds', () => {
    const teamCharId = database.teamChars.new('HuTao')
    database.builds.new({ characterKey: 'HuTao' })
    database.buildTcs.new(initCharTC('HuTao', 'StaffOfHoma'))
    expect(database.builds.forCharacter('HuTao').length).toEqual(1)
    expect(database.buildTcs.forCharacter('HuTao').length).toEqual(1)

    database.teamChars.remove(teamCharId)

    expect(database.builds.forCharacter('HuTao').length).toEqual(1)
    expect(database.buildTcs.forCharacter('HuTao').length).toEqual(1)
  })

  test('entriesForCharacter sorts srcTeamCharId builds first', () => {
    const loadoutA = database.teamChars.new('Xiangling')
    const loadoutB = database.teamChars.new('Xiangling')
    const id1 = database.builds.new({ characterKey: 'Xiangling' })
    const id2 = database.builds.new({
      characterKey: 'Xiangling',
      srcTeamCharId: loadoutB,
    })
    const id3 = database.builds.new({
      characterKey: 'Xiangling',
      srcTeamCharId: loadoutA,
    })

    expect(
      database.builds
        .entriesForCharacter('Xiangling', loadoutA)
        .map(([id]) => id)
    ).toEqual([id3, id1, id2])

    const tcId1 = database.buildTcs.new(initCharTC('Xiangling', 'StaffOfHoma'))
    const tcId2 = database.buildTcs.new({
      ...initCharTC('Xiangling', 'StaffOfHoma'),
      srcTeamCharId: loadoutB,
    })
    const tcId3 = database.buildTcs.new({
      ...initCharTC('Xiangling', 'StaffOfHoma'),
      srcTeamCharId: loadoutA,
    })
    expect(
      database.buildTcs
        .entriesForCharacter('Xiangling', loadoutA)
        .map(([id]) => id)
    ).toEqual([tcId3, tcId1, tcId2])
  })

  test('two loadouts for same character can reference same build', () => {
    const loadoutA = database.teamChars.new('Xiangling')
    const loadoutB = database.teamChars.new('Xiangling')
    database.builds.new({ characterKey: 'Xiangling' })
    const buildId = database.builds.keys[0]!

    const teamId = database.teams.new({
      loadoutData: [
        {
          teamCharId: loadoutA,
          buildType: 'real',
          buildId,
        } as LoadoutDatum,
        {
          teamCharId: loadoutB,
          buildType: 'real',
          buildId,
        } as LoadoutDatum,
      ],
    })

    const team = database.teams.get(teamId)!
    expect(team.loadoutData[0]?.buildId).toEqual(buildId)
    expect(team.loadoutData[1]?.buildId).toEqual(buildId)
  })
})

describe('team versions (versionOf)', () => {
  const team = (database: ArtCharDatabase, keys: string[]) =>
    database.teams.new({
      loadoutData: keys.map((k) => ({
        teamCharId: database.teamChars.new(k as never),
      })) as LoadoutDatum[],
    })
  it('keeps the link, never to itself or to something else than a team id', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const root = team(database, ['Sandrone', 'Anastasya'])
    const version = team(database, ['Sandrone', 'Odette'])
    expect(database.teams.set(version, { versionOf: root })).toBe(true)
    expect(database.teams.get(version)?.versionOf).toBe(root)
    database.teams.set(version, { versionOf: version })
    expect(database.teams.get(version)?.versionOf).toBeUndefined()
    database.teams.set(version, { versionOf: 'nope' as string })
    expect(database.teams.get(version)?.versionOf).toBeUndefined()
  })
  it('a deleted original leaves its versions as teams of their own', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const root = team(database, ['Sandrone', 'Anastasya'])
    const version = team(database, ['Sandrone', 'Odette'])
    const other = team(database, ['Mitya', 'Odette'])
    database.teams.set(version, { versionOf: root })
    database.teams.set(other, { versionOf: version })
    database.teams.remove(root)
    expect(database.teams.get(version)).toBeDefined()
    expect(database.teams.get(version)?.versionOf).toBeUndefined()
    expect(database.teams.get(other)?.versionOf).toBe(version)
  })
  it('is left out of a team export and of an import', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const root = team(database, ['Sandrone', 'Anastasya'])
    const version = team(database, ['Sandrone', 'Odette'])
    database.teams.set(version, { versionOf: root })
    const exported = database.teams.export(version, [
      defLoadoutExportSetting(),
      defLoadoutExportSetting(),
    ])
    expect('versionOf' in exported).toBe(false)
    const imported = database.teams.import({ ...exported, versionOf: root })
    expect(imported).not.toBe('')
    expect(database.teams.get(imported)?.versionOf).toBeUndefined()
  })
  it('goes along with its original’s export when asked for, and is linked to it in another database', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const root = team(database, ['Mavuika', 'Bennett'])
    const [mavuika] = database.teams.get(root)!.loadoutData
    const build = (name: string) =>
      database.buildTcs.new({
        ...initCharTC('Mavuika', 'AThousandBlazingSuns'),
        characterKey: 'Mavuika',
        name,
      } as never)
    const on = (buildTcId: string) =>
      ({ ...mavuika, buildType: 'tc', buildTcId }) as LoadoutDatum
    const [first, second] = [build('first'), build('second')]
    database.teams.set(root, (t) => {
      t.name = 'Mavuika'
      t.loadoutData[0] = on(first)
    })
    const version = (buildTcId: string, more: object) => {
      const id = team(database, ['Xilonen'])
      const [xilonen] = database.teams.get(id)!.loadoutData
      database.teams.set(id, {
        versionOf: root,
        loadoutData: [on(buildTcId), xilonen],
        ...more,
      } as never)
      return id
    }
    const versions = [
      version(second, { name: 'C2', versionCons: { Mavuika: 2 } }),
      version(first, { name: 'Shown', showInTeams: true }),
    ]
    const settings = (id: string) =>
      database.teams.get(id)!.loadoutData.map((datum) => ({
        ...defLoadoutExportSetting(),
        convertTcBuilds: datum?.buildTcId ? [datum.buildTcId] : [],
      }))
    const file = JSON.parse(
      JSON.stringify(
        database.teams.export(
          root,
          settings(root),
          versions.map((teamId) => ({ teamId, settings: settings(teamId) }))
        )
      )
    )
    const other = new ArtCharDatabase(1, new SandboxStorage())
    const imported = other.teams.import(file)
    const family = other.teams.keys.filter((id) => id !== imported)
    expect(other.teams.get(imported)?.name).toBe('Mavuika (Imported)')
    expect(family.map((id) => other.teams.get(id))).toMatchObject([
      { name: 'C2', versionOf: imported, versionCons: { Mavuika: 2 } },
      { name: 'Shown', versionOf: imported, showInTeams: true },
    ])
    const played = [imported, ...family].map(
      (id) => other.teams.get(id)!.loadoutData[0]!
    )
    // (one loadout, as they share it here, with each build once)
    expect(new Set(played.map((d) => d.teamCharId)).size).toBe(1)
    expect(played.map((d) => other.buildTcs.get(d.buildTcId)?.name)).toEqual([
      'first',
      'second',
      'first',
    ])
    expect(other.buildTcs.keys).toHaveLength(2)
    expect(other.teamChars.keys).toHaveLength(database.teamChars.keys.length)
  })
  it('a version that can’t be read leaves the rest of its file', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const root = team(database, ['Mavuika', 'Bennett'])
    const exported = database.teams.export(root, [
      defLoadoutExportSetting(),
      defLoadoutExportSetting(),
    ])
    const count = database.teams.keys.length
    const versions = [null, 5, {}, { loadoutData: [{ key: 'Nobody' }] }]
    expect(database.teams.import({ ...exported, versions })).not.toBe('')
    expect(database.teams.keys).toHaveLength(count + 1)
    expect(database.teams.import({ versions: [exported] })).toBe('')
    expect(database.teams.keys).toHaveLength(count + 1)
  })
  it('a duplicated version is a version of the same original', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const root = team(database, ['Sandrone', 'Anastasya'])
    const version = team(database, ['Sandrone', 'Odette'])
    database.teams.set(version, { versionOf: root })
    expect(
      database.teams.get(database.teams.duplicate(version))?.versionOf
    ).toBe(root)
    expect(
      database.teams.get(database.teams.duplicate(root))?.versionOf
    ).toBeUndefined()
  })
  it('hides versions from the main Teams tab unless showInTeams is enabled', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const root = team(database, ['Mavuika', 'Bennett'])
    const version = team(database, ['Mavuika', 'Xilonen'])
    database.teams.set(version, { versionOf: root })
    expect(database.teams.isHiddenVersion(root)).toBe(false)
    expect(database.teams.isHiddenVersion(version)).toBe(true)
    expect(database.teams.get(version)?.showInTeams).toBeUndefined()

    // Non-versions cannot persist showInTeams
    database.teams.set(root, { showInTeams: true })
    expect(database.teams.get(root)?.showInTeams).toBeUndefined()

    // Opting in shows the version in Teams
    database.teams.set(version, { showInTeams: true })
    expect(database.teams.get(version)?.showInTeams).toBe(true)
    expect(database.teams.isHiddenVersion(version)).toBe(false)

    // Export/import strips showInTeams
    const exported = database.teams.export(version, [
      defLoadoutExportSetting(),
      defLoadoutExportSetting(),
    ])
    expect('showInTeams' in exported).toBe(false)
    const imported = database.teams.import({ ...exported, showInTeams: true })
    expect(database.teams.get(imported)?.showInTeams).toBeUndefined()

    // Deleting the original detaches and clears showInTeams
    database.teams.remove(root)
    expect(database.teams.get(version)?.versionOf).toBeUndefined()
    expect(database.teams.get(version)?.showInTeams).toBeUndefined()
    expect(database.teams.isHiddenVersion(version)).toBe(false)
  })
})

describe('the attacks of a member who left the team', () => {
  const hit = { path: ['normal', '0'], hits: 1, hitMode: 'avgHit' } as const
  const withAttacks = (keys: string[]) => ({
    ...initTeamOpt(),
    attacks: Object.fromEntries(keys.map((k) => [k, [hit]])),
    kqm: {
      ...defaultTeamOptKqm,
      attacks: Object.fromEntries(keys.map((k) => [k, [hit]])),
    },
  })
  const keysOf = (attacks: object | undefined) => Object.keys(attacks ?? {})
  const setup = () => {
    const storage = new SandboxStorage()
    const database = new ArtCharDatabase(1, storage)
    const xiangling = database.teamChars.new('Xiangling')
    const bennett = database.teamChars.new('Bennett')
    const teamId = database.teams.new({
      loadoutData: [
        { teamCharId: xiangling },
        { teamCharId: bennett },
      ] as LoadoutDatum[],
      teamOpt: withAttacks(['Xiangling', 'Bennett', 'Valeriy']) as never,
    })
    return { storage, database, teamId, xiangling, bennett }
  }

  it('are dropped, on Team optimize and on the KQM tab', () => {
    const { database, teamId } = setup()
    const teamOpt = database.teams.get(teamId)!.teamOpt!
    expect(keysOf(teamOpt.attacks)).toEqual(['Xiangling', 'Bennett'])
    expect(keysOf(teamOpt.kqm?.attacks)).toEqual(['Xiangling', 'Bennett'])
  })

  it('go with a member swapped for another', () => {
    const { database, teamId, xiangling } = setup()
    const chongyun = database.teamChars.new('Chongyun')
    database.teams.set(teamId, {
      loadoutData: [
        { teamCharId: xiangling },
        { teamCharId: chongyun },
      ] as LoadoutDatum[],
    })
    const teamOpt = database.teams.get(teamId)!.teamOpt!
    expect(keysOf(teamOpt.attacks)).toEqual(['Xiangling'])
    expect(keysOf(teamOpt.kqm?.attacks)).toEqual(['Xiangling'])
  })

  it('are dropped from a team saved before (as it loads)', () => {
    const { storage, teamId } = setup()
    const saved = storage.get(teamId) as { teamOpt: object }
    storage.set(teamId, {
      ...saved,
      teamOpt: withAttacks(['Xiangling', 'Bennett', 'Faruzan']),
    })
    const teamOpt = new ArtCharDatabase(1, storage).teams.get(teamId)!.teamOpt!
    expect(keysOf(teamOpt.attacks)).toEqual(['Xiangling', 'Bennett'])
    expect(keysOf(teamOpt.kqm?.attacks)).toEqual(['Xiangling', 'Bennett'])
  })

  it('keeps the members’ attacks through an export and import, and a team without members keeps them all', () => {
    const { database, teamId } = setup()
    const exported = database.teams.export(teamId, [
      defLoadoutExportSetting(),
      defLoadoutExportSetting(),
      defLoadoutExportSetting(),
      defLoadoutExportSetting(),
    ])
    const imported = database.teams.import(exported)
    expect(keysOf(database.teams.get(imported)!.teamOpt!.attacks)).toEqual([
      'Xiangling',
      'Bennett',
    ])
    const empty = database.teams.new({
      teamOpt: withAttacks(['Xiangling', 'Valeriy']) as never,
    })
    expect(keysOf(database.teams.get(empty)!.teamOpt!.attacks)).toEqual([
      'Xiangling',
      'Valeriy',
    ])
  })

  it('leaves a team with only its members’ attacks as it is (the same settings)', () => {
    const { database, teamId } = setup()
    const before = database.teams.get(teamId)!.teamOpt
    database.teams.set(teamId, { name: 'Renamed' })
    expect(database.teams.get(teamId)!.teamOpt).toBe(before)
  })

  it.each([
    'set',
    'initializeSettings',
  ] as const)('keeps what a change (%s) left as it was the same objects', (how) => {
    const { storage, database, teamId } = setup()
    const before = database.teams.get(teamId)!
    const change = (team: Team) => {
      const teamOpt = structuredClone(team.teamOpt!)
      teamOpt.attacks.Bennett![0].hits = 3
      team.teamOpt = teamOpt
    }
    database.teams[how](teamId, change)
    const after = database.teams.get(teamId)!
    expect(after.teamOpt!.attacks.Bennett![0].hits).toBe(3)
    expect(before.teamOpt!.attacks.Bennett![0].hits).toBe(1)
    expect(after.teamOpt!.attacks.Xiangling).toBe(
      before.teamOpt!.attacks.Xiangling
    )
    expect(after.teamOpt!.kqm).toBe(before.teamOpt!.kqm)
    expect(after.loadoutData).toBe(before.loadoutData)
    expect(after.enemyOverride).toBe(before.enemyOverride)
    expect(new ArtCharDatabase(1, storage).teams.get(teamId)).toEqual(after)
  })
})

describe('members moved to other places', () => {
  const byHand = { path: ['normal', '0'], hits: 1, hitMode: 'avgHit' }
  const setup = (attack: object = byHand, settings: object = {}) => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const [xiangling, bennett, xingqiu] = (
      ['Xiangling', 'Bennett', 'Xingqiu'] as const
    ).map((key) => ({ teamCharId: database.teamChars.new(key) }))
    const teamId = database.teams.new({
      lastEdit: 5,
      loadoutData: [xiangling, bennett, undefined, xingqiu] as LoadoutDatum[],
      teamOpt: {
        ...initTeamOpt(),
        attacks: { Xiangling: [attack] },
        kqm: { ...defaultTeamOptKqm, attacks: { Bennett: [attack] } },
        ...settings,
      } as never,
    })
    return {
      database,
      teamId,
      move: (order: number[]) => database.teams.moveMembers(teamId, order),
      members: () =>
        database.teams
          .get(teamId)!
          .loadoutData.map(
            (datum) => datum && database.teamChars.get(datum.teamCharId)!.key
          ),
      onField: () => {
        const { onField, kqm } = database.teams.get(teamId)!.teamOpt!
        return [onField, kqm!.onField]
      },
    }
  }

  it('stand in the new order, which is no edit of the team', () => {
    const { database, teamId, move, members } = setup()
    expect(move([3, 0, 1, 2])).toBe(true)
    expect(members()).toEqual(['Xingqiu', 'Xiangling', 'Bennett', undefined])
    // (the first place is never empty)
    move([3, 1, 0, 2])
    expect(members()).toEqual(['Xiangling', undefined, 'Xingqiu', 'Bennett'])
    expect(database.teams.get(teamId)!.lastEdit).toBe(5)
  })

  it('leave who is on the field for attacks entered by hand, on either tab', () => {
    const { move, onField } = setup()
    move([1, 0, 2, 3])
    expect(onField()).toEqual(['Xiangling', 'Xiangling'])
    move([1, 0, 2, 3])
    expect(onField()).toEqual([undefined, undefined])

    const chosen = setup(byHand, { onField: 'Bennett' })
    chosen.move([3, 0, 1, 2])
    expect(chosen.onField()).toEqual(['Bennett', 'Xiangling'])
    chosen.move([2, 1, 0, 3])
    expect(chosen.onField()).toEqual([undefined, 'Xiangling'])
  })

  it('change no settings when every attack says who is on the field', () => {
    const { database, teamId, move } = setup({ ...byHand, onField: 'Bennett' })
    const before = database.teams.get(teamId)!.teamOpt
    move([1, 0, 2, 3])
    // (the same object: a page draws nothing of it again)
    expect(database.teams.get(teamId)!.teamOpt).toBe(before)
  })

  it.each([
    [[0, 1, 2]],
    [[0, 0, 1, 2]],
    [[1, 2, 3, 4]],
  ])('stay where they are for %j, which is not an order of the places', (order) => {
    const { move, members } = setup()
    const before = members()
    expect(move(order)).toBe(false)
    expect(members()).toEqual(before)
  })
})

describe('a slot’s own settings', () => {
  const setup = (datum: Partial<LoadoutDatum>) => {
    const storage = new SandboxStorage()
    const database = new ArtCharDatabase(1, storage)
    const teamCharId = database.teamChars.new('Xiangling')
    const other = database.builds.new({ characterKey: 'Bennett' })
    const buildTcId = database.buildTcs.new(
      initCharTC('Xiangling', 'DragonsBane')
    )
    const teamId = database.teams.new({
      loadoutData: [
        { teamCharId, compareBuildTcId: buildTcId, ...datum },
      ] as LoadoutDatum[],
    })
    const slot = () => database.teams.get(teamId)!.loadoutData[0]!
    return { storage, database, teamId, teamCharId, other, buildTcId, slot }
  }

  it('compare with a build of the character’s, else with the equipped one', () => {
    const { database, teamId, other, buildTcId, slot } = setup({
      compare: true,
      compareType: 'tc',
    })
    expect(slot()).toMatchObject({
      compare: true,
      compareType: 'tc',
      compareBuildTcId: buildTcId,
    })
    // (another character's build is none of its own)
    database.teams.set(teamId, (team) => {
      team.loadoutData[0]!.compareType = 'real'
      team.loadoutData[0]!.compareBuildId = other
    })
    expect(slot()).toMatchObject({
      compareType: 'equipped',
      compareBuildId: '',
    })
    database.teams.set(teamId, (team) => {
      team.loadoutData[0]!.compareType = 'tc'
    })
    database.buildTcs.remove(buildTcId)
    expect(slot()).toMatchObject({
      compareType: 'equipped',
      compareBuildTcId: '',
    })
  })
})
