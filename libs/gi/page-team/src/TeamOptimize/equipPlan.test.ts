import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
  LocationCharacterKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import {
  ArtCharDatabase,
  type LoadoutDatum,
  randomDevArtifact,
} from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import {
  type EquipPlan,
  equipTeamResult,
  planTeamEquip,
  restoreTeamBuilds,
  saveTargets,
  saveTeamResult,
  sharedWeaponCopies,
  teamBuildsEquip,
  teamEquipUndoStatus,
  undoTeamEquip,
  updatableBuild,
} from './apply'

const swords = [
  'Bennett',
  'Xingqiu',
  'Furina',
  'KaedeharaKazuha',
  'TravelerAnemo',
]

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randomCase(seed: number) {
  const rand = random(seed)
  const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)]
  const { database, teamId, art } = setup()
  const locations: (LocationCharacterKey | '')[] = [
    'Bennett',
    'Xingqiu',
    'Xiangling',
    'Furina',
    'KaedeharaKazuha',
    'Traveler',
  ]
  for (const location of locations)
    for (const slotKey of allArtifactSlotKeys)
      if (rand() < 0.6) art(slotKey, location)
  for (let i = 0; i < 8; i++) art(pick(allArtifactSlotKeys), '')
  for (let i = 0; i < 2; i++)
    database.weapons.new({
      key: 'DullBlade',
      level: 1,
      ascension: 0,
      refinement: 1,
      location: '',
      lock: false,
    })
  const swordIds = database.weapons.entries
    .filter(([, w]) => w.key === 'DullBlade')
    .map(([id]) => id)
  const taken = new Set<string>()
  const builds: TeamOptResult['builds'] = {}
  for (const key of ['Bennett', 'Xingqiu', 'Xiangling'] as const) {
    const build: Partial<Record<ArtifactSlotKey, string>> = {}
    for (const slotKey of allArtifactSlotKeys) {
      if (rand() < 0.25) continue
      const free = database.arts.entries
        .filter(([id, a]) => a.slotKey === slotKey && !taken.has(id))
        .map(([id]) => id)
      if (!free.length) continue
      build[slotKey] = pick(free)
      taken.add(build[slotKey]!)
    }
    builds[key] = build as Record<ArtifactSlotKey, string | undefined>
  }
  const result = {
    builds,
    weapons: { Bennett: pick(swordIds), Xingqiu: pick(swordIds) },
    optimized: ['Bennett', 'Xingqiu', 'Xiangling'],
  } as TeamOptResult
  const options =
    rand() < 0.3
      ? { members: ['Xingqiu', 'Xiangling'] as CharacterKey[] }
      : undefined
  return { database, teamId, result, options, rand, pick }
}

function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of [...swords, 'Xiangling'] as CharacterKey[])
    database.chars.getWithInitWeapon(key)
  const art = (slotKey: ArtifactSlotKey, location: LocationCharacterKey | '') =>
    database.arts.new({ ...randomDevArtifact(slotKey), location })
  const loadouts = {
    Bennett: database.teamChars.new('Bennett'),
    Xingqiu: database.teamChars.new('Xingqiu'),
    Xiangling: database.teamChars.new('Xiangling'),
  }
  const teamId = database.teams.new({
    loadoutData: Object.values(loadouts).map((teamCharId) => ({
      teamCharId,
      buildType: 'equipped',
    })) as LoadoutDatum[],
  })
  return { database, teamId, loadouts, art }
}

const weaponOf = (database: ArtCharDatabase, key: CharacterKey) =>
  database.chars.get(key)!.equippedWeapon

type Snapshot = Map<
  LocationCharacterKey,
  { arts: Partial<Record<ArtifactSlotKey, string>>; weapon: string }
>

function snapshot(database: ArtCharDatabase): Snapshot {
  return new Map(
    database.chars.values.map((char) => [
      charKeyToLocCharKey(char.key),
      { arts: { ...char.equippedArtifacts }, weapon: char.equippedWeapon },
    ])
  )
}

