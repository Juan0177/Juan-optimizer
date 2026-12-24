// juanlab: find the best teams, a row saved as a new team
import { readFileSync } from 'node:fs'
import { automaticEnergyCalculator } from '@genshin-optimizer/engine/energy'
import { kqmBurstEvery } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { kqmStandardOf } from '@genshin-optimizer/gi/solver'
import type { i18n } from 'i18next'
import { beforeEach, describe, expect, it } from 'vitest'
import { versionRoot } from '../kqmVersions'
import { kqmRotationId, writtenRotationOf } from '../rotationStore'
import { DataChanged, dataStamp, saveKeepingResult } from './keptResult'
import { isOwned } from './ownedCharacters'
import { saveBestTeam } from './saveTeam'
import { findBestTeams } from './search'
import type { BestTeamRow } from './searchRows'
import type { RunArgs } from './testRuns'
import { built, resultOf } from './testRuns'
import { entry, libraryOf, TEXT, testDatabase, testNames } from './testTeams'

const MEMBERS: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']
const standard = kqmStandardOf({ rolls: 28 })
let database: ArtCharDatabase
let openTeamId: string
let opts: Parameters<typeof saveBestTeam>[2]

/** A row of the four, from a KQM run with a given result */
async function searched(unbuilt: CharacterKey[] = ['Zhongli']) {
  const { rows } = await findBestTeams({
    run: async (a: RunArgs) => resultOf(a, 50000),
    database,
    openTeamId,
    kqmTab: true,
    main: 'HuTao',
    pool: MEMBERS.slice(1),
    locked: MEMBERS.slice(1),
    standard,
    rollKey: 'custom:28',
    library: libraryOf(entry(MEMBERS, TEXT)),
    ...testNames(),
  })
  const row = rows[0]!
  expect(MEMBERS.filter((k) => row.sources[k]!.kind === 'tc')).toEqual(unbuilt)
  return row
}

/** The storage's entries, without those of the keys (nor the time of the last change) */
const entries = (without: ReadonlySet<string> = new Set()) =>
  Object.fromEntries(
    database.storage.entries.filter(
      ([key]) => key !== 'dbMeta' && !without.has(key)
    )
  )
const keysOf = () => new Set(database.storage.entries.map(([key]) => key))

/** Saving it fails, and the database is as before */
async function leavesNothing(row: BestTeamRow) {
  const before = entries()
  await expect(
    saveBestTeam(database, row, { ...opts, openTeamId })
  ).rejects.toThrow()
  expect(entries()).toEqual(before)
}

beforeEach(() => {
  localStorage.clear()
  const made = testDatabase()
  database = made.database
  for (const k of ['HuTao', 'Yelan', 'Xingqiu'] as const) built(database, k)
  openTeamId = made.team(MEMBERS, TEXT)
  opts = {
    name: 'Hu Tao, Yelan',
    openTeamId,
    kqm: true,
    ...testNames(),
  }
})

