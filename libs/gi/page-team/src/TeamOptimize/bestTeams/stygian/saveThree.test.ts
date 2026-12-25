// juanlab: the three teams of Stygian Onslaught, saved together or not at all
import type { StygianBoss } from '@genshin-optimizer/engine/fight'
import {
  appliedStygianPreset,
  startsWithoutEnergy,
  stygianBosses,
} from '@genshin-optimizer/engine/fight'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { kqmStandardOf } from '@genshin-optimizer/gi/solver'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SearchSetting } from '../candidateTeam'
import { searchSnapshot } from '../candidateTeam'
import { DataChanged } from '../keptResult'
import { isOwned } from '../ownedCharacters'
import { createTeamRunner } from '../teamRunner'
import type { RunArgs } from '../testRuns'
import { built, mocked, resultOf, text } from '../testRuns'
import { stored, testDatabase, testNames } from '../testTeams'
import { saveThreeTeams } from './saveThree'
import { bossEnemy } from './season'
import { timedTeam, wornWeapons } from './sharing'
import type { ThreeOutcome, TrioRow } from './types'

const SHELLSPINNER = 1014061
const BLADE = 1012063
const WOLF = 1009061
const boss = (id: number): StygianBoss =>
  stygianBosses.find((b) => b.id === id)!

/** (Ayaka's Traveler and Diluc's companions are not owned) */
const HU_TAO: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']
const FURINA: CharacterKey[] = ['Furina', 'TravelerAnemo', 'Shenhe', 'Mona']
const BENNETT: CharacterKey[] = ['Bennett', 'Citlali', 'Escoffier', 'Diluc']
const TEAMS: [number, CharacterKey[]][] = [
  [SHELLSPINNER, HU_TAO],
  [BLADE, FURINA],
  [WOLF, BENNETT],
]

let database: ArtCharDatabase
/** An owned copy that Hu Tao's Xingqiu uses */
let copy: string
let outcome: ThreeOutcome
const names = {
  ...testNames(),
  nameOf: (b: StygianBoss) => `Against ${b.id}`,
}
const save = (over: Partial<ThreeOutcome> = {}) =>
  saveThreeTeams(database, { ...outcome, ...over }, names)

const loose = (key: WeaponKey) =>
  database.weapons.new({
    key,
    level: 90,
    ascension: 6,
    refinement: 5,
    location: '',
    lock: false,
  })

/** A row as a full run against its boss gives it, with a given result */
async function trioRow(
  id: number,
  members: CharacterKey[],
  copies: string[]
): Promise<TrioRow> {
  const snapshot = searchSnapshot(database, '', false)
  const setting: SearchSetting = {
    snapshot,
    work: snapshot.clone() as ArtCharDatabase,
    openTeamId: '',
    kqmTab: false,
    standard: kqmStandardOf({ rolls: 28 }),
    enemy: bossEnemy(boss(id), 'dire'),
    ...testNames(),
  }
  const made = await createTeamRunner({
    run: mocked(async (a: RunArgs) => resultOf(a, 50000)),
    isCancelled: () => false,
    isOpen: () => false,
  }).calculate(
    setting,
    {
      members,
      score: 1,
      rotation: {
        kind: 'library',
        text: text(members[0]!, members.slice(1)),
        opener: '',
      },
    },
    'full'
  )
  if (made.kind !== 'row') throw new Error(`No row: ${JSON.stringify(made)}`)
  const seconds = [100]
  return {
    boss: boss(id),
    team: timedTeam(made.row, seconds, [true], false),
    row: made.row,
    seconds: 100,
    settled: true,
    copies,
    unowned: [],
    alternatives: [],
  }
}

/** All that the database holds, in its storage and in memory, and the browser's own storage */
const everything = () => ({
  stored: stored(database),
  held: JSON.stringify(database.dataManagers.map((m) => m.entries)),
  marks: JSON.stringify(localStorage),
})

/** The third row, changed */
const third = (row: Partial<TrioRow['row']>): Partial<ThreeOutcome> => {
  const [one, two, last] = outcome.rows
  return {
    rows: [one!, two!, { ...last!, row: { ...last!.row!, ...row } as never }],
  }
}

