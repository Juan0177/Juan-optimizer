// juanlab: find the best teams, tests of the main's useful rolls
import {
  allArtifactSlotKeys,
  type CharacterKey,
  charKeyToLocCharKey,
  type SubstatKey,
} from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { searchMainRolls } from './mainRolls'
import { neutralEnemy } from './stygian/season'
import {
  entry,
  libraryOf,
  libraryTeam,
  stored,
  TEXT,
  testDatabase,
  testNames,
} from './testTeams'

/** Two rolls of CRIT Rate, one of ER and one of DEF a piece, at the average roll */
const LINES: [SubstatKey, number][] = [
  ['critRate_', 6.6],
  ['enerRech_', 5.5],
  ['def', 19.7],
]

const pieces = (database: ArtCharDatabase, location: string, lines = LINES) =>
  Object.fromEntries(
    allArtifactSlotKeys.map((slotKey) => [
      slotKey,
      database.arts.new({
        setKey: 'CrimsonWitchOfFlames',
        slotKey,
        level: 20,
        rarity: 5,
        mainStatKey:
          slotKey === 'flower'
            ? 'hp'
            : slotKey === 'plume'
              ? 'atk'
              : slotKey === 'goblet'
                ? 'pyro_dmg_'
                : 'hp_',
        location: location as never,
        lock: false,
        substats: lines.map(([key, value]) => ({ key, value })),
      }),
    ])
  )

const homa = (database: ArtCharDatabase, location: string) =>
  database.weapons.new({
    key: 'StaffOfHoma',
    level: 90,
    ascension: 6,
    refinement: 1,
    location: location as never,
    lock: false,
  })

let database: ArtCharDatabase
let team: ReturnType<typeof testDatabase>['team']
const library = libraryOf(entry(libraryTeam, TEXT))

beforeEach(() => {
  ;({ database, team } = testDatabase())
  database.chars.getWithInitWeapon('HuTao')
  homa(database, charKeyToLocCharKey('HuTao'))
  pieces(database, charKeyToLocCharKey('HuTao'))
})

const rollsOf = (openTeamId: string, main: CharacterKey = 'HuTao') =>
  searchMainRolls({
    database,
    openTeamId,
    kqmTab: true,
    main,
    library,
    ...testNames(),
  })

describe('searchMainRolls', () => {
  it('counts the rolls that raise the main’s damage in the open team’s rotation', async () => {
    const id = team(libraryTeam, TEXT)
    const before = stored(database)
    const found = (await rollsOf(id))!
    expect(found.useful).toContain('critRate_')
    expect(found.useful).not.toContain('def')
    // (her Burst is not in the rotation: no Energy Recharge is needed)
    expect(found.raw).toBeCloseTo(10, 0)
    expect(stored(database)).toBe(before)
  })

  it('Energy Recharge rolls count up to the open rotation’s requirement', async () => {
    const id = team(libraryTeam, TEXT.replace('HuTao E ', 'HuTao E Q '))
    const none = (await rollsOf(team(libraryTeam, TEXT)))!
    const withBurst = (await rollsOf(id))!
    expect(withBurst.raw - none.raw).toBeGreaterThan(1)
    expect(withBurst.raw - none.raw).toBeLessThanOrEqual(5.01)
  })

  it('reads the build chosen in the open team, for both what is useful and the count', async () => {
    const id = team(libraryTeam, TEXT)
    const artifactIds = pieces(database, '', [
      ['critDMG_', 26.4],
      ['def', 19.7],
    ])
    const buildId = database.builds.new({
      name: 'chosen',
      characterKey: 'HuTao',
      weaponId: homa(database, ''),
      artifactIds: artifactIds as never,
    })
    database.teams.set(id, (t) => {
      t.loadoutData[0]!.buildType = 'real'
      t.loadoutData[0]!.buildId = buildId
    })
    // (4 rolls of CRIT DMG a piece)
    expect((await rollsOf(id))!.raw).toBeCloseTo(20, 0)
  })

  it('a team with no rotation written: by the main’s best one', async () => {
    const found = (await rollsOf(team(['HuTao', 'Diona'])))!
    expect(found.useful).toContain('critRate_')
    expect(found.raw).toBeGreaterThanOrEqual(9.9)
  })

  it('a main that is not in the open team: by its best rotation too', async () => {
    const found = await rollsOf(team(['Yelan', 'Diona']))
    expect(found!.useful).toContain('critRate_')
  })

  it('attacks entered by hand: by those, all its Energy Recharge counted', async () => {
    const id = team(['HuTao', 'Diona'])
    database.teams.set(id, {
      teamOpt: {
        ...initTeamOpt(),
        attacks: {
          HuTao: [{ path: ['charged', 'dmg'], hits: 1, hitMode: 'avgHit' }],
        },
      },
    })
    const found = await searchMainRolls({
      database,
      openTeamId: id,
      kqmTab: false,
      main: 'HuTao',
      library: libraryOf(),
      ...testNames(),
    })
    expect(found!.raw).toBeCloseTo(15, 0)
  })

  it('no rotation that gives it damage: undefined, never "no useful stat"', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    database.chars.getWithInitWeapon('Diona')
    const location = charKeyToLocCharKey('Diona')
    pieces(database, location)
    expect(
      await searchMainRolls({
        database,
        openTeamId: team(['Diona', 'HuTao']),
        kqmTab: true,
        main: 'Diona',
        library: libraryOf(),
        ...testNames(),
      })
    ).toBeUndefined()
    error.mockRestore()
  })

  it('a main without a complete build has none', async () => {
    expect(await rollsOf(team(['Yelan', 'Diona']), 'Yelan')).toBeUndefined()
  })

  it('no open team: the rolls of the gear worn', async () => {
    const before = stored(database)
    const found = await searchMainRolls({
      database,
      openTeamId: '',
      kqmTab: false,
      main: 'HuTao',
      library,
      ...testNames(),
    })
    expect(found!.useful).toContain('critRate_')
    expect(found!.useful).not.toContain('def')
    // (two rolls of CRIT Rate a piece)
    expect(found!.raw).toBeGreaterThanOrEqual(9.9)
    expect(stored(database)).toBe(before)
  })

  it('an enemy given: the run is made against it', async () => {
    const against = async (enemy?: ReturnType<typeof neutralEnemy>) => {
      // (the copies the search makes: its teams are in the last)
      const clone = vi.spyOn(ArtCharDatabase.prototype, 'clone')
      const found = await searchMainRolls({
        database,
        openTeamId: '',
        kqmTab: false,
        main: 'HuTao',
        library,
        enemy,
        ...testNames(),
      })
      expect(found!.useful).toContain('critRate_')
      const made = clone.mock.results.flatMap(
        ({ value }) => (value as ArtCharDatabase).teams.values
      )
      clone.mockRestore()
      expect(made).toHaveLength(1)
      return [made[0]!, made[0]!.teamOpt!.kqm!.enemy!]
    }
    for (const made of await against(neutralEnemy('fearless', true))) {
      expect(made.fightSettings?.fullEnergy).toBe(false)
      expect(made.enemyOverride.enemyLevel).toBe(105)
      expect(made.freezeImmune).toBe(true)
    }
    for (const made of await against()) {
      expect(made.fightSettings).toBeUndefined()
      expect(made.enemyOverride.enemyLevel).toBe(100)
    }
  })
})
