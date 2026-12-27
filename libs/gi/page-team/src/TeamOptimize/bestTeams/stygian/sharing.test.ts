// juanlab: three teams for Stygian Onslaught, tests of what two teams cannot share
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { beforeEach, describe, expect, it } from 'vitest'
import type { CandidateTeam } from '../candidateTeam'
import type { MemberSource } from '../memberSource'
import type { BestTeamRow } from '../searchRows'
import type { OwnedWeapon } from './sharing'
import { copiesOf, teamId, timedTeam, unownedOf, wornWeapons } from './sharing'

beforeEach(() => localStorage.clear())

describe('teamId', () => {
  it('is the same in any order, and leaves the members as they were', () => {
    const members: CharacterKey[] = ['Yelan', 'HuTao']
    expect(teamId('HuTao', members)).toBe('HuTao:HuTao|Yelan')
    expect(teamId('HuTao', ['HuTao', 'Yelan'])).toBe('HuTao:HuTao|Yelan')
    // (another main: another play)
    expect(teamId('Yelan', members)).toBe('Yelan:HuTao|Yelan')
    expect(members).toEqual(['Yelan', 'HuTao'])
  })
})

describe('timedTeam', () => {
  const row = (over: Partial<BestTeamRow>) =>
    ({
      members: ['TravelerGeo'],
      gear: {},
      erShort: [],
      ...over,
    }) as BestTeamRow

  it('a Traveler is one character, whatever the element', () => {
    expect(timedTeam(row({}), [], [], false).characters).toEqual(['Traveler'])
  })

  it('is not marked for Bursts that are only late', () => {
    const late = row({ erShort: ['TravelerGeo'], uncharged: [] })
    expect(timedTeam(late, [], [], false).erShort).toBe(false)
  })

  it('has the main, the pieces of the real builds and the times', () => {
    const members: CharacterKey[] = ['Yelan', 'HuTao', 'Xingqiu']
    expect(
      timedTeam(
        row({
          members,
          gear: {
            Yelan: { weaponId: 'w1', artifactIds: ['a1', 'a2'] },
            HuTao: { weaponId: 'w2', artifactIds: ['a3'] },
          },
          erShort: ['HuTao'],
          uncharged: ['HuTao'],
          result: {
            energyRecharge: {
              HuTao: { value: 100, minimum: 200, target: 200 },
            },
          } as unknown as BestTeamRow['result'],
        }),
        [90, undefined, 130],
        [true, false, false],
        true
      )
    ).toEqual({
      id: 'Yelan:HuTao|Xingqiu|Yelan',
      main: 'Yelan',
      characters: members,
      gear: ['w1', 'a1', 'a2', 'w2', 'a3'],
      seconds: [90, undefined, 130],
      full: [true, false, false],
      erShort: true,
      unowned: true,
    })
  })
})

describe('wornWeapons', () => {
  it('leaves out a character with 4 artifacts, and one not owned', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    const built = (key: CharacterKey, weaponKey: WeaponKey, count: number) => {
      database.chars.getWithInitWeapon(key)
      const location = charKeyToLocCharKey(key)
      for (const slotKey of allArtifactSlotKeys.slice(0, count))
        database.arts.new({
          setKey: 'GladiatorsFinale',
          slotKey,
          level: 20,
          rarity: 5,
          mainStatKey:
            slotKey === 'flower' ? 'hp' : slotKey === 'plume' ? 'atk' : 'atk_',
          location,
          lock: false,
          substats: [],
        })
      return database.weapons.new({
        key: weaponKey,
        level: 90,
        ascension: 6,
        refinement: 1,
        location,
        lock: false,
      })
    }
    const homa = built('HuTao', 'StaffOfHoma', 5)
    built('Yelan', 'FavoniusWarbow', 4)
    const sword = built('TravelerGeo', 'FavoniusSword', 5)
    expect(wornWeapons(database, ['HuTao', 'Yelan', 'Zhongli'])).toEqual([homa])
    // (the Travelers wear the same gear)
    database.chars.getWithInitWeapon('TravelerAnemo')
    expect(wornWeapons(database, ['TravelerGeo', 'TravelerAnemo'])).toEqual([
      sword,
    ])
  })
})