describe('a saved row', () => {
  it('is a team of its own, on real builds, TC builds and the rotation of both tabs', async () => {
    const row = await searched()
    const teams = database.teams.keys.length
    const tcs = database.buildTcs.keys.length
    const id = await saveBestTeam(database, row, opts)
    expect(database.teams.keys.length).toBe(teams + 1)
    expect(database.buildTcs.keys.length).toBe(tcs + 1)
    const team = database.teams.get(id)!
    expect(team.name).toBe('Hu Tao, Yelan')
    expect(team.loadoutData.map((d) => d!.buildType)).toEqual([
      'equipped',
      'equipped',
      'equipped',
      'tc',
    ])
    const tc = database.buildTcs.get(team.loadoutData[3]!.buildTcId)!
    const { rolls } = row.sources.Zhongli as { rolls: number }
    expect(tc.name).toBe(`Hu Tao, Yelan (TC ${rolls})`)
    expect(tc).toMatchObject({
      characterKey: 'Zhongli',
      origin: 'kqm',
      srcTeamId: id,
      character: { level: 90, talent: { auto: 10, skill: 10, burst: 10 } },
      weapon: row.result.builds.Zhongli!.weapon,
    })
    for (const rid of [id, kqmRotationId(id)])
      expect(writtenRotationOf(database, rid).text).toBe(row.rotation.text)
    expect(team.teamOpt!.rotationTime).toBeGreaterThan(10)
    expect(team.teamOpt!.attacks.HuTao!.length).toBeGreaterThan(0)
    expect(team.teamOpt!.kqm!.attacks!.HuTao!.length).toBeGreaterThan(0)
    expect(team.teamOpt!.kqm!.standard).toEqual(row.standard)
    expect(versionRoot(database, id)).toBe(id)
  })

  it('adds to the database and changes nothing in it', async () => {
    const row = await searched()
    const before = entries()
    const known = keysOf()
    await saveBestTeam(database, row, opts)
    const added = new Set([...keysOf()].filter((key) => !known.has(key)))
    expect(added.size).toBeGreaterThan(5)
    expect(entries(added)).toEqual(before)
  })

  it('has the enemy, switches and extra buffs of the tab it was searched from', async () => {
    database.teams.set(openTeamId, (team) => {
      const teamOpt = (team.teamOpt = initTeamOpt())
      teamOpt.kqm = {
        ...teamOpt.kqm!,
        attacks: {},
        enemy: {
          enemyOverride: { ...team.enemyOverride, pyro_enemyRes_: 70 },
        },
        bonusStats: { team: { atk_: 20 } },
        passives: { Zhongli: { BlackTassel: { passive: 'on' } } },
      }
    })
    const row = await searched()
    const id = await saveBestTeam(database, row, opts)
    const team = database.teams.get(id)!
    expect(team.enemyOverride.pyro_enemyRes_).toBe(70)
    expect(team.teamOpt!.kqm!.enemy!.enemyOverride.pyro_enemyRes_).toBe(70)
    expect(team.teamOpt!.bonusStats).toEqual({ team: { atk_: 20 } })
    expect(
      database.teamChars.get(team.loadoutData[3]!.teamCharId)!.conditional
    ).toMatchObject({ BlackTassel: { passive: 'on' } })
  })

  it('has the switches and bonus stats its real members were played with', async () => {
    const huTao = database.teams.get(openTeamId)!.loadoutData[0]!.teamCharId
    database.teamChars.set(huTao, {
      bonusStats: { atk: 100 },
      conditional: { HuTao: { skill: 'on' } } as never,
    })
    const id = await saveBestTeam(database, await searched(), opts)
    const own = database.teams.get(id)!.loadoutData[0]!.teamCharId
    expect(own).not.toBe(huTao)
    expect(database.teamChars.get(own)).toMatchObject({
      bonusStats: { atk: 100 },
      conditional: { HuTao: { skill: 'on' } },
    })
  })

  it('keeps the build chosen in the open team', async () => {
    const char = database.chars.get('Yelan')!
    const buildId = database.builds.new({
      name: 'chosen',
      characterKey: 'Yelan',
      weaponId: char.equippedWeapon,
      artifactIds: { ...char.equippedArtifacts },
    })
    database.teams.set(openTeamId, (team) => {
      Object.assign(team.loadoutData[1]!, { buildType: 'real', buildId })
    })
    const id = await saveBestTeam(database, await searched(), opts)
    expect(database.teams.get(id)!.loadoutData[1]).toMatchObject({
      buildType: 'real',
      buildId,
    })
  })

  it('never changes an owned character', async () => {
    database.chars.set('Zhongli', {
      key: 'Zhongli',
      level: 20,
      constellation: 1,
      talent: { auto: 1, skill: 2, burst: 3 },
    })
    const owned = JSON.stringify(database.chars.get('Zhongli'))
    const id = await saveBestTeam(database, await searched(), opts)
    expect(JSON.stringify(database.chars.get('Zhongli'))).toBe(owned)
    const { buildTcId } = database.teams.get(id)!.loadoutData[3]!
    expect(database.buildTcs.get(buildTcId)!.character).toMatchObject({
      level: 90,
      constellation: 1,
    })
  })

  it('adds a character not owned, at the constellation it was played at', async () => {
    const made = testDatabase()
    database = made.database
    for (const k of ['HuTao', 'Yelan', 'Zhongli'] as const) built(database, k)
    openTeamId = made.team(['HuTao', 'Yelan'])
    expect(database.chars.get('Xingqiu')).toBeUndefined()
    const row = await searched(['Xingqiu'])
    const id = await saveBestTeam(database, row, { ...opts, openTeamId })
    const { buildTcId } = database.teams.get(id)!.loadoutData[2]!
    expect(database.buildTcs.get(buildTcId)!.character!.constellation).toBe(6)
    expect(database.chars.get('Xingqiu')!.constellation).toBe(6)
    // (and gone again, with its weapon, when the team cannot be made)
    database.teams.remove(id)
    database.chars.remove('Xingqiu')
    await leavesNothing({ ...row, rotation: { ...row.rotation, text: '???' } })
  })

  it('has a name of its own', async () => {
    const row = await searched()
    await saveBestTeam(database, row, opts)
    const id = await saveBestTeam(database, row, opts)
    expect(database.teams.get(id)!.name).toBe('Hu Tao, Yelan (2)')
  })
})