/** Nothing is left of a save that fails */
async function leavesNothing(
  over: Partial<ThreeOutcome> = {},
  error: unknown = expect.anything()
) {
  const before = everything()
  await expect(save(over)).rejects.toEqual(error)
  expect(everything()).toEqual(before)
}

beforeEach(async () => {
  localStorage.clear()
  database = testDatabase().database
  for (const k of [
    'HuTao',
    'Yelan',
    'Furina',
    'Bennett',
    'TravelerGeo',
  ] as const)
    built(database, k)
  for (const k of ['Xingqiu', 'Zhongli'] as const)
    database.chars.getWithInitWeapon(k)
  copy = loose('SacrificialSword')
  const rows: TrioRow[] = []
  for (const [id, members] of TEAMS)
    rows.push(await trioRow(id, members, members === HU_TAO ? [copy] : []))
  outcome = {
    rows,
    beaten: 3,
    total: 300,
    difficulty: 'dire',
    worn: wornWeapons(database, ['HuTao', 'Furina', 'Bennett']),
    tried: 3,
    interrupted: false,
    budgetCut: false,
    without: [],
  }
  // (a time that a save changes)
  database.dbMeta.set({ lastEdit: 1 })
})

afterEach(() => {
  vi.restoreAllMocks()
})

const membersIn = (id: string) =>
  database.teams
    .get(id)!
    .loadoutData.map((d) => database.teamChars.get(d!.teamCharId)!.key)

describe('three teams saved', () => {
  it('each with its name, its boss and the difficulty, in the order of the rows', async () => {
    const ids = await save()
    expect(ids.map(membersIn)).toEqual(TEAMS.map(([, members]) => members))
    expect(database.teams.keys).toEqual(ids)
    for (const [i, [id]] of TEAMS.entries()) {
      const team = database.teams.get(ids[i]!)!
      expect(team.name).toBe(`Against ${id}`)
      for (const enemy of [team, team.teamOpt!.kqm!.enemy!]) {
        const preset = appliedStygianPreset(enemy)!
        expect([preset.boss.id, preset.difficulty]).toEqual([id, 'dire'])
        expect(startsWithoutEnergy(enemy)).toBe(true)
      }
      for (const { attacks, rotationTime } of [
        team.teamOpt!,
        team.teamOpt!.kqm!,
      ]) {
        expect(attacks![TEAMS[i]![1][0]!]!.length).toBeGreaterThan(0)
        expect(rotationTime).toBeGreaterThan(5)
      }
    }
    // (those the save added are not the user's)
    expect(isOwned(database, 'Escoffier')).toBe(false)
    expect(isOwned(database, 'Shenhe')).toBe(false)
    expect(isOwned(database, 'Xingqiu')).toBe(true)
  })

  it('without the weapons the others hold: real ones, copies and the mains’', async () => {
    // (Shenhe and Escoffier are owned: they are dealt what is free)
    for (const k of ['Shenhe', 'Escoffier', 'Mona'] as const)
      database.chars.getWithInitWeapon(k)
    const spear = loose('DragonsBane')
    const book = loose('TheWidsith')
    const [one, two, last] = outcome.rows
    const ids = await save({
      rows: [one!, { ...two!, copies: [spear] }, last!],
      worn: [...outcome.worn, book],
    })
    const locks = ids.map(
      (id): Partial<Record<CharacterKey, WeaponKey[]>> =>
        Object.fromEntries(
          Object.entries(
            database.teams.get(id)!.teamOpt!.kqm!.lockedWeapons ?? {}
          ).map(([k, list]) => [k, list!.map((w) => w.key)])
        )
    )
    const excluded = (i: number) =>
      database.teams.get(ids[i]!)!.teamOpt!.kqm!.excludedWeaponMembers ?? {}
    // (its own copies are free to each)
    expect(locks[0]!.Xingqiu).toEqual(['SacrificialSword'])
    expect(locks[1]!.Shenhe).toEqual(['DragonsBane'])
    expect(locks[1]!.Mona).toBeUndefined()
    expect(excluded(1).TheWidsith).toContain('Mona')
    expect(locks[2]!.Escoffier).toBeUndefined()
    expect(excluded(2).DragonsBane).toContain('Escoffier')
    expect(excluded(0).DragonsBane).toContain('Zhongli')
  })

  it('but one whose time is not settled, whose weapons stay its own', async () => {
    const [one, two, last] = outcome.rows
    const ids = await save({ rows: [one!, { ...two!, settled: false }, last!] })
    expect(ids.map(membersIn)).toEqual([HU_TAO, BENNETT])
    expect(database.chars.get('Shenhe')).toBeUndefined()
  })

  it('none settled: it says so', async () => {
    const rows = outcome.rows.map((r) => ({ ...r, settled: false }))
    await leavesNothing({ rows }, new Error('Nothing to save.'))
    await leavesNothing({ rows: [] }, new Error('Nothing to save.'))
  })
})