describe('copiesOf and unownedOf', () => {
  const tc = (owned = true): MemberSource => ({
    kind: 'tc',
    owned,
    constellation: 0,
  })
  const own = (weaponId: string): MemberSource => ({
    kind: 'own',
    from: 'equipped',
    weaponId,
    artifactIds: [],
  })
  const favonius: OwnedWeapon[] = [
    { id: 'r1', key: 'FavoniusSword', refinement: 1 },
    { id: 'r5', key: 'FavoniusSword', refinement: 5 },
  ]
  type Weapon = { key: WeaponKey; refinement: number }
  const sword = (refinement: number): Weapon => ({
    key: 'FavoniusSword',
    refinement,
  })
  const sacrificial: Weapon = { key: 'SacrificialSword', refinement: 5 }
  /** Each member's source, the weapon its build has and those it is locked to */
  type Members = Partial<
    Record<CharacterKey, [MemberSource, Weapon?, Weapon[]?]>
  >
  const teamOf = (members: Members) => {
    const entries = Object.entries(members) as [
      CharacterKey,
      [MemberSource, Weapon?, Weapon[]?],
    ][]
    const team = {
      tc: entries.flatMap(([k, [s]]) => (s.kind === 'tc' ? [k] : [])),
      sources: Object.fromEntries(entries.map(([k, [s]]) => [k, s])),
      teamOpt: {
        kqm: {
          lockedWeapons: Object.fromEntries(
            entries.flatMap(([k, [, , locks]]) => (locks ? [[k, locks]] : []))
          ),
        },
      },
    } as unknown as CandidateTeam
    const row = {
      result: {
        builds: Object.fromEntries(
          entries.flatMap(([k, [, weapon]]) =>
            weapon ? [[k, { weapon }]] : []
          )
        ),
      },
    } as unknown as BestTeamRow
    return { team, row }
  }
  const dealt = (
    members: Members,
    owned: OwnedWeapon[] = favonius,
    taken: string[] = []
  ) => {
    const { team, row } = teamOf(members)
    return copiesOf(team, row, owned, new Set(taken))
  }
  const copies = (...args: Parameters<typeof dealt>) => dealt(...args).copies
  const unowned = (members: Members) => {
    const { team, row } = teamOf(members)
    return unownedOf(team, row)
  }

  it('the copy of the build’s refinement: R5, and with it taken the R1', () => {
    expect(copies({ Xingqiu: [tc(), sword(5), [sword(5)]] })).toEqual(['r5'])
    // (with the R5 copy taken, the member is dealt the other)
    expect(
      copies({ Xingqiu: [tc(), sword(1), [sword(1)]] }, favonius, ['r5'])
    ).toEqual(['r1'])
  })

  it('none for a member not owned, or a weapon it is not locked to', () => {
    const none = { copies: [], missing: [] }
    expect(dealt({ Xingqiu: [tc(false), sword(5), [sword(5)]] })).toEqual(none)
    expect(dealt({ Xingqiu: [tc(), sword(5)] })).toEqual(none)
    expect(dealt({ Xingqiu: [tc(), sword(5), [sacrificial]] })).toEqual(none)
  })

  it('a member whose weapon has no copy left is missing one', () => {
    const xingqiu: Members = { Xingqiu: [tc(), sword(5), [sword(5)]] }
    expect(dealt(xingqiu)).toEqual({ copies: ['r5'], missing: [] })
    expect(dealt(xingqiu, favonius, ['r1', 'r5'])).toEqual({
      copies: [],
      missing: ['Xingqiu'],
    })
    // (the R1 copy left is not the one it was played with)
    expect(dealt(xingqiu, favonius, ['r5'])).toEqual({
      copies: [],
      missing: ['Xingqiu'],
    })
  })

  it('an owned member on a weapon it was not dealt has one not owned', () => {
    expect(
      unowned({
        Bennett: [own('worn')],
        // (one that is not owned has KQM’s weapons anyway)
        Zhongli: [tc(false), sword(1)],
        Xingqiu: [tc(), sword(5), [sword(5)]],
        KaedeharaKazuha: [tc(), sword(5), [sacrificial]],
        Jean: [tc(), sword(5)],
      })
    ).toEqual(['KaedeharaKazuha', 'Jean'])
  })

  it('two members of the team never have one copy', () => {
    const two = [
      { id: 'first', key: 'FavoniusSword', refinement: 5 },
      { id: 'second', key: 'FavoniusSword', refinement: 5 },
    ] as OwnedWeapon[]
    const members: Members = {
      Xingqiu: [tc(), sword(5), [sword(5)]],
      KaedeharaKazuha: [tc(), sword(5), [sword(5)]],
    }
    expect(copies(members, two)).toEqual(['first', 'second'])
    expect(dealt(members, two, ['first'])).toEqual({
      copies: ['second'],
      missing: ['KaedeharaKazuha'],
    })
  })

  it('nor the copy a real build of the team wears', () => {
    const two = [
      { id: 'worn', key: 'FavoniusSword', refinement: 5 },
      { id: 'free', key: 'FavoniusSword', refinement: 5 },
    ] as OwnedWeapon[]
    expect(
      copies(
        { Bennett: [own('worn')], Xingqiu: [tc(), sword(5), [sword(5)]] },
        two
      )
    ).toEqual(['free'])
  })
})
