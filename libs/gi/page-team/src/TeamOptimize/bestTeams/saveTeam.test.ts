// juanlab: find the best teams, a row saved as a new team
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { kqmStandardOf } from '@genshin-optimizer/gi/solver'
import { beforeEach, describe, expect, it } from 'vitest'
import { versionRoot } from '../kqmVersions'
import { kqmRotationId, writtenRotationOf } from '../rotationStore'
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

describe('a row that cannot be saved', () => {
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