/** Per location, what changed: each changed slot's new artifact, and the new weapon ('' new starter one) */
function actualChanges(database: ArtCharDatabase, before: Snapshot) {
  const weaponIds = new Set([...before.values()].map(({ weapon }) => weapon))
  const inventory = new Set(
    database.weapons.entries
      .filter(([id]) => !weaponIds.has(id))
      .map(([id]) => id)
  )
  const after = snapshot(database)
  const changes: Record<string, Record<string, string>> = {}
  for (const [location, { arts, weapon }] of after) {
    const old = before.get(location)!
    const change: Record<string, string> = {}
    for (const slotKey of allArtifactSlotKeys)
      if ((arts[slotKey] || '') !== (old.arts[slotKey] || ''))
        change[slotKey] = arts[slotKey] || ''
    if (weapon !== old.weapon)
      change['weapon'] =
        inventory.has(weapon) && !preexisting.has(weapon) ? '' : weapon
    if (Object.keys(change).length) changes[location] = change
  }
  return changes
}
let preexisting = new Set<string>()

function plannedChanges(plan: EquipPlan) {
  const changes: Record<string, Record<string, string>> = {}
  for (const { location, slots, weapon } of [
    ...plan.members,
    ...plan.displaced,
  ]) {
    const change: Record<string, string> = {}
    for (const { slotKey, after } of slots) change[slotKey] = after ?? ''
    if (weapon) change['weapon'] = weapon.after
    if (Object.keys(change).length) changes[location] = change
  }
  return changes
}

function equipAndCompare(
  database: ArtCharDatabase,
  teamId: string,
  result: TeamOptResult,
  options?: Parameters<typeof planTeamEquip>[3]
) {
  const plan = planTeamEquip(database, teamId, result, options)
  const before = snapshot(database)
  preexisting = new Set(database.weapons.keys)
  equipTeamResult(database, teamId, result, options)
  expect(actualChanges(database, before)).toEqual(plannedChanges(plan))
  return plan
}

