// juanlab: find the best teams, tests of the member sources
import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  kqmConstellation,
  kqmWeapons,
} from '@genshin-optimizer/engine/optimizers/kqm'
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
import {
  ArtCharDatabase,
  defaultTeamOptKqm,
  initCharTC,
} from '@genshin-optimizer/gi/db'
import { beforeEach, describe, expect, it } from 'vitest'
import { searchSnapshot } from './candidateTeam'
import { freePieces } from './freeBuilds'
import type { SourceMode } from './memberSource'
import {
  memberConstellation,
  memberSource,
  tcKqmSettings,
  teamSources,
} from './memberSource'
import { isOwned, markAdded } from './ownedCharacters'

const team: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']
/** Every weapon allowed (by default KQM leaves the wish ones out) */
const kqm: TeamOptKqm = {
  ...defaultTeamOptKqm,
  excludedWeapons: [],
  weaponList: 2,
}

let database: ArtCharDatabase

beforeEach(() => {
  localStorage.clear()
  database = new ArtCharDatabase(1, new SandboxStorage({}))
})

/** One the user has, as added by hand */
const own = (key: CharacterKey) => database.chars.getWithInitWeapon(key)
/** As a row saved as a team adds it, at the constellation it was played at */
const added = (key: CharacterKey, constellation = kqmConstellation(key)) => {
  database.chars.getWithInitWeapon(key)
  database.chars.set(key, { constellation })
  markAdded(database, [key])
}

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

describe('the constellation a character plays at unless one is chosen', () => {
  const at = (key: CharacterKey, constellation: number) => {
    own(key)
    database.chars.set(key, { constellation })
    return memberConstellation(database, key)
  }

  it.each<[CharacterKey, number]>([
    ['Bennett', 6],
    ['Jean', 2],
    ['Furina', kqmConstellation('Furina')],
  ])('%s saved at C0, without a build: KQM’s C%i', (key, constellation) => {
    expect(at(key, 0)).toBe(constellation)
    expect(teamSources(database, [key])![key]).toMatchObject({ constellation })
  })

  it('any other saved is its own', () => {
    expect(at('Bennett', 1)).toBe(1)
    expect(at('Jean', 5)).toBe(5)
  })

  it('a real build plays at the one saved, C0 too', () => {
    own('Bennett')
    weapon('IronSting', 'Bennett')
    pieces('Bennett')
    expect(memberSource(database, 'Bennett').kind).toBe('own')
    expect(at('Bennett', 0)).toBe(0)
  })

  it('C0 can still be chosen', () => {
    at('Bennett', 0)
    expect(
      teamSources(database, ['Bennett'], undefined, { Bennett: 0 })!.Bennett
    ).toMatchObject({ constellation: 0 })
  })
})

