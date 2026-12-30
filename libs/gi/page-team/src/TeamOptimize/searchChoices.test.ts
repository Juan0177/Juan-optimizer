// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TeamChoices } from './searchChoices'
import {
  chooseForSearches,
  keepAsOwn,
  readChoicesAgain,
  takenOver,
} from './searchChoices'

const KEY = 'teamOpt.searchChoices'
const unset: TeamChoices = {
  mode: 'abyss',
  isFull: true,
  rotations: 0,
  skill: 'pro',
}
const kept = () => JSON.parse(localStorage.getItem(KEY) ?? 'null')

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  readChoicesAgain()
})

describe('what a search takes over from the last one', () => {
  const last = {
    mode: 'stygian',
    isFull: false,
    rotations: 4,
    skill: 'casual',
  } as const

  it('all that was never chosen for its team', () => {
    expect(takenOver({ last, own: {} }, 'a', unset)).toEqual(last)
    expect(takenOver({ last: {}, own: {} }, 'a', unset)).toEqual({})
    // (the usual one is what a team has anyway)
    expect(takenOver({ last: unset, own: {} }, 'a', unset)).toEqual({})
  })

  it('not what its team has of its own', () => {
    const now = { ...unset, rotations: 2, isFull: false }
    expect(takenOver({ last, own: {} }, 'a', now)).toEqual({
      mode: 'stygian',
      skill: 'casual',
    })
    const own = { a: ['mode' as const, 'skill' as const] }
    expect(takenOver({ last, own }, 'a', unset)).toEqual({
      isFull: false,
      rotations: 4,
    })
    expect(takenOver({ last, own }, 'b', unset)).toEqual(last)
    const { mode: _, ...others } = last
    expect(takenOver({ last, own: {} }, 'a', unset, false)).toEqual(others)
  })
})

describe('what is kept on the device', () => {
  it('stays when the page is opened again', () => {
    chooseForSearches({ budget: 900, length: 0 })
    chooseForSearches({ skill: 'casual' })
    keepAsOwn('a', ['mode'])
    keepAsOwn('a', ['skill', 'mode'])
    readChoicesAgain()
    keepAsOwn('b', ['rotations'])
    expect(kept()).toEqual({
      last: { budget: 900, length: 0, skill: 'casual' },
      own: { a: ['mode', 'skill'], b: ['rotations'] },
    })
  })

  it('drops what no setting can be', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        last: { budget: 7, length: 25, rotations: 40, skill: 'x', other: 1 },
        own: { a: 'mode', b: ['mode'] },
      })
    )
    readChoicesAgain()
    keepAsOwn('c', ['skill'])
    expect(kept()).toEqual({
      last: { length: 25 },
      own: { b: ['mode'], c: ['skill'] },
    })
    localStorage.setItem(KEY, '{')
    readChoicesAgain()
    chooseForSearches({ length: 30 })
    expect(kept()).toEqual({ last: { length: 30 }, own: {} })
  })

  it('no more teams than it needs, the latest ones', () => {
    for (let i = 0; i < 510; i++) keepAsOwn(`t${i}`, ['mode'])
    const teams = Object.keys(kept().own)
    expect(teams).toHaveLength(500)
    expect(teams.at(-1)).toBe('t509')
    expect(teams).not.toContain('t0')
  })

  it('a full or blocked storage keeps nothing from working', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    expect(() => chooseForSearches({ length: 20 })).not.toThrow()
  })
})
