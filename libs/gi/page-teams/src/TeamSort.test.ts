import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { sortTeamIds } from './TeamSort'

const members: CharacterKey[] = ['Mitya', 'Anastasya']

function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of [...members, 'Danica'] as const)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
  const add = (name: string, keys = members, attacks = 1) =>
    database.teams.new({
      name,
      teamOpt: {
        ...initTeamOpt(),
        attacks: {
          [members[0]]: Array.from({ length: attacks }, () => ({
            path: ['skill', 'dmg'],
            hits: 1,
            hitMode: 'avgHit',
          })),
        },
      },
      loadoutData: keys.map((k) => ({
        teamCharId: database.teamChars.new(k),
      })) as LoadoutDatum[],
    })
  const run = (
    teamId: string,
    total: number,
    rotationTime: number | undefined = 20,
    keys = members
  ) =>
    database.teamOptResults.setRun(teamId, {
      savedAt: 1,
      seconds: 1,
      teamOpt: { ...initTeamOpt(), rotationTime },
      result: {
        builds: Object.fromEntries(keys.map((k) => [k, {}])),
        weapons: {},
        after: { total },
      },
    } as never)
  const names = (
    sortType: 'name' | 'lastEdit' | 'teamOptDps' | 'currentDps' | 'kqmDps',
    asc = false
  ) =>
    sortTeamIds(database, database.teams.keys, sortType, asc).map(
      (id) => database.teams.get(id)!.name
    )
  return { database, add, run, names }
}

describe('Teams page: sort by Team optimize’s last result', () => {
  it('puts the highest DPS first, and the lowest first when ascending', () => {
    const { add, run, names } = setup()
    run(add('low'), 2_000_000)
    run(add('high'), 6_000_000)
    run(add('mid'), 4_000_000)
    expect(names('teamOptDps')).toEqual(['high', 'mid', 'low'])
    expect(names('teamOptDps', true)).toEqual(['low', 'mid', 'high'])
  })

  it('compares DPS, not the rotation’s total damage', () => {
    const { add, run, names } = setup()
    run(add('long'), 6_000_000, 30)
    run(add('short'), 5_000_000, 20)
    expect(names('teamOptDps')).toEqual(['short', 'long'])
  })

  it('keeps teams that show no DPS last both ways, by name', () => {
    const { add, run, names } = setup()
    add('b never run')
    run(add('d damage only'), 9_000_000, 0)
    run(add('c other members'), 9_000_000, 20, ['Mitya', 'Danica'])
    run(add('low'), 2_000_000)
    add('a empty', [])
    run(add('high'), 6_000_000)
    const rest = ['a empty', 'b never run', 'c other members', 'd damage only']
    expect(names('teamOptDps')).toEqual(['high', 'low', ...rest])
    expect(names('teamOptDps', true)).toEqual(['low', 'high', ...rest])
  })

  it('orders equal DPS by name both ways', () => {
    const { add, run, names } = setup()
    run(add('b'), 4_000_000)
    run(add('a'), 2_000_000, 10)
    expect(names('teamOptDps')).toEqual(['a', 'b'])
    expect(names('teamOptDps', true)).toEqual(['a', 'b'])
  })

  it('follows a new result, and a result that is gone', () => {
    const { database, add, run, names } = setup()
    const one = add('one')
    run(one, 2_000_000)
    run(add('two'), 4_000_000)
    expect(names('teamOptDps')).toEqual(['two', 'one'])
    run(one, 6_000_000)
    expect(names('teamOptDps')).toEqual(['one', 'two'])
    database.teamOptResults.setRun(one, undefined)
    expect(names('teamOptDps', true)).toEqual(['two', 'one'])
  })

  it('sorts by the current builds’ DPS on its own, teams without one last', () => {
    const { database, add, run, names } = setup()
    const current = (id: string, total: number, keys = members, time = 20) =>
      database.teamOptResults.setCurrent(id, {
        total,
        rotationTime: time,
        members: keys,
      })
    const low = add('low')
    const high = add('high')
    current(low, 2_000_000)
    current(high, 3_000_000)
    current(add('short'), 2_500_000, members, 10)
    current(add('other members'), 9_000_000, ['Mitya', 'Danica'])
    run(add('only a result'), 9_000_000)
    run(low, 9_000_000)
    // (its rotation is gone since)
    current(add('no rotation', members, 0), 9_000_000)
    const rest = ['no rotation', 'only a result', 'other members']
    expect(names('currentDps')).toEqual(['short', 'high', 'low', ...rest])
    expect(names('currentDps', true)).toEqual(['low', 'high', 'short', ...rest])
    expect(names('teamOptDps').slice(0, 2)).toEqual(['low', 'only a result'])
  })

  it('sorts by the last KQM run’s DPS on its own, teams without one last', () => {
    const { database, add, run, names } = setup()
    const kqm = (id: string, total: number, keys = members, time?: number) =>
      database.teamKqmResults.setSummary(id, {
        savedAt: 1,
        total,
        rotationTime: time,
        members: keys,
        memberTotals: {},
        gear: {},
        settings: '',
        rotation: '',
      })
    const low = add('low')
    kqm(low, 2_000_000, members, 20)
    kqm(add('high'), 3_000_000, members, 20)
    kqm(add('short'), 2_500_000, members, 10)
    kqm(add('other members'), 9_000_000, ['Mitya', 'Danica'], 20)
    kqm(add('damage only'), 9_000_000)
    run(add('only a result'), 9_000_000)
    run(low, 9_000_000)
    const rest = ['damage only', 'only a result', 'other members']
    expect(names('kqmDps')).toEqual(['short', 'high', 'low', ...rest])
    expect(names('kqmDps', true)).toEqual(['low', 'high', 'short', ...rest])
  })

  it('leaves the given list as it was', () => {
    const { database, add, run } = setup()
    add('none')
    run(add('some'), 2_000_000)
    const ids = [...database.teams.keys]
    sortTeamIds(database, ids, 'teamOptDps', false)
    expect(ids).toEqual(database.teams.keys)
  })

  it('sorts by name and by last edit as before', () => {
    const { database, add, names } = setup()
    const b = add('b')
    const a = add('a')
    database.teams.set(b, { lastEdit: 2 })
    database.teams.set(a, { lastEdit: 1 })
    expect(names('name')).toEqual(['a', 'b'])
    expect(names('name', true)).toEqual(['b', 'a'])
    expect(names('lastEdit')).toEqual(['b', 'a'])
    expect(names('lastEdit', true)).toEqual(['a', 'b'])
  })

  it('is remembered, and an unknown order falls back to the name', () => {
    const { database } = setup()
    database.displayTeam.set({ sortType: 'teamOptDps' })
    expect(database.displayTeam.get().sortType).toBe('teamOptDps')
    database.displayTeam.set({ sortType: 'gone' as never })
    expect(database.displayTeam.get().sortType).toBe('name')
  })
})