describe('Equip plan', () => {
  it('lists what each member gets and what characters outside the team get back', () => {
    const { database, teamId, art } = setup()
    const furinaFlower = art('flower', 'Furina')
    const bennettFlower = art('flower', 'Bennett')
    const bennettPlume = art('plume', 'Bennett')
    const xingqiuSands = art('sands', 'Xingqiu')
    const kazuhaSword = weaponOf(database, 'KaedeharaKazuha')
    const bennettSword = weaponOf(database, 'Bennett')
    const result = {
      builds: {
        Bennett: { flower: furinaFlower },
        Xingqiu: { plume: bennettPlume },
      },
      weapons: { Bennett: kazuhaSword },
      optimized: ['Bennett', 'Xingqiu'],
    } as TeamOptResult
    const plan = equipAndCompare(database, teamId, result)
    expect(plan.displaced).toEqual([
      {
        location: 'Furina',
        characterKey: 'Furina',
        slots: [
          { slotKey: 'flower', before: furinaFlower, after: bennettFlower },
        ],
      },
      {
        location: 'KaedeharaKazuha',
        characterKey: 'KaedeharaKazuha',
        slots: [],
        weapon: { before: kazuhaSword, after: bennettSword },
      },
    ])
    const xingqiu = plan.members.find((m) => m.characterKey === 'Xingqiu')!
    expect(xingqiu.slots).toEqual([
      { slotKey: 'plume', after: bennettPlume },
      { slotKey: 'sands', before: xingqiuSands },
    ])
  })

  it('predicts the database exactly, over random inventories and results', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { database, teamId, result, options } = randomCase(seed)
      equipAndCompare(database, teamId, result, options)
    }
  }, 30000)

  it('never moves a piece Equip did not move when it undoes part of it', () => {
    let conflicted = 0
    for (let seed = 1; seed <= 60; seed++) {
      const { database, teamId, result, options, rand, pick } = randomCase(seed)
      equipTeamResult(database, teamId, result, options)
      const undo = database.teams.get(teamId)?.equipmentUndo
      if (!undo) continue
      const locations = ['', 'Bennett', 'Furina', 'Traveler'] as const
      for (let i = Math.floor(rand() * 3); i >= 0; i--)
        database.arts.set(pick(database.arts.keys), {
          location: pick(locations),
        })
      const status = teamEquipUndoStatus(database, undo)
      conflicted += status.conflicts.length ? 1 : 0
      const before = new Map(
        database.arts.entries.map(([id, a]) => [id, a.location])
      )
      undoTeamEquip(database, teamId, { partial: true })
      for (const [id, location] of before)
        if (status.artifacts.includes(id))
          expect(database.arts.get(id)!.location).toEqual(
            undo.artifacts[id].before
          )
        else
          expect([id, database.arts.get(id)!.location]).toEqual([id, location])
    }
    expect(conflicted).toBeGreaterThan(10)
  }, 30000)

  it('equips only the members picked', () => {
    const { database, teamId, art } = setup()
    const furinaFlower = art('flower', 'Furina')
    const kazuhaFlower = art('flower', 'KaedeharaKazuha')
    const result = {
      builds: {
        Bennett: { flower: furinaFlower },
        Xingqiu: { flower: kazuhaFlower },
      },
      weapons: {},
      optimized: ['Bennett', 'Xingqiu'],
    } as TeamOptResult
    const plan = equipAndCompare(database, teamId, result, {
      members: ['Xingqiu'],
    })
    expect(plan.members.map((m) => m.characterKey)).toEqual(['Xingqiu'])
    expect(database.arts.get(furinaFlower)!.location).toEqual('Furina')
    expect(database.arts.get(kazuhaFlower)!.location).toEqual('Xingqiu')
  })

  it('gives a weapon two results share to the member picked to keep it', () => {
    const { database, teamId } = setup()
    const kazuhaSword = weaponOf(database, 'KaedeharaKazuha')
    const xingqiuSword = weaponOf(database, 'Xingqiu')
    const result = {
      builds: { Bennett: {}, Xingqiu: {} },
      weapons: { Bennett: kazuhaSword, Xingqiu: kazuhaSword },
      optimized: ['Bennett', 'Xingqiu'],
    } as TeamOptResult
    expect(sharedWeaponCopies(database, teamId, result).get('Xingqiu')).toEqual(
      'Bennett'
    )
    const weaponKeepers = { [kazuhaSword]: 'Xingqiu' as const }
    expect(
      sharedWeaponCopies(database, teamId, result, weaponKeepers).get('Bennett')
    ).toEqual('Xingqiu')
    const plan = equipAndCompare(database, teamId, result, { weaponKeepers })
    expect(plan.sharedWeapon).toEqual([
      { characterKey: 'Bennett', keeper: 'Xingqiu' },
    ])
    expect(weaponOf(database, 'Xingqiu')).toEqual(kazuhaSword)
    expect(weaponOf(database, 'KaedeharaKazuha')).toEqual(xingqiuSword)
  })

  it('names the Traveler element of a member, and finds a Traveler outside the team', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of ['TravelerDendro', 'Bennett'] as const)
      database.chars.getWithInitWeapon(key)
    const travelerFlower = database.arts.new({
      ...randomDevArtifact('flower'),
      location: 'Traveler',
    })
    const bennett = database.teamChars.new('Bennett')
    const teamId = database.teams.new({
      loadoutData: [{ teamCharId: bennett }] as LoadoutDatum[],
    })
    const result = {
      builds: { Bennett: { flower: travelerFlower } },
      weapons: {},
      optimized: ['Bennett'],
    } as TeamOptResult
    const plan = planTeamEquip(database, teamId, result)
    expect(plan.displaced.map((d) => [d.location, d.characterKey])).toEqual([
      ['Traveler', 'TravelerDendro'],
    ])
  })
})