/** Hu Tao's rows with each of these */
async function rowsWith(teams: CharacterKey[][]) {
  const { rows } = await findBestTeams({
    run: async (a: RunArgs) => resultOf(a, 50000),
    database,
    openTeamId,
    kqmTab: true,
    main: 'HuTao',
    pool: [...new Set(teams.flatMap((t) => t.slice(1)))],
    locked: [],
    standard,
    rollKey: 'custom:28',
    library: libraryOf(
      ...teams.map((t) =>
        entry(
          t,
          `${t[3]} E Q -> ${t[2]} E Q N1 -> ${t[1]} E Q N2 -> HuTao E 8[N2 CA J] -> ${t[3]}`
        )
      )
    ),
    ...testNames(),
  })
  return teams.map(
    (t) =>
      rows.find((r) => [...r.members].sort().join() === [...t].sort().join())!
  )
}

describe('characters not owned', () => {
  const [XINGQIU, ZHONGLI]: CharacterKey[][] = [
    ['HuTao', 'Yelan', 'Xingqiu', 'Bennett'],
    ['HuTao', 'Yelan', 'Zhongli', 'Furina'],
  ]
  it('stay so once a save has added them, not those added by hand', async () => {
    const [one] = await rowsWith([XINGQIU!])
    await saveBestTeam(database, one!, opts)
    expect(database.chars.get('Bennett')).toBeTruthy()
    expect(isOwned(database, 'Bennett')).toBe(false)
    // (in the database before)
    expect(isOwned(database, 'Zhongli')).toBe(true)
    // (saved again: it still is the first save that added it)
    await saveBestTeam(database, one!, opts)
    expect(isOwned(database, 'Bennett')).toBe(false)
    database.chars.getWithInitWeapon('Furina')
    const [two] = await rowsWith([ZHONGLI!])
    await saveBestTeam(database, two!, opts)
    expect(isOwned(database, 'Furina')).toBe(true)
  })

  it('leave no mark when the save fails', async () => {
    const [one] = await rowsWith([XINGQIU!])
    const stored = JSON.stringify(localStorage)
    await leavesNothing({ ...one!, rotation: { ...one!.rotation, text: '?' } })
    expect(JSON.stringify(localStorage)).toBe(stored)
    database.chars.getWithInitWeapon('Bennett')
    expect(isOwned(database, 'Bennett')).toBe(true)
  })
})