describe('a save that fails on the third team leaves nothing', () => {
  /** The calls to it from the nth on fail so */
  const fromCall = (n: number, fail: () => never | string) => {
    let calls = 0
    return (real: () => unknown) => (++calls >= n ? fail() : real())
  }
  const boom = () => {
    throw new Error('Boom')
  }

  it('its rotation does not play', async () => {
    const { rotation } = outcome.rows[2]!.row!
    await leavesNothing(
      third({ rotation: { ...rotation, text: '???' } }),
      new Error('The rotation could not be played.')
    )
  })

  it('a member of it has no build', async () => {
    const { result } = outcome.rows[2]!.row!
    const { Diluc: _, ...builds } = result.builds
    await leavesNothing(
      third({ result: { ...result, builds } }),
      new Error('Diluc has no build.')
    )
  })

  it('its data has changed', async () => {
    const { flower } = database.chars.get('Bennett')!.equippedArtifacts
    database.arts.remove(flower)
    database.dbMeta.set({ lastEdit: 1 })
    const before = everything()
    await expect(save()).rejects.toBeInstanceOf(DataChanged)
    expect(everything()).toEqual(before)
  })

  it('a loadout of a character just added cannot be made', async () => {
    const make = database.teamChars.new.bind(database.teamChars)
    // (Citlali's: the tenth)
    const at = fromCall(10, boom)
    vi.spyOn(database.teamChars, 'new').mockImplementation(
      (...args) => at(() => make(...args)) as string
    )
    await leavesNothing({}, new Error('Boom'))
  })

  it('the team cannot be made', async () => {
    const make = database.teams.new.bind(database.teams)
    const at = fromCall(3, () => '')
    vi.spyOn(database.teams, 'new').mockImplementation(
      (...args) => at(() => make(...args)) as string
    )
    await leavesNothing({}, new Error('The team could not be made.'))
  })

  it('and whoever follows the database fails as it is taken back', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { rotation } = outcome.rows[2]!.row!
    const failed = vi.fn(boom)
    let undoing = false
    for (const manager of [
      database.teams,
      database.teamChars,
      database.buildTcs,
      database.optConfigs,
      database.chars,
      database.weapons,
    ])
      manager.followAny((_: string, reason: string) => {
        undoing ||= reason === 'remove'
        if (undoing) failed()
      })
    await leavesNothing(
      third({ rotation: { ...rotation, text: '???' } }),
      new Error('The rotation could not be played.')
    )
    expect(failed).toHaveBeenCalled()
  })

  it('but what the user did meanwhile, a weapon given to a character just added included', async () => {
    const mine = loose('AquilaFavonia')
    const spear = loose('SkywardSpine')
    const { rotation } = outcome.rows[2]!.row!
    const teams = new Set<string>()
    const stop = database.teams.followAny((id) => {
      if (teams.size === 3) return
      teams.add(id)
      if (teams.size !== 3) return
      // (Shenhe and Escoffier came with the save)
      for (const [weapon, location] of [
        [mine, 'Xingqiu'],
        [spear, 'Shenhe'],
      ] as const)
        database.weapons.set(weapon, { location })
    })
    const before = database.weapons.keys
    database.dbMeta.set({ lastEdit: 1 })
    await expect(
      save(third({ rotation: { ...rotation, text: '???' } }))
    ).rejects.toThrow('The rotation could not be played.')
    stop()
    expect(database.weapons.keys).toEqual(before)
    expect(database.weapons.get(mine)!.location).toBe('Xingqiu')
    expect(database.weapons.get(spear)!.location).toBe('')
    expect(database.teams.keys).toEqual([])
    expect(database.chars.get('Shenhe')).toBeUndefined()
    // (the database was edited)
    expect(database.dbMeta.get().lastEdit).toBeGreaterThan(1)
  })
})