describe('Equip the team’s builds (a player request: one Equip for every member’s saved build)', () => {
  /** Bennett and Xingqiu on saved builds, Xiangling on Equipped */
  function onBuilds() {
    const { database, teamId, loadouts, art } = setup()
    const furinaFlower = art('flower', 'Furina')
    const freePlume = art('plume', '')
    const kazuhaSands = art('sands', 'KaedeharaKazuha')
    const bennettGoblet = art('goblet', 'Bennett')
    const kazuhaSword = weaponOf(database, 'KaedeharaKazuha')
    const save = (key: CharacterKey, gear: object) =>
      database.builds.new({
        characterKey: key,
        name: `${key} build`,
        artifactIds: {
          flower: undefined,
          plume: undefined,
          sands: undefined,
          goblet: undefined,
          circlet: undefined,
          ...gear,
        },
        weaponId: weaponOf(database, key),
      })!
    const bennettBuild = save('Bennett', {
      flower: furinaFlower,
      plume: freePlume,
      goblet: bennettGoblet,
    })
    database.builds.set(bennettBuild, { weaponId: kazuhaSword })
    const xingqiuBuild = save('Xingqiu', { sands: kazuhaSands })
    for (const [key, buildId] of [
      ['Bennett', bennettBuild],
      ['Xingqiu', xingqiuBuild],
    ] as const)
      database.teams.setLoadoutDatum(teamId, loadouts[key], {
        buildType: 'real',
        buildId,
      })
    return {
      database,
      teamId,
      loadouts,
      art,
      bennettBuild,
      xingqiuBuild,
      furinaFlower,
      freePlume,
      kazuhaSands,
      bennettGoblet,
      kazuhaSword,
    }
  }

  it('puts every member’s saved build on it, the members staying on their builds', () => {
    const c = onBuilds()
    const source = teamBuildsEquip(c.database, c.teamId)
    // (Xiangling uses Equipped: nothing to equip)
    expect(source.optimized).toEqual(['Bennett', 'Xingqiu'])
    const plan = equipAndCompare(c.database, c.teamId, source, {
      keepLoadouts: true,
    })
    expect(plan.members.map((m) => [m.characterKey, m.fromSaved])).toEqual([
      ['Bennett', false],
      ['Xingqiu', false],
    ])
    const bennett = c.database.chars.get('Bennett')!
    expect(bennett.equippedArtifacts).toMatchObject({
      flower: c.furinaFlower,
      plume: c.freePlume,
      goblet: c.bennettGoblet,
    })
    expect(bennett.equippedWeapon).toBe(c.kazuhaSword)
    expect(c.database.chars.get('Xingqiu')!.equippedArtifacts.sands).toBe(
      c.kazuhaSands
    )
    // (the builds stay picked: the team still uses them)
    expect(
      c.database.teams
        .get(c.teamId)!
        .loadoutData.flatMap((d) => (d ? [[d.buildType, d.buildId ?? '']] : []))
    ).toEqual([
      ['real', c.bennettBuild],
      ['real', c.xingqiuBuild],
      ['equipped', ''],
    ])
    // (worn now: nothing more to equip)
    expect(
      planTeamEquip(
        c.database,
        c.teamId,
        teamBuildsEquip(c.database, c.teamId),
        {
          keepLoadouts: true,
        }
      ).members
    ).toEqual([])
    expect(undoTeamEquip(c.database, c.teamId)).toBe(true)
    expect(c.database.chars.get('Furina')!.equippedArtifacts.flower).toBe(
      c.furinaFlower
    )
    expect(c.database.chars.get('Bennett')!.equippedWeapon).not.toBe(
      c.kazuhaSword
    )
  })

  it('leaves out builds without gear and pieces deleted since, and gives a piece two builds share to the later member', () => {
    const c = onBuilds()
    // (Xiangling on a saved build without gear: rolls or Direct stats)
    const tc = c.database.buildTcs.new({ characterKey: 'Xiangling' } as never)
    c.database.teams.setLoadoutDatum(c.teamId, c.loadouts.Xiangling, {
      buildType: 'tc',
      buildTcId: tc,
    })
    // (Xingqiu's build shares Bennett's flower)
    c.database.builds.set(c.xingqiuBuild, (build) => {
      build.artifactIds.flower = c.furinaFlower
    })
    const source = teamBuildsEquip(c.database, c.teamId)
    expect(source.optimized).toEqual(['Bennett', 'Xingqiu'])
    equipAndCompare(c.database, c.teamId, source, { keepLoadouts: true })
    expect(c.database.chars.get('Xingqiu')!.equippedArtifacts.flower).toBe(
      c.furinaFlower
    )
    expect(c.database.chars.get('Bennett')!.equippedArtifacts.flower).not.toBe(
      c.furinaFlower
    )
    // (a piece deleted since: an empty slot, as the build shows it)
    const d = onBuilds()
    d.database.arts.remove(d.freePlume)
    expect(teamBuildsEquip(d.database, d.teamId).builds.Bennett?.plume).toBe(
      undefined
    )
  })
})

