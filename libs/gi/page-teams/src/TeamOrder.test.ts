import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { groupTeams, moveTeam, onFielder, savedTeamOrder } from './TeamOrder'
import { sortTeamIds } from './TeamSort'

function setup() {
  const storage = new SandboxStorage({})
  const database = new ArtCharDatabase(1, storage)
  const add = (
    name: string,
    keys: CharacterKey[] = ['Mitya', 'Anastasya'],
    fieldTime?: Partial<Record<CharacterKey, number>>,
    rotation?: string,
    edited?: CharacterKey
  ) => {
    for (const key of keys)
      if (!database.chars.get(key))
        database.chars.set(key, {
          key,
          level: 90,
          ascension: 6,
          talent: { auto: 9, skill: 9, burst: 9 },
          constellation: 0,
        })
    const id = database.teams.new({
      name,
      loadoutData: keys.map((k) => ({
        teamCharId: database.teamChars.new(k),
      })) as LoadoutDatum[],
    })
    if (fieldTime)
      database.teams.set(id, (team) => {
        team.teamOpt = {
          ...initTeamOpt(),
          ...(rotation && {
            energyRotation: `${rotation}|["",{"edits":{}},{}]`,
          }),
          energyCalculator: {
            rotationTime: 20,
            clearTime: 90,
            enemyParticles: 0,
            rng: 'safe',
            electroInterval: 5,
            members: Object.fromEntries(
              Object.entries(fieldTime).map(([k, v]) => [
                k,
                {
                  fieldTime: v,
                  burstEvery: 1,
                  skillMode: 0,
                  skillUses: 1,
                  secondaryMode: 0,
                  secondaryUses: 0,
                  funnelShare: 0,
                  favoniusProcs: 0,
                  flatEnergy: 0,
                  ...(k === edited && { edited: ['fieldTime'] }),
                },
              ])
            ),
          },
        } as never
      })
    return id
  }
  const nameOf = (id: string) => database.teams.get(id)!.name
  const custom = (ascending = false) =>
    sortTeamIds(database, database.teams.keys, 'custom', ascending).map(nameOf)
  return { storage, database, add, custom, nameOf }
}

describe('moveTeam', () => {
  const order = ['a', 'b', 'c', 'd', 'e']
  it('takes the place of the team it is dropped on, down and up', () => {
    expect(moveTeam(order, order, 'a', 'c').join('')).toBe('bcade')
    expect(moveTeam(order, order, 'd', 'b').join('')).toBe('adbce')
    expect(moveTeam(order, order, 'a', 'e').join('')).toBe('bcdea')
    expect(moveTeam(order, order, 'e', 'a').join('')).toBe('eabcd')
  })
  it('changes nothing for itself or a team that is not there', () => {
    expect(moveTeam(order, order, 'b', 'b')).toEqual(order)
    expect(moveTeam(order, order, 'b', 'x')).toEqual(order)
    expect(moveTeam(order, order, 'x', 'b')).toEqual(order)
  })
  it('keeps the teams that are not listed where they are', () => {
    expect(moveTeam(order, ['a', 'c', 'e'], 'e', 'a').join('')).toBe('ebadc')
    expect(moveTeam(order, ['a', 'c', 'e'], 'a', 'c').join('')).toBe('cbade')
  })
  it('leaves the given order as it was', () => {
    moveTeam(order, order, 'a', 'e')
    expect(order.join('')).toBe('abcde')
  })
})

describe('Teams page: the player’s own order', () => {
  it('is the saved one whichever way the list goes', () => {
    const { database, add, custom } = setup()
    const [a, b, c] = ['a', 'b', 'c'].map((n) => add(n))
    database.displayTeam.set({ teamOrder: [c, a, b] })
    expect(custom()).toEqual(['c', 'a', 'b'])
    expect(custom(true)).toEqual(['c', 'a', 'b'])
  })

  it('puts teams made since at the end, as they were added, and skips deleted ones', () => {
    const { database, add, custom } = setup()
    const [a, b] = ['a', 'b'].map((n) => add(n))
    database.displayTeam.set({ teamOrder: [b, a] })
    add('z new')
    add('c newer')
    expect(custom()).toEqual(['b', 'a', 'z new', 'c newer'])
    database.teams.remove(b)
    expect(custom()).toEqual(['a', 'z new', 'c newer'])
    expect(savedTeamOrder(database)).not.toContain(b)
  })

  it('is kept with the database, and in an export', () => {
    const { storage, database, add } = setup()
    const [a, b] = ['a', 'b'].map((n) => add(n))
    database.displayTeam.set({ sortType: 'custom', teamOrder: [b, a] })
    const again = new ArtCharDatabase(1, storage)
    expect(again.displayTeam.get().teamOrder).toEqual([b, a])
    const other = new ArtCharDatabase(2, new SandboxStorage({}))
    other.importGOOD(
      JSON.parse(JSON.stringify(database.exportGOOD())) as never,
      false,
      false
    )
    expect(savedTeamOrder(other)).toEqual([b, a])
  })

  it('reads a broken or older save', () => {
    const { database, add } = setup()
    const a = add('a')
    const read = (teamOrder: unknown) => {
      database.displayTeam.set({ teamOrder } as never)
      return database.displayTeam.get().teamOrder
    }
    expect(read([a, 3, null, a, 'gone'])).toEqual([a, 'gone'])
    expect(read('nope')).toEqual([])
    expect(read(undefined)).toEqual([])
    const { listView, groupByOnField } = database.displayTeam.get()
    expect([listView, groupByOnField]).toEqual([false, false])
  })
})

