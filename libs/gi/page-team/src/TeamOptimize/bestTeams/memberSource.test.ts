import { SandboxStorage } from '@genshin-optimizer/common/database'
import { kqmConstellation } from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  ArtifactSlotKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOptKqm } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { beforeEach, describe, expect, it } from 'vitest'
import { memberSource, tcKqmSettings, teamSources } from './memberSource'

const team: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']
/** Every weapon allowed (by default KQM leaves the wish ones out) */
const kqm: TeamOptKqm = {
  ...defaultTeamOptKqm,
  excludedWeapons: [],
  weaponList: 2,
}

let database: ArtCharDatabase

beforeEach(() => {
  database = new ArtCharDatabase(1, new SandboxStorage({}))
})

const own = (key: CharacterKey) => database.chars.getWithInitWeapon(key)

function weapon(key: WeaponKey, on?: CharacterKey, refinement: 1 | 3 | 5 = 1) {
  return database.weapons.new({
    key,
    level: 90,
    ascension: 6,
    refinement,
    location: on ? charKeyToLocCharKey(on) : '',
    lock: false,
  })
}

function artifact(slotKey: ArtifactSlotKey, on?: CharacterKey) {
  return database.arts.new({
    setKey: 'GladiatorsFinale',
    slotKey,
    level: 20,
    rarity: 5,
    mainStatKey:
      slotKey === 'flower' ? 'hp' : slotKey === 'plume' ? 'atk' : 'atk_',
    location: on ? charKeyToLocCharKey(on) : '',
    lock: false,
    substats: [],
  })
}

const pieces = (on?: CharacterKey, count = 5) =>
  Object.fromEntries(
    allArtifactSlotKeys.slice(0, count).map((s) => [s, artifact(s, on)])
  ) as Record<ArtifactSlotKey, string>

/** A character with a weapon and five artifacts equipped */
function built(key: CharacterKey, weaponKey: WeaponKey) {
  own(key)
  return { weaponId: weapon(weaponKey, key), arts: pieces(key) }
}

const savedBuild = (
  characterKey: CharacterKey,
  weaponId: string,
  artifactIds: Record<string, string | undefined>
) =>
  database.builds.new({
    characterKey,
    name: 'saved',
    weaponId,
    artifactIds: artifactIds as Record<ArtifactSlotKey, string | undefined>,
  })

function openTeam(members: [CharacterKey, Partial<LoadoutDatum>?][]): string {
  return database.teams.new({
    loadoutData: members.map(([key, datum]) => ({
      teamCharId: database.teamChars.new(key),
      ...datum,
    })) as LoadoutDatum[],
  })
}

describe('memberSource', () => {
  it('a character with a weapon and five artifacts equipped is own; with four it is TC', () => {
    const { weaponId, arts } = built('HuTao', 'StaffOfHoma')
    expect(memberSource(database, 'HuTao')).toEqual({
      kind: 'own',
      from: 'equipped',
      weaponId,
      artifactIds: allArtifactSlotKeys.map((s) => arts[s]),
    })
    own('Yelan')
    pieces('Yelan', 4)
    database.chars.set('Yelan', { constellation: 1 })
    expect(memberSource(database, 'Yelan')).toEqual({
      kind: 'tc',
      owned: true,
      constellation: 1,
    })
  })

  it('a member of the open team uses the build chosen there when complete, else the equipped one', () => {
    const equipped = built('HuTao', 'StaffOfHoma')
    const spare = weapon('DragonsBane')
    const other = pieces()
    const teamWith = (buildId: string) =>
      openTeam([['HuTao', { buildType: 'real', buildId }]])

    const complete = teamWith(savedBuild('HuTao', spare, other))
    expect(memberSource(database, 'HuTao', complete)).toEqual({
      kind: 'own',
      from: 'team',
      weaponId: spare,
      artifactIds: allArtifactSlotKeys.map((s) => other[s]),
    })
    const partial = teamWith(
      savedBuild('HuTao', spare, { ...other, circlet: undefined })
    )
    expect(memberSource(database, 'HuTao', partial)).toMatchObject({
      from: 'equipped',
      weaponId: equipped.weaponId,
    })
  })

  it('a TC build chosen in the open team is not a real build: the equipped gear counts when complete', () => {
    const tc = (characterKey: CharacterKey) =>
      database.buildTcs.newFromBuild(characterKey)!
    const equipped = built('HuTao', 'StaffOfHoma')
    own('Yelan')
    const teamId = openTeam([
      ['HuTao', { buildType: 'tc', buildTcId: tc('HuTao') }],
      ['Yelan', { buildType: 'tc', buildTcId: tc('Yelan') }],
    ])
    expect(database.teams.get(teamId)!.loadoutData[0]!.buildType).toBe('tc')
    expect(memberSource(database, 'HuTao', teamId)).toMatchObject({
      kind: 'own',
      from: 'equipped',
      weaponId: equipped.weaponId,
    })
    expect(memberSource(database, 'Yelan', teamId)).toMatchObject({
      kind: 'tc',
      owned: true,
    })
  })

  it('an unowned character is TC at the KQM constellation with KQM’s weapons', () => {
    expect(memberSource(database, 'Furina')).toEqual({
      kind: 'tc',
      owned: false,
      constellation: kqmConstellation('Furina'),
    })
    const sources = teamSources(database, ['Furina'])!
    const s = tcKqmSettings(database, sources, kqm)
    expect(s.constellations).toEqual({ Furina: kqmConstellation('Furina') })
    expect(s.lockedWeapons?.Furina).toBeUndefined()
  })
})

