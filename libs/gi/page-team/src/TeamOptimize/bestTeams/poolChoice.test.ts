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
const none: BestTeamsPrefs = { ignored: [], locked: [] }
const on = (prefs: BestTeamsPrefs, main: CharacterKey = 'HuTao') =>
  poolOf(prefs, owned, main).companions

describe('poolOf', () => {
  it('considers the owned characters at first, without the main', () => {
    expect(on(none)).toEqual(['Yelan', 'Xingqiu', 'Zhongli'])
    expect(poolOf(none, owned, 'HuTao').enough).toBe(true)
  })

  it('counts both Travelers as one companion', () => {
    const pool: CharacterKey[] = ['Yelan', 'TravelerAnemo', 'TravelerGeo']
    expect(poolOf({ ...none, pool }, owned, 'HuTao').enough).toBe(false)
    const more: CharacterKey[] = [...pool, 'Xingqiu']
    expect(poolOf({ ...none, pool: more }, owned, 'HuTao').enough).toBe(true)
  })

  it('leaves out every Traveler when the main is one', () => {
    const pool: CharacterKey[] = ['Yelan', 'TravelerAnemo', 'TravelerGeo']
    expect(on({ ...none, pool }, 'TravelerGeo')).toEqual(['Yelan'])
  })
})

describe('toggles', () => {
  it('ignores one and takes it back, still the owned ones otherwise', () => {
    const off = toggleConsidered(none, owned, 'HuTao', 'Yelan')
    expect(on(off)).toEqual(['Xingqiu', 'Zhongli'])
    expect(off.pool).toBeUndefined()
    expect(on(toggleConsidered(off, owned, 'HuTao', 'Yelan'))).toEqual(on(none))
  })

  it('adds one that is not owned', () => {
    const next = toggleConsidered(none, owned, 'HuTao', 'Furina')
    expect(on(next)).toEqual([...on(none), 'Furina'])
  })

  it('locking considers a character; ignoring it unlocks it', () => {
    const locked = toggleLock(none, owned, 'HuTao', 'Furina')
    expect(on(locked)).toContain('Furina')
    expect(poolOf(locked, owned, 'HuTao').locked).toEqual(['Furina'])
    const off = toggleConsidered(locked, owned, 'HuTao', 'Furina')
    expect(poolOf(off, owned, 'HuTao').locked).toEqual([])
  })

  it('locks three at most and one Traveler at most', () => {
    let prefs = toggleLock(none, owned, 'HuTao', 'TravelerAnemo')
    expect(canLock(poolOf(prefs, owned, 'HuTao'), 'TravelerGeo')).toBe(false)
    expect(canLock(poolOf(prefs, owned, 'HuTao'), 'Yelan')).toBe(true)
    prefs = toggleLock(prefs, owned, 'HuTao', 'Yelan')
    prefs = toggleLock(prefs, owned, 'HuTao', 'Zhongli')
    expect(canLock(poolOf(prefs, owned, 'HuTao'), 'Xingqiu')).toBe(false)
    expect(canLock(poolOf(prefs, owned, 'HuTao'), 'Yelan')).toBe(true)
    // (a fourth is not taken even if asked for)
    expect(toggleLock(prefs, owned, 'HuTao', 'Xingqiu')).toBe(prefs)
  })

  it('a locked character that becomes the main is no longer a companion', () => {
    const prefs = toggleLock(none, owned, 'HuTao', 'Yelan')
    expect(poolOf(prefs, owned, 'Yelan').locked).toEqual([])
  })

  it('Mine, All and None start over, keeping only the locks they consider', () => {
    const prefs = toggleLock(none, owned, 'HuTao', 'Furina')
    expect(choosePool(prefs, owned, undefined).locked).toEqual([])
    expect(choosePool(prefs, owned, ['Furina', 'Yelan']).locked).toEqual([
      'Furina',
    ])
    expect(on(choosePool(prefs, owned, []))).toEqual([])
  })
})

describe('readyTeams', () => {
  const rotations: { members: CharacterKey[] }[] = [
    { members: ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli'] },
    { members: ['Zhongli', 'HuTao', 'Xingqiu', 'Yelan'] },
    { members: ['HuTao', 'Yelan', 'Xingqiu', 'Furina'] },
  ]
  it('counts each possible team once', () => {
    const pool = poolOf(none, owned, 'HuTao')
    expect(readyTeams(rotations, 'HuTao', pool)).toBe(1)
    const all = poolOf(
      choosePool(none, owned, ['Yelan', 'Xingqiu', 'Zhongli', 'Furina']),
      owned,
      'HuTao'
    )
    expect(readyTeams(rotations, 'HuTao', all)).toBe(2)
  })
  it('counts only teams with the locked ones', () => {
    const prefs = toggleLock(none, owned, 'HuTao', 'Furina')
    expect(readyTeams(rotations, 'HuTao', poolOf(prefs, owned, 'HuTao'))).toBe(
      1
    )
  })
})

describe('prefs', () => {
  beforeEach(() => localStorage.clear())
  it('reads back what was written', () => {
    const prefs: BestTeamsPrefs = {
      pool: ['Yelan'],
      ignored: ['Xingqiu'],
      locked: ['Yelan'],
      roll: { kind: 'custom', rolls: 30 },
    }
    writePrefs(prefs)
    expect(readPrefs()).toEqual(prefs)
  })
  it('drops what it does not know', () => {
    localStorage.setItem(
      'juanlabBestTeams',
      JSON.stringify({
        pool: ['Yelan', 'Nobody', 3],
        ignored: 'x',
        locked: ['Yelan', 'Yelan'],
        roll: { kind: 'custom', rolls: 900 },
      })
    )
    expect(readPrefs()).toEqual({
      pool: ['Yelan'],
      ignored: [],
      locked: ['Yelan'],
    })
    localStorage.setItem('juanlabBestTeams', '{')
    expect(readPrefs()).toEqual({ ignored: [], locked: [] })
  })
})
