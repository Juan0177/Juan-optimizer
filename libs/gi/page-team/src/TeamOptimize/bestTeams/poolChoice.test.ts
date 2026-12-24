// juanlab: find the best teams, tests of the characters considered, the locks and the stored choice
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  canLock,
  choosePool,
  poolOf,
  readyTeams,
  toggleConsidered,
  toggleLock,
} from './poolChoice'
import type { BestTeamsPrefs } from './prefs'
import { readPrefs, writePrefs } from './prefs'

const owned: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']
/** Every character there is, new ones included */
const all: CharacterKey[] = [
  ...owned,
  'Furina',
  'Layla',
  'TravelerAnemo',
  'TravelerGeo',
]
const lists = { owned, all }
const none: BestTeamsPrefs = {
  base: 'mine',
  added: [],
  ignored: [],
  locked: [],
}
const on = (prefs: BestTeamsPrefs, main: CharacterKey = 'HuTao') =>
  poolOf(prefs, lists, main).companions

describe('poolOf', () => {
  it('considers the owned characters at first, without the main', () => {
    expect(on(none)).toEqual(['Yelan', 'Xingqiu', 'Zhongli'])
    expect(poolOf(none, lists, 'HuTao').enough).toBe(true)
  })

  it('counts both Travelers as one companion', () => {
    const added: CharacterKey[] = ['Yelan', 'TravelerAnemo', 'TravelerGeo']
    const only: BestTeamsPrefs = { ...none, base: 'none', added }
    expect(poolOf(only, lists, 'HuTao').enough).toBe(false)
    const more: BestTeamsPrefs = { ...only, added: [...added, 'Xingqiu'] }
    expect(poolOf(more, lists, 'HuTao').enough).toBe(true)
  })

  it('leaves out every Traveler when the main is one', () => {
    const added: CharacterKey[] = ['Yelan', 'TravelerAnemo', 'TravelerGeo']
    expect(on({ ...none, base: 'none', added }, 'TravelerGeo')).toEqual([
      'Yelan',
    ])
  })
})

describe('toggles', () => {
  it('ignores one and takes it back, still the owned ones otherwise', () => {
    const off = toggleConsidered(none, lists, 'HuTao', 'Yelan')
    expect(on(off)).toEqual(['Xingqiu', 'Zhongli'])
    expect(on(toggleConsidered(off, lists, 'HuTao', 'Yelan'))).toEqual(on(none))
  })

  it('adds one that is not owned', () => {
    const next = toggleConsidered(none, lists, 'HuTao', 'Furina')
    expect(on(next)).toEqual([...on(none), 'Furina'])
    expect(on(toggleConsidered(next, lists, 'HuTao', 'Furina'))).toEqual(
      on(none)
    )
  })

  it('a character obtained later is on, whatever was turned on or off before', () => {
    let prefs = toggleConsidered(none, lists, 'HuTao', 'Furina')
    prefs = toggleConsidered(prefs, lists, 'HuTao', 'Yelan')
    const later = {
      owned: [...owned, 'Layla', 'Furina'] as CharacterKey[],
      all,
    }
    const now = (p: BestTeamsPrefs) => poolOf(p, later, 'HuTao').companions
    expect(now(prefs)).toEqual(['Xingqiu', 'Zhongli', 'Layla', 'Furina'])
    // (one turned on before it was obtained can still be turned off)
    expect(now(toggleConsidered(prefs, later, 'HuTao', 'Furina'))).toEqual([
      'Xingqiu',
      'Zhongli',
      'Layla',
    ])
  })

  it('locking considers a character; ignoring it unlocks it', () => {
    const locked = toggleLock(none, lists, 'HuTao', 'Furina')
    expect(on(locked)).toContain('Furina')
    expect(poolOf(locked, lists, 'HuTao').locked).toEqual(['Furina'])
    const off = toggleConsidered(locked, lists, 'HuTao', 'Furina')
    expect(poolOf(off, lists, 'HuTao').locked).toEqual([])
  })

  it('locks three at most and one Traveler at most', () => {
    let prefs = toggleLock(none, lists, 'HuTao', 'TravelerAnemo')
    expect(canLock(poolOf(prefs, lists, 'HuTao'), 'TravelerGeo')).toBe(false)
    expect(canLock(poolOf(prefs, lists, 'HuTao'), 'Yelan')).toBe(true)
    prefs = toggleLock(prefs, lists, 'HuTao', 'Yelan')
    prefs = toggleLock(prefs, lists, 'HuTao', 'Zhongli')
    expect(canLock(poolOf(prefs, lists, 'HuTao'), 'Xingqiu')).toBe(false)
    expect(canLock(poolOf(prefs, lists, 'HuTao'), 'Yelan')).toBe(true)
    // (a fourth is not taken even if asked for)
    expect(toggleLock(prefs, lists, 'HuTao', 'Xingqiu')).toBe(prefs)
  })

  it('a locked character that becomes the main is no longer a companion', () => {
    const prefs = toggleLock(none, lists, 'HuTao', 'Yelan')
    expect(poolOf(prefs, lists, 'Yelan').locked).toEqual([])
  })

  it('Mine, All and None start over, keeping only the locks they consider', () => {
    const prefs = toggleLock(none, lists, 'HuTao', 'Furina')
    expect(choosePool(prefs, lists, 'mine').locked).toEqual([])
    expect(choosePool(prefs, lists, 'all').locked).toEqual(['Furina'])
    expect(on(choosePool(prefs, lists, 'none'))).toEqual([])
  })
})

