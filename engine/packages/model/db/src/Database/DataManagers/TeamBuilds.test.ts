import { DBLocalStorage } from '@genshin-optimizer/common/database'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase } from '../ArtCharDatabase'
import { initCharTC, wornSlots } from './BuildTcDataManager'
import type { LoadoutDatum } from './Team'
import { defLoadoutExportSetting } from './Team'
import { restorePreviousBuild } from './teamLoadouts'

const dbStorage = new DBLocalStorage(localStorage)
let database = new ArtCharDatabase(1, dbStorage)
beforeEach(() => {
  dbStorage.clear()
  database = new ArtCharDatabase(1, dbStorage)
})

const slot = (teamCharId: string, data: Partial<LoadoutDatum> = {}) =>
  ({ teamCharId, ...data }) as LoadoutDatum
const datum = (teamId: string, index = 0) =>
  database.teams.get(teamId)!.loadoutData[index]!

describe('the build a member goes back to from a theorycraft build', () => {
  it('remembers the saved build it was on, and goes back to it', () => {
    const loadout = database.teamChars.new('Bennett')
    const buildId = database.builds.new({ characterKey: 'Bennett' })
    const tcId = database.buildTcs.new(initCharTC('Bennett', 'SapwoodBlade'))
    const teamId = database.teams.new({
      loadoutData: [slot(loadout, { buildType: 'real', buildId })],
    })
    database.teams.setLoadoutDatum(teamId, loadout, {
      buildType: 'tc',
      buildTcId: tcId,
    })
    expect(datum(teamId).previousBuild).toEqual({ buildType: 'real', buildId })
    restorePreviousBuild(database, teamId, loadout)
    expect(datum(teamId)).toMatchObject({ buildType: 'real', buildId })
    // (off theorycraft, nothing to go back to is kept)
    expect(datum(teamId).previousBuild).toBeUndefined()
  })

  it('keeps it from one theorycraft build to another, and is Equipped when the saved build is gone', () => {
    const loadout = database.teamChars.new('Bennett')
    const buildId = database.builds.new({ characterKey: 'Bennett' })
    const tc1 = database.buildTcs.new(initCharTC('Bennett', 'SapwoodBlade'))
    const tc2 = database.buildTcs.new(initCharTC('Bennett', 'SapwoodBlade'))
    const teamId = database.teams.new({
      loadoutData: [slot(loadout, { buildType: 'real', buildId })],
    })
    database.teams.setLoadoutDatum(teamId, loadout, {
      buildType: 'tc',
      buildTcId: tc1,
    })
    database.teams.setLoadoutDatum(teamId, loadout, { buildTcId: tc2 })
    expect(datum(teamId).previousBuild).toEqual({ buildType: 'real', buildId })
    database.builds.remove(buildId)
    expect(datum(teamId).previousBuild).toEqual({
      buildType: 'equipped',
      buildId: '',
    })
    restorePreviousBuild(database, teamId, loadout)
    expect(datum(teamId).buildType).toEqual('equipped')
  })

  it('is each team’s own when two teams share the loadout', () => {
    const loadout = database.teamChars.new('Bennett')
    const buildId = database.builds.new({ characterKey: 'Bennett' })
    const tcId = database.buildTcs.new(initCharTC('Bennett', 'SapwoodBlade'))
    const onSaved = database.teams.new({
      loadoutData: [slot(loadout, { buildType: 'real', buildId })],
    })
    const onEquipped = database.teams.new({ loadoutData: [slot(loadout)] })
    for (const teamId of [onSaved, onEquipped])
      database.teams.setLoadoutDatum(teamId, loadout, {
        buildType: 'tc',
        buildTcId: tcId,
      })
    expect(datum(onSaved).previousBuild?.buildType).toEqual('real')
    expect(datum(onEquipped).previousBuild?.buildType).toEqual('equipped')
  })

  it('is Equipped for a member that started on theorycraft (an imported team)', () => {
    const loadout = database.teamChars.new('Bennett')
    const tcId = database.buildTcs.new(initCharTC('Bennett', 'SapwoodBlade'))
    const teamId = database.teams.new({
      loadoutData: [slot(loadout, { buildType: 'tc', buildTcId: tcId })],
    })
    expect(datum(teamId).previousBuild).toBeUndefined()
    restorePreviousBuild(database, teamId, loadout)
    expect(datum(teamId).buildType).toEqual('equipped')
  })
})