describe('Equip the team’s builds: edge cases', () => {
  it('puts a Traveler’s saved build on the Traveler (every element’s gear)', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of ['TravelerAnemo', 'Bennett'] as const)
      database.chars.getWithInitWeapon(key)
    const bennettFlower = database.arts.new({
      ...randomDevArtifact('flower'),
      location: 'Bennett',
    })
    const traveler = database.teamChars.new('TravelerAnemo')
    const teamId = database.teams.new({
      loadoutData: [{ teamCharId: traveler }] as LoadoutDatum[],
    })
    const buildId = database.builds.new({
      characterKey: 'TravelerAnemo',
      name: 'Traveler build',
      artifactIds: {
        flower: bennettFlower,
        plume: undefined,
        sands: undefined,
        goblet: undefined,
        circlet: undefined,
      },
      weaponId: weaponOf(database, 'TravelerAnemo'),
    })!
    database.teams.setLoadoutDatum(teamId, traveler, {
      buildType: 'real',
      buildId,
    })
    const source = teamBuildsEquip(database, teamId)
    const plan = equipAndCompare(database, teamId, source, {
      keepLoadouts: true,
    })
    expect(plan.members.map((m) => m.location)).toEqual(['Traveler'])
    expect(plan.displaced.map((d) => d.characterKey)).toEqual(['Bennett'])
    expect(database.arts.get(bennettFlower)!.location).toBe('Traveler')
    expect(database.chars.get('TravelerAnemo')!.equippedArtifacts.flower).toBe(
      bennettFlower
    )
  })

  it('leaves the second copy of a weapon two saved builds share to the member picked to keep it', () => {
    const { database, teamId, loadouts } = setup()
    const sword = weaponOf(database, 'KaedeharaKazuha')
    const builds = (['Bennett', 'Xingqiu'] as const).map((key) => {
      const id = database.builds.new({
        characterKey: key,
        name: `${key} build`,
        artifactIds: {
          flower: undefined,
          plume: undefined,
          sands: undefined,
          goblet: undefined,
          circlet: undefined,
        },
        weaponId: sword,
      })!
      database.teams.setLoadoutDatum(teamId, loadouts[key], {
        buildType: 'real',
        buildId: id,
      })
      return id
    })
    expect(builds).toHaveLength(2)
    const source = teamBuildsEquip(database, teamId)
    const copies = sharedWeaponCopies(database, teamId, source)
    // (one copy: Bennett, the first, gets it; Xingqiu keeps its own)
    expect([...copies]).toEqual([['Xingqiu', 'Bennett']])
    equipAndCompare(database, teamId, source, { keepLoadouts: true })
    expect(weaponOf(database, 'Bennett')).toBe(sword)
    expect(weaponOf(database, 'Xingqiu')).not.toBe(sword)
    // (picked the other way, Xingqiu gets it)
    const again = setup()
    const sword2 = weaponOf(again.database, 'KaedeharaKazuha')
    for (const key of ['Bennett', 'Xingqiu'] as const) {
      const id = again.database.builds.new({
        characterKey: key,
        name: `${key} build`,
        artifactIds: {
          flower: undefined,
          plume: undefined,
          sands: undefined,
          goblet: undefined,
          circlet: undefined,
        },
        weaponId: sword2,
      })!
      again.database.teams.setLoadoutDatum(again.teamId, again.loadouts[key], {
        buildType: 'real',
        buildId: id,
      })
    }
    const source2 = teamBuildsEquip(again.database, again.teamId)
    equipAndCompare(again.database, again.teamId, source2, {
      keepLoadouts: true,
      weaponKeepers: { [sword2]: 'Xingqiu' },
    })
    expect(weaponOf(again.database, 'Xingqiu')).toBe(sword2)
  })

  it('gives a shared weapon to the member picked to keep it when the other member holds it', () => {
    // (Team optimize: Bennett and Xingqiu share Xingqiu's sword, Bennett is picked to keep it;
    // Xingqiu comes later in the team, so equipping it must not take the sword back)
    for (const keeper of ['Bennett', 'Xingqiu'] as const) {
      const { database, teamId, art } = setup()
      const sword = weaponOf(database, 'Xingqiu')
      const result = {
        builds: {
          Bennett: { flower: art('flower', '') },
          Xingqiu: { flower: art('flower', '') },
        },
        weapons: { Bennett: sword, Xingqiu: sword },
        optimized: ['Bennett', 'Xingqiu'],
      } as TeamOptResult
      equipAndCompare(database, teamId, result, {
        weaponKeepers: { [sword]: keeper },
      })
      expect(weaponOf(database, keeper)).toBe(sword)
    }
  })

  it('never strips a member whose saved build was deleted', () => {
    const { database, teamId, loadouts, art } = setup()
    const worn = art('flower', 'Bennett')
    const buildId = database.builds.new({
      characterKey: 'Bennett',
      name: 'Bennett build',
      artifactIds: {
        flower: undefined,
        plume: undefined,
        sands: undefined,
        goblet: undefined,
        circlet: undefined,
      },
      weaponId: weaponOf(database, 'Bennett'),
    })!
    database.teams.setLoadoutDatum(teamId, loadouts.Bennett, {
      buildType: 'real',
      buildId,
    })
    database.builds.remove(buildId)
    const source = teamBuildsEquip(database, teamId)
    expect(source.optimized).toEqual([])
    equipTeamResult(database, teamId, source, { keepLoadouts: true })
    expect(database.arts.get(worn)!.location).toBe('Bennett')
  })
})