describe('teamSources', () => {
  const chosenByYelan = (buildId: string) =>
    openTeam([['HuTao'], ['Yelan', { buildType: 'real', buildId }]])

  it('two real builds sharing a piece fall back to equipped', () => {
    const huTao = built('HuTao', 'StaffOfHoma')
    const yelan = built('Yelan', 'FavoniusWarbow')
    const teamId = chosenByYelan(
      savedBuild('Yelan', yelan.weaponId, {
        ...pieces(),
        flower: huTao.arts.flower,
      })
    )
    expect(memberSource(database, 'Yelan', teamId)).toMatchObject({
      from: 'team',
    })
    const sources = teamSources(database, team, teamId)!
    expect(sources.Yelan).toMatchObject({
      from: 'equipped',
      weaponId: yelan.weaponId,
    })
    expect(sources.HuTao).toMatchObject({ kind: 'own' })
    expect(sources.Zhongli).toMatchObject({ kind: 'tc' })
  })

  it('two real builds sharing a weapon fall back to equipped', () => {
    const yelan = built('Yelan', 'FavoniusWarbow')
    const amber = built('Amber', 'TheStringless')
    const teamId = chosenByYelan(savedBuild('Yelan', amber.weaponId, pieces()))
    const sources = teamSources(database, ['Yelan', 'Amber'], teamId)!
    expect(sources.Yelan).toMatchObject({
      from: 'equipped',
      weaponId: yelan.weaponId,
    })
    expect(sources.Amber).toMatchObject({ weaponId: amber.weaponId })
  })

  it('leaves the team out when the equipped builds still share', () => {
    // (the two Travelers wear the same equipped gear)
    built('TravelerAnemo', 'FavoniusSword')
    own('TravelerGeo')
    expect(
      teamSources(database, ['TravelerAnemo', 'TravelerGeo'])
    ).toBeUndefined()
  })
})

describe('tcKqmSettings', () => {
  it('a TC member uses its owned constellation and owned weapons, never one an own member holds', () => {
    built('HuTao', 'StaffOfHoma')
    own('Zhongli')
    database.chars.set('Zhongli', { constellation: 2 })
    weapon('BlackTassel', undefined, 5)
    // (a sword: not his type)
    weapon('FavoniusSword')
    const sources = teamSources(database, team)!
    const s = tcKqmSettings(database, sources, kqm)
    expect(s.constellations!.Zhongli).toBe(2)
    expect(s.constellations!.HuTao).toBeUndefined()
    expect(s.lockedWeapons!.Zhongli).toEqual([
      { key: 'BlackTassel', refinement: 5 },
    ])
  })

  it('leaves out owned weapons that KQM does not allow, and locks none when none is left', () => {
    own('Zhongli')
    weapon('FavoniusLance')
    const sources = teamSources(database, ['Zhongli'])!
    expect(
      tcKqmSettings(database, sources, {
        ...kqm,
        excludedWeapons: ['FavoniusLance'],
      }).lockedWeapons
    ).toBeUndefined()
    expect(
      tcKqmSettings(database, sources, kqm).lockedWeapons!.Zhongli
    ).toEqual([{ key: 'FavoniusLance', refinement: 1 }])
  })

  it('one owned copy goes to one TC member only', () => {
    own('Xingqiu')
    own('Kaeya')
    weapon('FavoniusSword')
    const sources = teamSources(database, ['Xingqiu', 'Kaeya'])!
    const s = tcKqmSettings(database, sources, kqm)
    expect(s.excludedWeaponMembers).toEqual({ FavoniusSword: ['Kaeya'] })
    expect(s.lockedWeapons!.Xingqiu!.map((w) => w.key)).toEqual([
      'FavoniusSword',
    ])
    expect(s.lockedWeapons!.Kaeya).toBeUndefined()
  })

  it('two copies go to two TC members, the higher refinement to the first', () => {
    own('Xingqiu')
    own('Kaeya')
    weapon('FavoniusSword', undefined, 1)
    weapon('FavoniusSword', undefined, 3)
    const s = tcKqmSettings(
      database,
      teamSources(database, ['Xingqiu', 'Kaeya'])!,
      { ...kqm, excludedWeaponMembers: { SacrificialSword: ['Xingqiu'] } }
    )
    expect(s.lockedWeapons).toEqual({
      Xingqiu: [{ key: 'FavoniusSword', refinement: 3 }],
      Kaeya: [{ key: 'FavoniusSword', refinement: 1 }],
    })
    expect(s.excludedWeaponMembers).toEqual({ SacrificialSword: ['Xingqiu'] })
  })
})