describe('the other rows of a search, once a team saved from it is deleted', () => {
  it.each([
    // (in no team before; Fischl's Witch's Homework, which a save turns on)
    ['Bennett', 'Fischl'],
    // (in another team, with switches of its own)
    ['Fischl', 'Bennett'],
  ] as CharacterKey[][])('can be saved: with %s and %s', async (loose, used) => {
    for (const k of ['Bennett', 'Fischl'] as const) built(database, k)
    const inTeam = database.teamChars.new(used!, {
      bonusStats: { atk: 5 },
    } as never)
    const other = database.teams.new({
      loadoutData: [{ teamCharId: inTeam }] as never,
    })
    const teams: CharacterKey[][] = [
      ['HuTao', 'Yelan', 'Xingqiu', loose!],
      ['HuTao', 'Yelan', used!, 'Furina'],
    ]
    const made = { data: dataStamp(database, openTeamId) }
    const [one, two] = await rowsWith(teams)
    expect(one!.sources[loose!]!.kind).toBe('own')
    expect(two!.sources.Furina!.kind).toBe('tc')
    const save = (row: BestTeamRow) =>
      saveKeepingResult(database, openTeamId, true, 'en', made, () =>
        saveBestTeam(database, row, opts)
      )
    /** As the app deletes a team, its loadouts too when asked */
    const remove = (id: string, loadouts: boolean) => {
      const { loadoutData } = database.teams.get(id)!
      database.teams.remove(id)
      if (loadouts)
        for (const d of loadoutData) database.teamChars.remove(d!.teamCharId)
    }
    remove(await save(one!), true)
    remove(await save(two!), false)
    remove(await save(two!), true)
    await save(one!)
    // (what they play with really changes)
    database.teams.remove(other)
    database.teamChars.set(inTeam, { bonusStats: { atk: 9 } } as never)
    for (const { key, id } of database.teamChars.entries.map(([id, c]) => ({
      id,
      key: c.key,
    })))
      if (key === used && id !== inTeam) database.teamChars.remove(id)
    await expect(save(two!)).rejects.toBeInstanceOf(DataChanged)
  })
})

describe('the description of a saved team', () => {
  /** The page's texts, with the names of the tests */
  const inLanguage = (language: 'it' | 'en') => {
    const texts = JSON.parse(
      readFileSync(
        `${process.cwd().split('/libs/')[0]}/libs/gi/localization/assets/locales/${language}/juanlab.json`,
        'utf8'
      )
    ).bestTeams as Record<string, string>
    const names = testNames().i18n
    const textOf = (key: string, count?: string | number) =>
      texts[count === 1 ? `${key}_one` : `${key}_other`] ?? texts[key] ?? key
    return {
      t: (key: string, options: Record<string, string | number> = {}) =>
        key.startsWith('juanlab:bestTeams.')
          ? Object.entries(options).reduce(
              (text, [k, v]) => text.replaceAll(`{{${k}}}`, `${v}`),
              textOf(key.slice('juanlab:bestTeams.'.length), options['count'])
            )
          : names.t(key),
    } as unknown as i18n
  }
  const described = async (language: 'it' | 'en', teams: CharacterKey[]) => {
    const [row] = await rowsWith([teams])
    const id = await saveBestTeam(database, row!, {
      ...opts,
      i18n: inLanguage(language),
    })
    const { description, loadoutData } = database.teams.get(id)!
    return {
      description,
      loadouts: Object.fromEntries(
        loadoutData.map((d) => {
          const c = database.teamChars.get(d!.teamCharId)!
          return [c.key, c.description]
        })
      ),
    }
  }

  it('says that it was made automatically, and whom the save added', async () => {
    const members: CharacterKey[] = ['HuTao', 'Yelan', 'Bennett', 'Furina']
    const { description, loadouts } = await described('en', members)
    expect(description).toBe(
      'Made automatically by “Find the best teams”. Added to the characters because they were not there: Bennett, Furina.'
    )
    const added =
      'Character added automatically by “Find the best teams” because it was not there.'
    expect(loadouts).toEqual({
      HuTao: '',
      Yelan: '',
      Bennett: added,
      Furina: added,
    })
  })

  it.each([
    [
      'it',
      "Creato in automatico da “Trova i team migliori”. Aggiunto ai personaggi perché non c'era: Bennett.",
    ],
    [
      'en',
      'Made automatically by “Find the best teams”. Added to the characters because it was not there: Bennett.',
    ],
  ] as const)('names the only one it added (%s)', async (language, text) => {
    const members: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Bennett']
    expect((await described(language, members)).description).toBe(text)
  })

  it('names nobody when nobody was added; what the user has keeps its own', async () => {
    database.teams.set(openTeamId, { description: 'mine' })
    const [first] = database.teamChars.keys
    database.teamChars.set(first!, { description: 'my loadout' })
    const { description, loadouts } = await described('it', MEMBERS)
    expect(description).toBe('Creato in automatico da “Trova i team migliori”.')
    expect(Object.values(loadouts).join('')).toBe('')
    expect(database.teams.get(openTeamId)!.description).toBe('mine')
    expect(database.teamChars.get(first!)!.description).toBe('my loadout')
  })
})