describe('Equip backup and partial undo', () => {
  function equipped() {
    const { database, teamId, art } = setup()
    const furinaFlower = art('flower', 'Furina')
    const furinaPlume = art('plume', 'Furina')
    const kazuhaSands = art('sands', 'KaedeharaKazuha')
    const bennettFlower = art('flower', 'Bennett')
    const result = {
      builds: {
        Bennett: { flower: furinaFlower, plume: furinaPlume },
        Xingqiu: { sands: kazuhaSands },
      },
      weapons: {},
      optimized: ['Bennett', 'Xingqiu'],
    } as TeamOptResult
    return {
      database,
      teamId,
      result,
      furinaFlower,
      furinaPlume,
      kazuhaSands,
      bennettFlower,
    }
  }

  it('saves the gear of each character it takes pieces from first, and undo removes those builds', () => {
    const { database, teamId, result, furinaFlower, furinaPlume } = equipped()
    const furinaWeapon = weaponOf(database, 'Furina')
    equipTeamResult(database, teamId, result, { backupName: 'Before Equip' })
    const backups = database.teams.get(teamId)!.equipmentUndo!.backupBuildIds!
    expect(backups.length).toEqual(2)
    const furina = backups
      .map((id) => database.builds.get(id)!)
      .find((b) => b.characterKey === 'Furina')!
    expect(furina).toMatchObject({
      name: 'Before Equip',
      weaponId: furinaWeapon,
      srcTeamId: teamId,
    })
    expect(furina.artifactIds.flower).toEqual(furinaFlower)
    expect(furina.artifactIds.plume).toEqual(furinaPlume)
    expect(undoTeamEquip(database, teamId)).toBe(true)
    expect(backups.map((id) => database.builds.get(id))).toEqual([
      undefined,
      undefined,
    ])
  })

  it('keeps a backup a team uses, and makes none when the character has that build saved', () => {
    const { database, teamId, result } = equipped()
    const furina = database.chars.get('Furina')!
    const existing = database.builds.new({
      characterKey: 'Furina',
      artifactIds: { ...furina.equippedArtifacts },
      weaponId: furina.equippedWeapon,
    })
    const count = database.builds.keys.length
    equipTeamResult(database, teamId, result, { backupName: 'Before Equip' })
    expect(database.builds.keys.length).toEqual(count + 1)
    const [kazuhaBackup] =
      database.teams.get(teamId)!.equipmentUndo!.backupBuildIds!
    expect(database.builds.get(kazuhaBackup)!.characterKey).toEqual(
      'KaedeharaKazuha'
    )
    const kazuha = database.teamChars.new('KaedeharaKazuha')
    database.teams.new({
      loadoutData: [
        { teamCharId: kazuha, buildType: 'real', buildId: kazuhaBackup },
      ] as LoadoutDatum[],
    })
    expect(undoTeamEquip(database, teamId)).toBe(true)
    expect(database.builds.get(kazuhaBackup)).toBeDefined()
    expect(database.builds.get(existing)).toBeDefined()
  })

  it('puts back what it can when a piece moved since, and reports the rest', () => {
    const {
      database,
      teamId,
      result,
      furinaFlower,
      furinaPlume,
      kazuhaSands,
      bennettFlower,
    } = equipped()
    equipTeamResult(database, teamId, result, { backupName: 'Before Equip' })
    const undo = database.teams.get(teamId)!.equipmentUndo!
    // (the player gives Furina's old flower to Kazuha: putting it back would take Kazuha's)
    database.arts.set(furinaFlower, { location: 'KaedeharaKazuha' })
    const status = teamEquipUndoStatus(database, undo)
    expect(status.conflicts).toEqual([{ kind: 'artifact', id: furinaFlower }])
    expect(status.artifacts).toEqual(
      expect.arrayContaining([furinaPlume, kazuhaSands])
    )
    expect(undoTeamEquip(database, teamId)).toBe(false)
    expect(undoTeamEquip(database, teamId, { partial: true })).toBe(true)
    expect(database.arts.get(furinaPlume)!.location).toEqual('Furina')
    expect(database.arts.get(kazuhaSands)!.location).toEqual('KaedeharaKazuha')
    expect(database.arts.get(furinaFlower)!.location).toEqual('KaedeharaKazuha')
    expect(database.arts.get(bennettFlower)!.location).not.toEqual(
      'KaedeharaKazuha'
    )
    expect(database.teams.get(teamId)!.equipmentUndo).toBeUndefined()
    // (gear stays moved: the backups are kept)
    for (const id of undo.backupBuildIds!)
      expect(database.builds.get(id)).toBeDefined()
  })

  it('leaves out a piece whose way back holds one the player put there', () => {
    const {
      database,
      teamId,
      result,
      furinaFlower,
      furinaPlume,
      bennettFlower,
    } = equipped()
    equipTeamResult(database, teamId, result)
    expect(database.arts.get(bennettFlower)!.location).toEqual('Furina')
    const newFlower = database.arts.new({
      ...randomDevArtifact('flower'),
      location: '',
    })
    database.arts.set(newFlower, { location: 'Furina' })
    const status = teamEquipUndoStatus(
      database,
      database.teams.get(teamId)!.equipmentUndo!
    )
    expect(status.conflicts).toEqual(
      expect.arrayContaining([
        { kind: 'artifact', id: furinaFlower },
        { kind: 'artifact', id: bennettFlower },
      ])
    )
    expect(undoTeamEquip(database, teamId, { partial: true })).toBe(true)
    expect(database.arts.get(newFlower)!.location).toEqual('Furina')
    expect(database.arts.get(furinaFlower)!.location).toEqual('Bennett')
    expect(database.arts.get(furinaPlume)!.location).toEqual('Furina')
  })
})