describe('Teams page: groups by on-field DPS', () => {
  it('takes the member longest on the field, else the first one', () => {
    const { database, add } = setup()
    const keys: CharacterKey[] = ['Anastasya', 'Mitya', 'Danica']
    const of = (id: string) => onFielder(database, id)
    expect(of(add('t', keys, { Anastasya: 10, Mitya: 70, Danica: 20 }))).toBe(
      'Mitya'
    )
    expect(of(add('no rotation', keys))).toBe('Anastasya')
    expect(of(add('even', keys, { Mitya: 50, Anastasya: 50 }))).toBe(
      'Anastasya'
    )
    expect(of(add('left since', keys, { Odette: 90, Danica: 10 }))).toBe(
      'Danica'
    )
    expect(of(add('empty', []))).toBeUndefined()
    expect(of('gone')).toBeUndefined()
  })

  describe('a support who waits for a cooldown on the field', () => {
    const keys: CharacterKey[] = ['HuTao', 'Xingqiu', 'Zhongli', 'Albedo']
    // (the second Skill waits for the first one's cooldown)
    const waiting =
      'Xingqiu E Q E -> Zhongli hE -> Albedo E -> Hu Tao E 6[N2 C]'
    const times = { HuTao: 36, Xingqiu: 54, Zhongli: 7, Albedo: 3 }

    it('is not the on-field DPS', () => {
      const { database, add } = setup()
      expect(onFielder(database, add('t', keys, times, waiting))).toBe('HuTao')
    })

    it('is, once the player gave them that field time', () => {
      const { database, add } = setup()
      const id = add('t', keys, times, waiting, 'Xingqiu')
      expect(onFielder(database, id)).toBe('Xingqiu')
    })

    it('is read by the names the player sees', () => {
      const { database, add } = setup()
      const text = waiting.replace('Hu Tao', '胡桃').replace('Xingqiu', '行秋')
      const id = add('t', keys, times, text)
      const names: Partial<Record<CharacterKey, string>> = {
        HuTao: '胡桃',
        Xingqiu: '行秋',
      }
      expect(onFielder(database, id, (k) => names[k] ?? k)).toBe('HuTao')
    })

    it('keeps the saved times for a rotation that can’t be read', () => {
      const { database, add } = setup()
      const id = add('t', keys, times, `${waiting} -> Nobody E`)
      expect(onFielder(database, id)).toBe('Xingqiu')
    })

    it('leaves who is on the field for few but long actions', () => {
      const { database, add } = setup()
      const team: CharacterKey[] = ['Mualani', 'Mona', 'Sucrose', 'Zhongli']
      const id = add(
        't',
        team,
        { Mualani: 60, Mona: 25, Sucrose: 7, Zhongli: 8 },
        'Mona E Q N4 N4 N4 -> Sucrose E -> Zhongli hE -> Mualani E W1.5 N1 W1.5 N1 W1.5 N1'
      )
      expect(onFielder(database, id)).toBe('Mualani')
    })
  })

  it('keeps a team in its group when its members move, but one without attacks', () => {
    const { database, add } = setup()
    const attack = { path: ['normal', '0'], hits: 1, hitMode: 'avgHit' }
    const byHand = add('by hand', ['Anastasya', 'Mitya'])
    database.teams.set(byHand, (team) => {
      team.teamOpt = {
        ...initTeamOpt(),
        attacks: { Mitya: [attack] },
      } as never
    })
    expect(database.teams.get(byHand)!.teamOpt!.attacks.Mitya).toHaveLength(1)
    const bare = add('bare', ['Anastasya', 'Mitya'])
    for (const id of [byHand, bare])
      database.teams.moveMembers(id, [1, 0, 2, 3])
    expect(onFielder(database, byHand)).toBe('Anastasya')
    expect(onFielder(database, bare)).toBe('Mitya')
  })

  it('keeps the list’s order inside groups and between them, teams without members last', () => {
    const { database, add, nameOf } = setup()
    const ids = [
      add('empty', []),
      add('m1', ['Mitya', 'Danica']),
      add('a1', ['Anastasya', 'Mitya']),
      add('m2', ['Mitya', 'Anastasya']),
    ]
    const groups = groupTeams(database, ids)
    expect(groups.map((g) => g.key)).toEqual(['Mitya', 'Anastasya', undefined])
    expect(groups.map((g) => g.ids.map(nameOf))).toEqual([
      ['m1', 'm2'],
      ['a1'],
      ['empty'],
    ])
  })

  it('moving a team inside its group never moves the group', () => {
    const { database, add } = setup()
    const m1 = add('m1', ['Mitya'])
    const a1 = add('a1', ['Anastasya'])
    const m2 = add('m2', ['Mitya'])
    const order = moveTeam([m1, a1, m2], [m1, m2], m1, m2)
    expect(order).toEqual([m2, a1, m1])
    expect(groupTeams(database, order).map((g) => g.key)).toEqual([
      'Mitya',
      'Anastasya',
    ])
  })
})