describe('the ER settings of a saved row', () => {
  const four: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Bennett']
  const text =
    'Bennett E Q -> Xingqiu E Q N1 -> Yelan E Q N2 -> HuTao E 8[N2 CA J] 3[N5] -> Bennett'
  /** Yelan's Burst set by hand to one rotation in three, on the open team's tab */
  const setByHand = (
    kqm = true,
    energySource: 'calculator' | 'manual' = 'calculator'
  ) =>
    database.teams.set(openTeamId, (team) => {
      const calculator = automaticEnergyCalculator(
        MEMBERS,
        undefined,
        25,
        'HuTao',
        {},
        undefined
      )
      Object.assign(calculator.members.Yelan!, {
        burstEvery: 3,
        edited: ['burstEvery'],
      })
      calculator.clearTime = 60
      team.teamOpt = initTeamOpt()
      const energy = { energySource, energyCalculator: calculator }
      team.teamOpt.kqm = {
        ...team.teamOpt.kqm!,
        attacks: {},
        ...(kqm && energy),
      }
      if (!kqm) Object.assign(team.teamOpt, energy)
    })
  const runs: TeamOptEnergyCalculator[] = []
  async function saved(
    members: CharacterKey[],
    library: string,
    kqmTab = true
  ) {
    runs.length = 0
    const { rows } = await findBestTeams({
      run: async (a: RunArgs) => {
        runs.push(a.teamOpt.kqm!.energyCalculator!)
        const result = resultOf(a, 50000)
        const played = await a.replay!({
          constellations: {},
          gear: {},
          overrides: {},
        })
        result.played!.energy = played!.energy
        return result
      },
      database,
      openTeamId,
      kqmTab,
      main: 'HuTao',
      pool: members.slice(1),
      locked: members.slice(1),
      standard,
      rollKey: 'custom:28',
      library: libraryOf(entry(members, library)),
      ...testNames(),
    })
    const id = await saveBestTeam(database, rows[0]!, {
      ...opts,
      kqm: kqmTab,
    })
    return database.teams.get(id)!.teamOpt!
  }

  it('are its own on the KQM tab, not those set by hand for the open team', async () => {
    built(database, 'Bennett')
    const { kqm: plain } = await saved(four, text)
    setByHand()
    const { kqm } = await saved(four, text)
    expect(kqm!.attacks).toEqual(plain!.attacks)
    expect(kqm!.rotationTime).toBe(plain!.rotationTime)
    const { members = {} } = kqm!.energyCalculator ?? {}
    expect(members.Zhongli).toBeUndefined()
    expect(members.Yelan?.edited ?? []).not.toContain('burstEvery')
    // (and the search played it so, with the fight's own settings)
    for (const run of runs) {
      expect(run.members.Yelan!.edited ?? []).not.toContain('burstEvery')
      expect(run.clearTime).toBe(60)
    }
  })

  it('are the open tab’s for the open team’s own written rotation', async () => {
    setByHand()
    const { kqm } = await saved(MEMBERS, TEXT)
    expect(runs[0]!.members.Yelan!.burstEvery).toBe(3)
    expect(kqm!.energyCalculator!.members.Yelan).toMatchObject({
      burstEvery: 3,
      edited: ['burstEvery'],
    })
  })

  it.each([
    false,
    true,
  ])('are worked out for the KQM tab where the open one has manual Energy Recharge: every Burst, as played (from KQM: %s)', async (kqmTab) => {
    database.teams.setRotationField(openTeamId, 'Text', TEXT)
    setByHand(kqmTab, 'manual')
    const teamOpt = await saved(MEMBERS, TEXT, kqmTab)
    // (one left from before it was set to manual counts for nothing)
    expect(runs[0]!.members.Yelan!.burstEvery).toBe(1)
    expect(teamOpt.energySource).toBe('manual')
    const { energySource, energyCalculator } = teamOpt.kqm!
    expect(energySource).toBe('calculator')
    expect(kqmBurstEvery(teamOpt.kqm)).toBeUndefined()
    for (const k of MEMBERS)
      expect(energyCalculator!.members[k]).toMatchObject({
        burstEvery: 1,
        // (kept when its page works the rotation out)
        edited: expect.arrayContaining(['burstEvery']),
      })
  })

  it.each([
    false,
    true,
  ])('keep the open tab’s fight on both tabs (from KQM: %s)', async (kqmTab) => {
    built(database, 'Bennett')
    setByHand(kqmTab)
    const { energyCalculator, kqm } = await saved(four, text, kqmTab)
    expect(runs[0]!.clearTime).toBe(60)
    for (const calculator of [energyCalculator, kqm!.energyCalculator]) {
      expect(calculator!.clearTime).toBe(60)
      expect(calculator!.members.Yelan!.edited ?? []).not.toContain(
        'burstEvery'
      )
    }
  })
})