describe('Save into an existing build', () => {
  function onSaved() {
    const { database, teamId, loadouts, art } = setup()
    const savedFlower = art('flower', '')
    const newFlower = art('flower', '')
    const buildId = database.builds.new({
      characterKey: 'Bennett',
      name: 'Bennett team build',
      artifactIds: { flower: savedFlower },
    })
    database.teams.setLoadoutDatum(teamId, loadouts.Bennett, {
      buildType: 'real',
      buildId,
    })
    const result = {
      builds: { Bennett: { flower: newFlower } },
      weapons: {},
      optimized: ['Bennett'],
    } as TeamOptResult
    return {
      database,
      teamId,
      loadouts,
      buildId,
      savedFlower,
      newFlower,
      result,
    }
  }

  it('updates the build in place and restores its gear', () => {
    const { database, teamId, buildId, savedFlower, newFlower, result } =
      onSaved()
    expect(saveTargets(database, teamId, result)).toEqual([
      expect.objectContaining({
        characterKey: 'Bennett',
        buildId,
        updatable: true,
      }),
    ])
    const count = database.builds.keys.length
    saveTeamResult(database, teamId, result, 'New name', {
      update: ['Bennett'],
    })
    expect(database.builds.keys.length).toEqual(count)
    const build = database.builds.get(buildId)!
    expect(build.artifactIds.flower).toEqual(newFlower)
    expect(build.name).toEqual('Bennett team build')
    expect(build.srcTeamId).toEqual(teamId)
    expect(build.updatedAt).toBeGreaterThan(0)
    expect(restoreTeamBuilds(database, teamId)).toBe(true)
    expect(database.builds.get(buildId)!.artifactIds.flower).toEqual(
      savedFlower
    )
    expect(database.teams.get(teamId)!.savedOptimization).toBeUndefined()
  })

  it('makes a new build when another team uses the saved build', () => {
    const { database, teamId, buildId, savedFlower, result } = onSaved()
    const bennett = database.teamChars.new('Bennett')
    database.teams.new({
      loadoutData: [
        { teamCharId: bennett, buildType: 'real', buildId },
      ] as LoadoutDatum[],
    })
    expect(updatableBuild(database, teamId, buildId)).toBe(false)
    saveTeamResult(database, teamId, result, 'New', { update: ['Bennett'] })
    expect(database.builds.get(buildId)!.artifactIds.flower).toEqual(
      savedFlower
    )
    const saved = database.teams.get(teamId)!.savedOptimization!
    const [{ savedBuildId }] = Object.values(saved)
    expect(savedBuildId).not.toEqual(buildId)
    expect(database.builds.get(savedBuildId)).toMatchObject({
      name: 'New',
      srcTeamId: teamId,
    })
  })

  it('declines to restore a build changed since Save', () => {
    const { database, teamId, buildId, result } = onSaved()
    saveTeamResult(database, teamId, result, 'New', { update: ['Bennett'] })
    const other = database.arts.new({
      ...randomDevArtifact('flower'),
      location: '',
    })
    database.builds.set(buildId, (b) => {
      b.artifactIds = { ...b.artifactIds, flower: other }
    })
    expect(restoreTeamBuilds(database, teamId)).toBe(false)
    expect(database.builds.get(buildId)!.artifactIds.flower).toEqual(other)
  })

  it('saves only the members picked', () => {
    const { database, teamId, loadouts, art } = setup()
    const a = art('flower', '')
    const b = art('flower', '')
    const result = {
      builds: { Bennett: { flower: a }, Xingqiu: { flower: b } },
      weapons: {},
      optimized: ['Bennett', 'Xingqiu'],
    } as TeamOptResult
    saveTeamResult(database, teamId, result, 'Only Xingqiu', {
      members: ['Xingqiu'],
    })
    const team = database.teams.get(teamId)!
    expect(Object.keys(team.savedOptimization!)).toEqual([loadouts.Xingqiu])
    expect(
      team.loadoutData.find((d) => d?.teamCharId === loadouts.Bennett)!
        .buildType
    ).toEqual('equipped')
  })
})