describe('a character added by a save', () => {
  const members: CharacterKey[] = ['HuTao', 'Xingqiu', 'Kaeya']
  const settings = () => {
    const sources = teamSources(database, members)!
    return { sources, kqm: tcKqmSettings(database, sources, kqm) }
  }

  it('is as one not owned: a team made with it changes no other search', () => {
    own('Kaeya')
    weapon('IronSting')
    weapon('SacrificialSword', undefined, 5)
    const before = settings()
    expect(before.sources.Xingqiu).toMatchObject({ owned: false })
    added('Xingqiu')
    expect(settings()).toEqual(before)
    expect(before.kqm.lockedWeapons?.Xingqiu).toBeUndefined()
  })

  it('plays at the constellation it has', () => {
    added('Xingqiu', 3)
    expect(memberSource(database, 'Xingqiu')).toEqual({
      kind: 'tc',
      owned: false,
      constellation: 3,
    })
  })

  it.each([
    ['its level', () => database.chars.set('Xingqiu', { level: 1 })],
    [
      'its constellation',
      () => database.chars.set('Xingqiu', { constellation: 2 }),
    ],
    [
      'a talent',
      () =>
        database.chars.set('Xingqiu', {
          talent: { auto: 9, skill: 10, burst: 9 },
        }),
    ],
    ['another weapon', () => weapon('IronSting', 'Xingqiu')],
    ['an artifact', () => artifact('flower', 'Xingqiu')],
  ])('is owned once it has %s of its own', (_, change) => {
    added('Xingqiu')
    expect(memberSource(database, 'Xingqiu')).toMatchObject({ owned: false })
    change()
    expect(memberSource(database, 'Xingqiu')).toMatchObject({
      kind: 'tc',
      owned: true,
    })
  })

  it('added by hand is owned, though nobody raised it', () => {
    weapon('IronSting')
    own('Xingqiu')
    expect(isOwned(database, 'Xingqiu')).toBe(true)
    const { sources, kqm } = settings()
    expect(sources.Xingqiu).toMatchObject({ kind: 'tc', owned: true })
    expect(kqm.lockedWeapons!.Xingqiu).toEqual([
      { key: 'IronSting', refinement: 1 },
    ])
  })

  it.each([
    ['', false],
    [' with its weapon', true],
  ])('deleted%s and added again by hand is owned', (_, withWeapon) => {
    added('Xingqiu')
    const { equippedWeapon } = database.chars.get('Xingqiu')!
    database.chars.remove('Xingqiu')
    // (the next weapon takes its id)
    if (withWeapon) database.weapons.remove(equippedWeapon)
    expect(isOwned(database, 'Xingqiu')).toBe(false)
    own('Xingqiu')
    expect(isOwned(database, 'Xingqiu')).toBe(true)
  })

  it('is so for a search on a copy, whatever happens to it meanwhile', () => {
    added('Xingqiu')
    const snapshot = searchSnapshot(database, openTeam([['HuTao']]), true)
    localStorage.clear()
    expect(isOwned(snapshot, 'Xingqiu')).toBe(false)
    expect(memberSource(snapshot, 'Xingqiu')).toMatchObject({ owned: false })
  })

  it('is not so in another database', () => {
    added('Xingqiu')
    const other = new ArtCharDatabase(2, new SandboxStorage({}))
    other.chars.getWithInitWeapon('Xingqiu')
    expect(isOwned(other, 'Xingqiu')).toBe(true)
  })

  it('counts as owned when what is stored cannot be read', () => {
    added('Xingqiu')
    for (const key of Object.keys(localStorage)) {
      localStorage.setItem(key, '{"1":[')
      expect(isOwned(database, 'Xingqiu')).toBe(true)
      localStorage.setItem(key, '{"1":7}')
      expect(isOwned(database, 'Xingqiu')).toBe(true)
    }
    localStorage.clear()
    expect(isOwned(database, 'Xingqiu')).toBe(true)
  })

  it('with a weapon and five artifacts is a real build', () => {
    added('Xingqiu')
    weapon('IronSting', 'Xingqiu')
    pieces('Xingqiu')
    expect(memberSource(database, 'Xingqiu').kind).toBe('own')
  })

  it('a Traveler wearing the gear of another is a real build, as in the game', () => {
    // (one really built may be exactly as the app adds it: nothing tells them apart)
    built('TravelerGeo', 'FavoniusSword')
    added('TravelerAnemo')
    for (const key of ['TravelerGeo', 'TravelerAnemo'] as const)
      expect(memberSource(database, key).kind).toBe('own')
    database.chars.set('TravelerGeo', { level: 80 })
    expect(memberSource(database, 'TravelerAnemo').kind).toBe('own')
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

  const locks = (s: ReturnType<typeof tcKqmSettings>, key: CharacterKey) =>
    s.lockedWeapons?.[key]?.map((w) => w.key)
  const settingsFor = (members: CharacterKey[], settings: TeamOptKqm) =>
    tcKqmSettings(database, teamSources(database, members)!, settings)

  it('uses every owned weapon that fits, KQM’s default exclusions aside, but not one the user took from the member', () => {
    own('Zhongli')
    weapon('StaffOfHoma')
    weapon('FavoniusLance')
    expect(
      locks(settingsFor(['Zhongli'], defaultTeamOptKqm), 'Zhongli')
    ).toEqual(['StaffOfHoma', 'FavoniusLance'])
    const excludedWeaponMembers = { StaffOfHoma: ['Zhongli' as const] }
    const s = settingsFor(['Zhongli'], {
      ...defaultTeamOptKqm,
      excludedWeaponMembers,
    })
    expect(locks(s, 'Zhongli')).toEqual(['FavoniusLance'])
    expect(s.excludedWeaponMembers).toEqual(excludedWeaponMembers)
  })

  it('keeps the member’s own lock when one of its weapons is owned, else takes the owned ones', () => {
    own('Zhongli')
    weapon('StaffOfHoma')
    weapon('FavoniusLance')
    const locked = (...keys: WeaponKey[]) => ({
      ...defaultTeamOptKqm,
      lockedWeapons: { Zhongli: keys.map((key) => ({ key })) },
    })
    expect(
      locks(
        settingsFor(['Zhongli'], locked('FavoniusLance', 'VortexVanquisher')),
        'Zhongli'
      )
    ).toEqual(['FavoniusLance'])
    expect(
      locks(settingsFor(['Zhongli'], locked('VortexVanquisher')), 'Zhongli')
    ).toEqual(['StaffOfHoma', 'FavoniusLance'])
  })

  it('keeps the member’s lock when it owns no weapon that fits', () => {
    own('Zhongli')
    const lockedWeapons = {
      Zhongli: [{ key: 'VortexVanquisher' as const }],
    }
    expect(
      settingsFor(['Zhongli'], { ...kqm, lockedWeapons }).lockedWeapons
    ).toEqual(lockedWeapons)
  })

  /** What KQM would offer the member under the returned settings */
  const offered = (
    members: CharacterKey[],
    key: CharacterKey,
    settings: TeamOptKqm = kqm
  ) =>
    kqmWeapons(key, {
      ...settings,
      ...settingsFor(members, settings),
    }).map((w) => w.key)

  describe('“No sig” (signature 0)', () => {
    const noSig = { ...kqm, signature: { Shenhe: 0 } }

    it('deals another owned weapon and stays set', () => {
      own('Shenhe')
      weapon('CalamityQueller')
      weapon('FavoniusLance')
      const s = settingsFor(['Shenhe'], noSig)
      expect(locks(s, 'Shenhe')).toEqual(['FavoniusLance'])
      expect(s.signature).toEqual({ Shenhe: 0 })
    })

    it('locks nothing when only the signature is owned', () => {
      own('Shenhe')
      weapon('CalamityQueller')
      const s = settingsFor(['Shenhe'], noSig)
      expect(s.lockedWeapons).toBeUndefined()
      expect(s.signature).toEqual({ Shenhe: 0 })
      expect(offered(['Shenhe'], 'Shenhe', noSig)).not.toContain(
        'CalamityQueller'
      )
    })

    it('gives way to the user’s own lock naming the signature', () => {
      own('Shenhe')
      weapon('CalamityQueller')
      weapon('FavoniusLance')
      const s = settingsFor(['Shenhe'], {
        ...noSig,
        lockedWeapons: { Shenhe: [{ key: 'CalamityQueller' }] },
      })
      expect(locks(s, 'Shenhe')).toEqual(['CalamityQueller'])
    })
  })

  describe('a chosen signature (1 to 5)', () => {
    const withSig = {
      ...kqm,
      signature: { Shenhe: 5 },
      lockedWeapons: { Shenhe: [{ key: 'FavoniusLance' as const }] },
    }

    it('is the member’s lock when owned and free, at the owned refinement', () => {
      own('Shenhe')
      weapon('CalamityQueller')
      weapon('FavoniusLance')
      const s = settingsFor(['Shenhe'], withSig)
      expect(s.lockedWeapons!.Shenhe).toEqual([
        { key: 'CalamityQueller', refinement: 1 },
      ])
      expect(s.signature).toBeUndefined()
    })

    it('is ignored when not owned', () => {
      own('Shenhe')
      weapon('FavoniusLance')
      weapon('Deathmatch')
      const s = settingsFor(['Shenhe'], withSig)
      expect(locks(s, 'Shenhe')).toEqual(['FavoniusLance'])
      expect(s.signature).toBeUndefined()
    })
  })

  it('keeps KQM’s settings, signature included, for a member that owns nothing of its type', () => {
    own('Zhongli')
    const s = settingsFor(['Zhongli'], { ...kqm, signature: { Zhongli: 5 } })
    expect(s.signature).toEqual({ Zhongli: 5 })
  })

  it('never offers a member left without a lock a weapon an own member holds', () => {
    built('HuTao', 'Deathmatch')
    own('Zhongli')
    // (Xiangling is not owned: her settings name the held weapon)
    const settings: TeamOptKqm = {
      ...kqm,
      lockedWeapons: {
        Xiangling: [{ key: 'Deathmatch' }, { key: 'TheCatch' }],
      },
    }
    const members: CharacterKey[] = ['HuTao', 'Zhongli', 'Xiangling', 'Shenhe']
    for (const key of ['Zhongli', 'Xiangling', 'Shenhe'] as const) {
      const keys = offered(members, key, settings)
      expect(keys.length).toBeGreaterThan(0)
      expect(keys).not.toContain('Deathmatch')
    }
    expect(offered(members, 'Xiangling', settings)).toEqual(['TheCatch'])
  })

  it('drops a chosen signature whose only copy an own member holds, owned character or not', () => {
    built('HuTao', 'CalamityQueller')
    const settings = { ...kqm, signature: { Shenhe: 1 } }
    const members: CharacterKey[] = ['HuTao', 'Shenhe']
    expect(settingsFor(members, settings).signature).toBeUndefined()
    expect(offered(members, 'Shenhe', settings)).not.toContain(
      'CalamityQueller'
    )
  })

  it('serves a user lock first, so that no member takes its only weapon', () => {
    const swords: CharacterKey[] = ['Xingqiu', 'Kaeya']
    for (const key of swords) own(key)
    weapon('SkywardBlade')
    weapon('FavoniusSword')
    weapon('SacrificialSword')
    const s = settingsFor(swords, {
      ...kqm,
      lockedWeapons: { Kaeya: [{ key: 'SkywardBlade' }] },
    })
    expect(locks(s, 'Kaeya')).toEqual(['SkywardBlade'])
    expect(locks(s, 'Xingqiu')!.sort()).toEqual([
      'FavoniusSword',
      'SacrificialSword',
    ])
  })

  it('leaves no member empty-handed when another can take a different weapon', () => {
    const swords: CharacterKey[] = ['Xingqiu', 'Kaeya']
    for (const key of swords) own(key)
    weapon('SkywardBlade')
    weapon('FavoniusSword')
    const s = settingsFor(swords, {
      ...kqm,
      excludedWeaponMembers: { FavoniusSword: ['Kaeya'] },
    })
    expect(locks(s, 'Kaeya')).toEqual(['SkywardBlade'])
    expect(locks(s, 'Xingqiu')).toEqual(['FavoniusSword'])
  })

  it('gives a member whose locked weapon is already dealt its other owned ones', () => {
    const swords: CharacterKey[] = ['Xingqiu', 'Kaeya']
    for (const key of swords) own(key)
    weapon('SkywardBlade')
    weapon('FavoniusSword')
    const lock = [{ key: 'SkywardBlade' as const }]
    const s = settingsFor(swords, {
      ...kqm,
      lockedWeapons: { Xingqiu: lock, Kaeya: lock },
    })
    expect(locks(s, 'Xingqiu')).toEqual(['SkywardBlade'])
    expect(locks(s, 'Kaeya')).toEqual(['FavoniusSword'])
  })

  it('drops the signature setting of owned TC members only', () => {
    built('HuTao', 'StaffOfHoma')
    own('Zhongli')
    const s = settingsFor(['HuTao', 'Zhongli', 'Furina'], {
      ...kqm,
      signature: { HuTao: 1, Zhongli: 5, Furina: 1, Yelan: 0 },
    })
    expect(s.signature).toEqual({ HuTao: 1, Furina: 1, Yelan: 0 })
  })

  it('deals two single copies to two TC members, one each', () => {
    own('Xingqiu')
    own('Kaeya')
    weapon('FavoniusSword')
    weapon('SacrificialSword')
    const s = settingsFor(['Xingqiu', 'Kaeya'], kqm)
    const first = locks(s, 'Xingqiu')!
    const second = locks(s, 'Kaeya')!
    expect(first).toHaveLength(1)
    expect(second).toHaveLength(1)
    expect([...first, ...second].sort()).toEqual([
      'FavoniusSword',
      'SacrificialSword',
    ])
    expect(s.excludedWeaponMembers).toEqual({
      [first[0]!]: ['Kaeya'],
      [second[0]!]: ['Xingqiu'],
    })
  })

  it('deals scarce copies in turns, the highest rarity first, never more than are free', () => {
    built('HuTao', 'StaffOfHoma')
    const swords: CharacterKey[] = ['Xingqiu', 'Kaeya', 'Bennett']
    for (const key of swords) own(key)
    weapon('FavoniusSword')
    weapon('SacrificialSword')
    weapon('SacrificialSword')
    weapon('SkywardBlade')
    weapon('TheFlute')
    const s = settingsFor(['HuTao', ...swords], kqm)
    const lists = swords.map((key) => locks(s, key)!)
    expect(lists[0]).toContain('SkywardBlade')
    expect(lists.map((l) => l.length).sort()).toEqual([1, 2, 2])
    const count = (key: WeaponKey) =>
      lists.flat().filter((k) => k === key).length
    expect(count('FavoniusSword')).toBe(1)
    expect(count('SacrificialSword')).toBe(2)
    expect(count('SkywardBlade')).toBe(1)
    expect(count('TheFlute')).toBe(1)
  })

  it('gives every member all its suitable weapons when the copies suffice', () => {
    own('Xingqiu')
    own('Kaeya')
    for (const key of ['FavoniusSword', 'SacrificialSword'] as const) {
      weapon(key)
      weapon(key)
    }
    const s = settingsFor(['Xingqiu', 'Kaeya'], kqm)
    expect(locks(s, 'Xingqiu')).toHaveLength(2)
    expect(locks(s, 'Kaeya')).toEqual(locks(s, 'Xingqiu'))
    expect(s.excludedWeaponMembers).toBeUndefined()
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

  describe('a copy that is taken', () => {
    const settingsWithout = (
      members: CharacterKey[],
      taken: string[],
      settings: TeamOptKqm = kqm
    ) =>
      tcKqmSettings(
        database,
        teamSources(database, members)!,
        settings,
        new Set(taken)
      )

    it('a taken copy is not dealt', () => {
      own('Xingqiu')
      const taken = weapon('FavoniusSword', undefined, 5)
      const none = settingsWithout(['Xingqiu'], [taken])
      expect(locks(none, 'Xingqiu') ?? []).not.toContain('FavoniusSword')
      expect(none.excludedWeaponMembers!.FavoniusSword).toEqual(['Xingqiu'])
      // (nor by KQM on its own)
      expect(
        kqmWeapons('Xingqiu', { ...kqm, ...none }).map((w) => w.key)
      ).not.toContain('FavoniusSword')
      // a second copy, not taken
      weapon('FavoniusSword', undefined, 3)
      expect(
        settingsWithout(['Xingqiu'], [taken]).lockedWeapons!.Xingqiu
      ).toEqual([{ key: 'FavoniusSword', refinement: 3 }])
    })

    it('leaves the member its other weapons, whatever the user locked', () => {
      own('Xingqiu')
      const taken = weapon('FavoniusSword')
      weapon('SacrificialSword')
      const s = settingsWithout(['Xingqiu'], [taken], {
        ...kqm,
        lockedWeapons: { Xingqiu: [{ key: 'FavoniusSword' }] },
      })
      expect(locks(s, 'Xingqiu')).toEqual(['SacrificialSword'])
    })

    it('changes nothing for the real build that wears it', () => {
      const { weaponId } = built('HuTao', 'StaffOfHoma')
      own('Xingqiu')
      weapon('FavoniusSword')
      const members: CharacterKey[] = ['HuTao', 'Xingqiu']
      expect(settingsWithout(members, [weaponId])).toEqual(
        settingsFor(members, kqm)
      )
    })
  })
})

describe('the modes of the search', () => {
  const kinds = (mode: SourceMode) =>
    team.map((k) => {
      const source = memberSource(database, k, undefined, mode)
      return source.kind === 'own' ? source.from : source.kind
    })
  beforeEach(() => {
    built('HuTao', 'StaffOfHoma')
    own('Yelan')
    const tc = initCharTC('Xingqiu', 'SacrificialSword')
    tc.artifact.sets = { EmblemOfSeveredFate: 4 }
    tc.artifact.substats.stats.critRate_ = 40
    database.buildTcs.new({ ...tc, name: 'mine' })
  })

  it('real builds only, those of the free pieces too, TC only, or all', () => {
    expect(kinds('mine')).toEqual(['equipped', 'none', 'none', 'none'])
    // (only who is owned can wear them)
    expect(kinds('fill')).toEqual(['equipped', 'free', 'none', 'none'])
    expect(kinds('tc')).toEqual(['tc', 'tc', 'tc', 'tc'])
    expect(kinds('mixed')).toEqual(['equipped', 'tc', 'tc', 'tc'])
  })

  it('TC only: a saved one is used, a new one takes no owned weapon first', () => {
    expect(memberSource(database, 'Xingqiu', undefined, 'tc')).toMatchObject({
      kind: 'own',
      from: 'tc',
    })
    expect(memberSource(database, 'HuTao', undefined, 'tc')).toMatchObject({
      kind: 'tc',
      owned: false,
    })
  })

  it('no team with one who has nothing to join with', () => {
    const two: CharacterKey[] = ['HuTao', 'Yelan']
    expect(teamSources(database, two, undefined, {}, 'mine')).toBeUndefined()
    expect(teamSources(database, two, undefined, {}, 'fill')).toMatchObject({
      HuTao: { kind: 'own' },
      Yelan: { kind: 'free' },
    })
  })

  it('the free pieces: worn by no one, or by those to build; none that is taken', () => {
    const spare = weapon('DragonsBane')
    const bow = weapon('FavoniusWarbow', 'Yelan')
    const loose = artifact('flower')
    const hers = artifact('plume', 'Yelan')
    const ids = (taken?: Set<string>) => {
      const { arts, weapons } = freePieces(database, ['Yelan'], taken)
      return [...arts, ...weapons].map((p) => p.id)
    }
    expect(ids()).toEqual(expect.arrayContaining([spare, bow, loose, hers]))
    const huTao = memberSource(database, 'HuTao')
    if (huTao.kind !== 'own') throw new Error('built')
    for (const id of [huTao.weaponId, ...huTao.artifactIds])
      expect(ids()).not.toContain(id)
    expect(ids(new Set([spare, loose]))).not.toEqual(
      expect.arrayContaining([spare])
    )
    expect(ids(new Set([spare, loose]))).not.toContain(loose)
  })
})