describe('duplicating a team', () => {
  it('shares the loadouts by default (as a KQM version does)', () => {
    const loadout = database.teamChars.new('Bennett')
    const teamId = database.teams.new({ loadoutData: [slot(loadout)] })
    const copyId = database.teams.duplicate(teamId)
    expect(datum(copyId).teamCharId).toEqual(loadout)
  })

  it('gives the copy loadouts of its own on request, keeping names, settings and builds', () => {
    const loadout = database.teamChars.new('Bennett', {
      name: 'Burst support',
      conditional: { Bennett: { c6: 'on' } },
    })
    const optConfigId = database.teamChars.get(loadout)!.optConfigId
    database.optConfigs.set(optConfigId, { optimizationTarget: ['x'] })
    const buildId = database.builds.new({ characterKey: 'Bennett' })
    const teamId = database.teams.new({
      loadoutData: [
        slot(loadout, { buildType: 'real', buildId }),
        undefined,
        slot(loadout),
      ],
    })
    const configs = database.optConfigs.keys.length
    const copyId = database.teams.duplicate(teamId, { isolateLoadouts: true })
    const copied = datum(copyId)
    expect(copied.teamCharId).not.toEqual(loadout)
    expect(copied).toMatchObject({ buildType: 'real', buildId })
    // (one loadout in two slots stays one loadout)
    expect(database.teams.get(copyId)!.loadoutData[2]?.teamCharId).toEqual(
      copied.teamCharId
    )
    const copy = database.teamChars.get(copied.teamCharId)!
    expect(copy.name).toEqual('Burst support')
    expect(copy.conditional).toEqual({ Bennett: { c6: 'on' } })
    expect(copy.optConfigId).not.toEqual(optConfigId)
    expect(
      database.optConfigs.get(copy.optConfigId)?.optimizationTarget
    ).toEqual(['x'])
    // (no optimizer settings left over: one copy for the one loadout)
    expect(database.optConfigs.keys.length).toEqual(configs + 1)
    database.teamChars.set(copied.teamCharId, { conditional: {} })
    expect(database.teamChars.get(loadout)!.conditional).toEqual({
      Bennett: { c6: 'on' },
    })
  })
})