describe('readyTeams', () => {
  const rotations: { members: CharacterKey[] }[] = [
    { members: ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli'] },
    { members: ['Zhongli', 'HuTao', 'Xingqiu', 'Yelan'] },
    { members: ['HuTao', 'Yelan', 'Xingqiu', 'Furina'] },
  ]
  it('counts each possible team once', () => {
    const pool = poolOf(none, lists, 'HuTao')
    expect(readyTeams(rotations, 'HuTao', pool)).toBe(1)
    const every = poolOf(choosePool(none, lists, 'all'), lists, 'HuTao')
    expect(readyTeams(rotations, 'HuTao', every)).toBe(2)
  })
  it('counts only teams with the locked ones', () => {
    const prefs = toggleLock(none, lists, 'HuTao', 'Furina')
    expect(readyTeams(rotations, 'HuTao', poolOf(prefs, lists, 'HuTao'))).toBe(
      1
    )
  })
})

describe('prefs', () => {
  beforeEach(() => localStorage.clear())
  it('reads back what was written', () => {
    const prefs: BestTeamsPrefs = {
      base: 'all',
      added: ['Yelan'],
      ignored: ['Xingqiu'],
      locked: ['Yelan'],
      roll: { kind: 'custom', rolls: 30 },
      constellations: { Xingqiu: 6, Zhongli: 0 },
    }
    writePrefs(prefs)
    expect(readPrefs()).toEqual(prefs)
  })
  it('drops what it does not know', () => {
    localStorage.setItem(
      'juanlabBestTeams',
      JSON.stringify({
        base: 'theirs',
        added: ['Yelan', 'Nobody', 3],
        ignored: 'x',
        locked: ['Yelan', 'Yelan'],
        roll: { kind: 'custom', rolls: 900 },
        constellations: { Yelan: 7, Nobody: 2, Xingqiu: '6' },
      })
    )
    expect(readPrefs()).toEqual({
      base: 'mine',
      added: ['Yelan'],
      ignored: [],
      locked: ['Yelan'],
    })
    localStorage.setItem('juanlabBestTeams', '{')
    expect(readPrefs()).toEqual(none)
  })
  it('keeps no more saved locks than can be made: three, one Traveler', () => {
    const saved = (locked: string[]) => {
      localStorage.setItem('juanlabBestTeams', JSON.stringify({ locked }))
      return readPrefs().locked
    }
    expect(saved(['Yelan', 'Xingqiu', 'Zhongli', 'Furina'])).toHaveLength(3)
    expect(
      saved(['TravelerAnemo', 'TravelerGeo', 'Yelan']).filter((k) =>
        k.startsWith('Traveler')
      )
    ).toHaveLength(1)
  })
})
