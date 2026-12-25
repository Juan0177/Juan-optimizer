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
import { readAddedBySave, writeAddedBySave } from '../prefs'
import { createTeamRunner } from '../teamRunner'
import type { RunArgs } from '../testRuns'
import { built, mocked, resultOf, text } from '../testRuns'
import { stored, testDatabase, testNames } from '../testTeams'
import { saveThreeTeams } from './saveThree'
import { bossEnemy } from './season'
import { timedTeam, wornWeapons } from './sharing'
import type { ThreeOutcome, TrioRow } from './types'

// (every boss of the season has its fight modelled: the tag is tried on one taken as if not)
vi.mock('./season', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hpOverDps: (bossId: number) => bossId === 1009061,
}))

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

/** Where the marks of the characters that a save added are, in the browser's storage */
const MARKS = 'juanlabBestTeams.added'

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

const marked = () => Object.keys(readAddedBySave(database.dbIndex)).sort()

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

  it('only that of the boss whose time is HP ÷ DPS says so in its description', async () => {
    const ids = await save()
    const said = 'bestTeams.stygian.hpOverDps. bestTeams.stygian.hpOverDpsTip.'
    const says = ids.map((id) =>
      database.teams.get(id)!.description.endsWith(said)
    )
    expect(says).toEqual([false, false, true])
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

  it('its characters are marked as added as soon as a team is made', async () => {
    const [one, two, last] = outcome.rows
    let marks: ReturnType<typeof marked> | undefined
    const stop = database.teams.followAny(() => {
      if (database.teams.keys.length === 2) marks ??= marked()
    })
    await save({ rows: [two!, one!, last!] })
    stop()
    expect(marks).toEqual(['Mona', 'Shenhe', 'TravelerAnemo'])
    expect(marked()).toEqual([
      'Citlali',
      'Diluc',
      'Escoffier',
      'Mona',
      'Shenhe',
      'TravelerAnemo',
    ])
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
    database.dbMeta.follow(() => {
      if (undoing) failed()
    })
    await leavesNothing(
      third({ rotation: { ...rotation, text: '???' } }),
      new Error('The rotation could not be played.')
    )
    expect(failed).toHaveBeenCalled()
  })

  it('and the page fails to follow what is put back in the browser', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { rotation } = outcome.rows[2]!.row!
    let undoing = false
    database.teams.followAny((_, reason) => {
      undoing ||= reason === 'remove'
    })
    const send = window.dispatchEvent.bind(window)
    const failed = vi.fn(boom)
    vi.spyOn(window, 'dispatchEvent').mockImplementation((event) =>
      undoing ? failed() : send(event)
    )
    // (the first to write there is one that added characters)
    const [one, two, last] = third({
      rotation: { ...rotation, text: '???' },
    }).rows!
    await leavesNothing(
      { rows: [two!, one!, last!] },
      new Error('The rotation could not be played.')
    )
    expect(failed).toHaveBeenCalled()
  })

  it('marks of before stay word for word, an old one of a character it added too', async () => {
    const { rotation } = outcome.rows[2]!.row!
    const mark = (weapon: string) => `{"weapon":"${weapon}","constellation":0}`
    localStorage.setItem(
      MARKS,
      `{ "2": {"Xiao":${mark('w1')}}, "1": {"Shenhe":${mark('w2')}, "Albedo":${mark('w3')}} }`
    )
    await leavesNothing(third({ rotation: { ...rotation, text: '???' } }))
  })
})