describe('a row with a Traveler not owned, another being built', () => {
  const teams: CharacterKey[][] = [
    ['HuTao', 'Yelan', 'Xingqiu', 'TravelerAnemo'],
    ['HuTao', 'Yelan', 'Zhongli', 'TravelerAnemo'],
  ]
  it('is saved after another with it, and again once its team is deleted', async () => {
    built(database, 'TravelerGeo')
    const { rows } = await findBestTeams({
      run: async (a: RunArgs) => resultOf(a, 50000),
      database,
      openTeamId,
      kqmTab: true,
      main: 'HuTao',
      pool: ['Yelan', 'Xingqiu', 'Zhongli', 'TravelerAnemo'],
      locked: ['TravelerAnemo'],
      standard,
      rollKey: 'custom:28',
      library: libraryOf(
        ...teams.map((t) =>
          entry(
            t,
            `TravelerAnemo E Q -> ${t[2]} E Q N1 -> Yelan E Q N2 -> HuTao E 8[N2 CA J] -> TravelerAnemo`
          )
        )
      ),
      ...testNames(),
    })
    const [one, two] = teams.map(
      (t) =>
        rows.find((r) => [...r.members].sort().join() === [...t].sort().join())!
    )
    expect(one!.sources.TravelerAnemo!.kind).toBe('tc')
    const id = await saveBestTeam(database, one!, opts)
    const { lockedWeapons: locks, constellations: cons } =
      database.teams.get(id)!.teamOpt!.kqm!
    const first = { lockedWeapons: locks, constellations: cons }
    await saveBestTeam(database, two!, opts)
    database.teams.remove(id)
    const again = await saveBestTeam(database, one!, opts)
    const { buildTcId } = database.teams
      .get(again)!
      .loadoutData.find(
        (d) => database.teamChars.get(d!.teamCharId)!.key === 'TravelerAnemo'
      )!
    expect(database.buildTcs.get(buildTcId)!.characterKey).toBe('TravelerAnemo')
    // (with the settings of the first save: KQM's weapons, its constellation)
    const { lockedWeapons, constellations } =
      database.teams.get(again)!.teamOpt!.kqm!
    expect(lockedWeapons?.TravelerAnemo).toBeUndefined()
    expect({ lockedWeapons, constellations }).toEqual(first)
  })
})

describe('a row that cannot be saved', () => {
  it.each([
    [
      'weapon',
      () =>
        database.weapons.new({
          key: 'DragonsBane',
          level: 90,
          ascension: 6,
          refinement: 5,
          location: 'HuTao',
          lock: false,
        }),
    ],
    [
      'artifact',
      () => {
        const id = database.chars.get('HuTao')!.equippedArtifacts.flower
        const { id: _, ...flower } = database.arts.get(id)!
        database.arts.new(flower)
      },
    ],
  ])('is refused when a member wears another %s', async (_, change) => {
    const row = await searched()
    change()
    await leavesNothing(row)
    await expect(
      saveBestTeam(database, row, { ...opts, openTeamId })
    ).rejects.toBeInstanceOf(DataChanged)
  })
  it('leaves nothing behind when its rotation does not play', async () => {
    const row = await searched()
    await leavesNothing({ ...row, rotation: { ...row.rotation, text: '???' } })
  })
  it('is refused when a real build is no longer there', async () => {
    const row = await searched()
    database.arts.remove(
      Object.values(database.chars.get('Yelan')!.equippedArtifacts)[0]!
    )
    await leavesNothing(row)
  })
})