describe('a team export and import', () => {
  const setup = () => {
    const raiden = database.teamChars.new('RaidenShogun')
    const bennett = database.teamChars.new('Bennett')
    const xq = database.teamChars.new('Xingqiu')
    const saved = database.builds.new({
      characterKey: 'Bennett',
      name: 'My Bennett',
    })
    const tc = database.buildTcs.new({
      ...initCharTC('Xingqiu', 'SacrificialSword'),
      name: 'XQ rolls',
    })
    database.builds.new({ characterKey: 'Bennett', name: 'Another Bennett' })
    const teamId = database.teams.new({
      name: 'Raiden national',
      loadoutData: [
        slot(raiden),
        slot(bennett, { buildType: 'real', buildId: saved }),
        slot(xq, { buildType: 'tc', buildTcId: tc }),
      ],
    })
    return { teamId, saved, tc }
  }
  const activeOnly = (teamId: string) =>
    database.teams.get(teamId)!.loadoutData.map((datum) => ({
      ...defLoadoutExportSetting(),
      convertEquipped: datum?.buildType === 'equipped',
      convertbuilds: datum?.buildType === 'real' ? [datum.buildId] : [],
      convertTcBuilds: datum?.buildType === 'tc' ? [datum.buildTcId] : [],
    }))

  it('marks each member’s build, and the import puts each member on it', () => {
    const { teamId } = setup()
    const exported = JSON.parse(
      JSON.stringify(database.teams.export(teamId, activeOnly(teamId)))
    )
    expect(
      exported.loadoutData.map(
        (l: { activeBuildTc?: number } | null) => l?.activeBuildTc
      )
    ).toEqual([0, 0, 0, undefined])
    expect(exported.loadoutData[1].buildTcs[0].name).toEqual('My Bennett')
    const importedId = database.teams.import(exported)
    const team = database.teams.get(importedId)!
    for (const datum of team.loadoutData.slice(0, 3)) {
      expect(datum?.buildType).toEqual('tc')
      const build = database.buildTcs.get(datum!.buildTcId)!
      expect(build.origin).toEqual('import')
      expect(build.srcTeamCharId).toEqual(datum!.teamCharId)
    }
    expect(database.buildTcs.get(team.loadoutData[1]!.buildTcId)?.name).toEqual(
      'My Bennett'
    )
    expect(team.importedFrom).toEqual({})
  })

  it('brings the levels the team plays them at, not the importer’s', () => {
    const { teamId, tc } = setup()
    const levels = {
      level: 90,
      ascension: 6,
      constellation: 5,
      talent: { auto: 1, skill: 9, burst: 10 },
    } as const
    database.chars.set('Bennett', { key: 'Bennett', ...levels })
    const own = { ...levels, constellation: 2 }
    database.buildTcs.set(tc, { character: own })
    const exported = JSON.parse(
      JSON.stringify(database.teams.export(teamId, activeOnly(teamId)))
    )
    // (its own builds follow the character still)
    expect(database.buildTcs.get(tc)?.character).toEqual(own)
    dbStorage.clear()
    const theirs = new ArtCharDatabase(1, dbStorage)
    theirs.chars.set('Bennett', { key: 'Bennett', constellation: 0 })
    const team = theirs.teams.get(theirs.teams.import(exported))!
    const brought = team.loadoutData.map(
      (datum) => datum && theirs.buildTcs.get(datum.buildTcId)?.character
    )
    expect(brought[1]).toEqual(levels)
    expect(brought[2]).toEqual(own)
    expect(theirs.chars.get('Bennett')?.constellation).toBe(0)
  })

  it('has an empty slot of a worn or saved build as empty, wherever it goes next', () => {
    const { teamId } = setup()
    const flower = database.arts.new({
      setKey: 'NoblesseOblige',
      slotKey: 'flower',
      rarity: 5,
      level: 20,
      mainStatKey: 'hp',
      substats: [],
      location: '',
      lock: false,
    })
    const { buildId } = datum(teamId, 1)
    database.builds.set(buildId, { artifactIds: { flower } as never })
    const emptyIn = (of: ArtCharDatabase, id: string) =>
      of.teams.get(id)!.loadoutData.map((member) => {
        const build = member && of.buildTcs.get(member.buildTcId)
        return (
          build &&
          allArtifactSlotKeys.filter((key) => build.artifact.slots[key].isEmpty)
        )
      })
    const copyOf = (id: string) =>
      database.teams.import(
        JSON.parse(JSON.stringify(database.teams.export(id, activeOnly(id))))
      )
    const [, ...others] = allArtifactSlotKeys
    // (a theorycraft build’s slots are as they were typed in)
    const expected = [[...allArtifactSlotKeys], others, [], undefined]
    const first = copyOf(teamId)
    expect(emptyIn(database, first)).toEqual(expected)
    expect(emptyIn(database, copyOf(first))).toEqual(expected)
    const { slots } = database.buildTcs.get(datum(first, 1).buildTcId)!.artifact
    expect(wornSlots(slots)).toEqual([slots.flower])
  })

  it('marks the build in place when every build is exported', () => {
    const { teamId, saved } = setup()
    const settings = activeOnly(teamId)
    settings[1] = {
      ...settings[1],
      convertEquipped: true,
      convertbuilds: database.builds
        .entriesForCharacter('Bennett')
        .map(([id]) => id),
    }
    const exported = database.teams.export(teamId, settings) as {
      loadoutData: { activeBuildTc?: number; buildTcs: { name: string }[] }[]
    }
    const bennett = exported.loadoutData[1]
    expect(bennett.buildTcs.length).toEqual(3)
    const order = database.builds
      .entriesForCharacter('Bennett')
      .map(([id]) => id)
    expect(bennett.activeBuildTc).toEqual(1 + order.indexOf(saved))
  })

  it('leaves the members on their equipped builds for an export without marks (an older one)', () => {
    const { teamId } = setup()
    const exported = JSON.parse(
      JSON.stringify(database.teams.export(teamId, activeOnly(teamId)))
    )
    for (const loadout of exported.loadoutData) delete loadout?.activeBuildTc
    const team = database.teams.get(database.teams.import(exported))!
    expect(team.loadoutData.slice(0, 3).map((d) => d?.buildType)).toEqual([
      'equipped',
      'equipped',
      'equipped',
    ])
    expect(team.importedFrom).toBeUndefined()
  })

  it('ignores a mark that is not one of the exported builds', () => {
    const { teamId } = setup()
    const exported = JSON.parse(
      JSON.stringify(database.teams.export(teamId, activeOnly(teamId)))
    )
    exported.loadoutData[0].activeBuildTc = 5
    exported.loadoutData[1].activeBuildTc = 0.5
    exported.loadoutData[2].activeBuildTc = '0'
    const team = database.teams.get(database.teams.import(exported))!
    expect(team.loadoutData.slice(0, 3).map((d) => d?.buildType)).toEqual([
      'equipped',
      'equipped',
      'equipped',
    ])
  })

  it('does not mark a build left out of the export', () => {
    const { teamId } = setup()
    const settings = activeOnly(teamId)
    settings[1] = { ...settings[1], convertbuilds: [] }
    const exported = database.teams.export(teamId, settings) as {
      loadoutData: { activeBuildTc?: number }[]
    }
    expect(exported.loadoutData[1].activeBuildTc).toBeUndefined()
  })
})

describe('saved and theorycraft build fields', () => {
  it('keeps where a saved build came from and when it was updated', () => {
    const id = database.builds.new({
      characterKey: 'Bennett',
      srcTeamId: 'team_1',
      updatedAt: 1234,
    })
    expect(database.builds.get(id)).toMatchObject({
      srcTeamId: 'team_1',
      updatedAt: 1234,
    })
    database.builds.set(id, { name: 'renamed' })
    expect(database.builds.get(id)?.updatedAt).toEqual(1234)
  })

  it('keeps where a theorycraft build came from, and drops an unknown origin', () => {
    const kqm = database.buildTcs.new({
      ...initCharTC('Bennett', 'SapwoodBlade'),
      origin: 'kqm',
      srcTeamId: 'team_1',
    })
    expect(database.buildTcs.get(kqm)).toMatchObject({
      origin: 'kqm',
      srcTeamId: 'team_1',
    })
    const odd = database.buildTcs.new({
      ...initCharTC('Bennett', 'SapwoodBlade'),
      origin: 'somewhere' as never,
    })
    expect(database.buildTcs.get(odd)).toBeTruthy()
    expect(database.buildTcs.get(odd)?.origin).toBeUndefined()
  })
})