describe('a save that fails keeps what the user did meanwhile', () => {
  /** The third team fails, after this is done while its rotation is played */
  async function failsAfter(act: () => void) {
    const { rotation } = outcome.rows[2]!.row!
    let done = false
    const stop = database.teams.followAny((_, __, team) => {
      if (done || database.teams.keys.length < 3 || !team?.rotationDocuments)
        return
      done = true
      act()
    })
    database.dbMeta.set({ lastEdit: 1 })
    await expect(
      save(third({ rotation: { ...rotation, text: '???' } }))
    ).rejects.toThrow('The rotation could not be played.')
    stop()
    expect(done).toBe(true)
    expect(database.teams.keys).toEqual([])
    expect(database.buildTcs.keys).toEqual([])
    // (the database was edited)
    expect(database.dbMeta.get().lastEdit).toBeGreaterThan(1)
  }
  const isTheUsers = (key: CharacterKey) => {
    expect(database.chars.get(key), key).toBeTruthy()
    expect(marked()).not.toContain(key)
    expect(isOwned(database, key)).toBe(true)
  }

  it('a weapon given to a character of theirs, and to one it added', async () => {
    const mine = loose('AquilaFavonia')
    const spear = loose('SkywardSpine')
    const before = database.weapons.keys
    await failsAfter(() => {
      database.weapons.set(mine, { location: 'Xingqiu' })
      database.weapons.set(spear, { location: 'Shenhe' })
    })
    // (hers when she was added is not left)
    expect(database.weapons.keys).toEqual(before)
    expect(database.weapons.get(mine)!.location).toBe('Xingqiu')
    expect(database.weapons.get(spear)!.location).toBe('Shenhe')
    isTheUsers('Shenhe')
    expect(database.chars.keys).toHaveLength(8)
    expect(marked()).toEqual([])
  })

  it('levels, talents, a loadout, a build or an artifact of characters it added', async () => {
    const chars = database.chars.keys
    const loadouts = database.teamChars.keys
    let loadout = ''
    await failsAfter(() => {
      database.chars.set('Shenhe', { level: 80 })
      database.chars.set('Diluc', { talent: { auto: 10, skill: 9, burst: 9 } })
      loadout = database.teamChars.new('Mona', { name: 'Mine' })
      database.builds.new({ characterKey: 'Citlali', name: 'Mine' })
      const [id, piece] = database.arts.entries[0]!
      database.arts.set(id, { ...piece, location: 'Escoffier' })
    })
    const kept = ['Shenhe', 'Mona', 'Citlali', 'Escoffier', 'Diluc'] as const
    expect([...database.chars.keys].sort()).toEqual([...chars, ...kept].sort())
    for (const key of kept) {
      isTheUsers(key)
      const { equippedWeapon } = database.chars.get(key)!
      expect(database.weapons.get(equippedWeapon)).toBeTruthy()
    }
    expect(database.chars.get('Shenhe')!.level).toBe(80)
    // (its own loadouts are not left)
    expect(database.teamChars.keys).toEqual([...loadouts, loadout])
    expect(database.optConfigs.keys).toEqual([
      database.teamChars.get(loadout)!.optConfigId,
    ])
    expect(marked()).toEqual([])
  })

  it('the Travelers’ gear, which keeps none it added', async () => {
    const sword = loose('SkywardBlade')
    await failsAfter(() =>
      database.weapons.set(sword, { location: 'Traveler' })
    )
    expect(database.chars.get('TravelerAnemo')).toBeUndefined()
    expect(database.chars.get('TravelerGeo')!.equippedWeapon).toBe(sword)
    expect(database.weapons.get(sword)!.location).toBe('Traveler')
  })

  it('a mark made by something else, and none of a character that is theirs now', async () => {
    const mark = { weapon: 'weapon_99', constellation: 0 }
    await failsAfter(() => {
      const marks = readAddedBySave(database.dbIndex)
      writeAddedBySave(database.dbIndex, { ...marks, Xiao: mark })
      database.chars.set('Shenhe', { level: 80 })
    })
    expect(readAddedBySave(database.dbIndex)).toEqual({ Xiao: mark })
    isTheUsers('Shenhe')
  })

  it('and an old mark of a character that is theirs now is not put back', async () => {
    const mark = { weapon: 'weapon_99', constellation: 0 }
    writeAddedBySave(database.dbIndex, { Shenhe: mark, Xiao: mark })
    await failsAfter(() => database.chars.set('Shenhe', { level: 80 }))
    expect(readAddedBySave(database.dbIndex)).toEqual({ Xiao: mark })
  })
})
