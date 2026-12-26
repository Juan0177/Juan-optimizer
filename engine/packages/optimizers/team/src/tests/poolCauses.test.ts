import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { membersLeft, poolWaysOut, withPoolChange } from '../poolCauses'

const at20: TeamOpt = { ...initTeamOpt(), levelLow: 20, levelHigh: 20 }

describe('the smallest change of the inventory settings that lets a run go on', () => {
  const works = (is: (o: TeamOpt) => boolean) => poolWaysOut(at20, is)

  it('each kind on its own, the highest level that does', () => {
    expect(works((o) => o.useOtherChars)).toEqual([{ everyone: true }])
    expect(works((o) => o.levelLow <= 16)).toEqual([{ levelLow: 16 }])
    expect(works((o) => o.levelLow <= 4)).toEqual([{ levelLow: 0 }])
    expect(works((o) => o.useOtherChars || o.levelLow <= 16)).toEqual([
      { everyone: true },
      { levelLow: 16 },
    ])
  })

  it('both where neither does alone, and none where nothing does', () => {
    expect(works((o) => o.useOtherChars && o.levelLow <= 16)).toEqual([
      { everyone: true, levelLow: 16 },
    ])
    expect(works((o) => o.useOtherChars && !o.levelLow)).toEqual([
      { everyone: true, levelLow: 0 },
    ])
    expect(works(() => false)).toEqual([])
  })

  it('never offers what is set already', () => {
    const wide: TeamOpt = { ...at20, useOtherChars: true, levelLow: 0 }
    expect(poolWaysOut(wide, () => true)).toEqual([])
    const excluding: TeamOpt = { ...wide, excludedLocations: ['Amber'] }
    expect(poolWaysOut(excluding, () => true)).toEqual([{ everyone: true }])
  })

  it('a change reaches +20 again, and takes back the characters left out', () => {
    const narrow: TeamOpt = {
      ...at20,
      levelLow: 16,
      levelHigh: 18,
      excludedLocations: ['Amber'],
    }
    expect(
      withPoolChange(narrow, { everyone: true, levelLow: 0 })
    ).toMatchObject({ useOtherChars: true, levelLow: 0, levelHigh: 20 })
    expect(
      withPoolChange(narrow, { everyone: true }).excludedLocations
    ).toBeUndefined()
  })
})

describe('the members left without a piece of their own', () => {
  it('none where each finds one, others moving on to their next', () => {
    expect(membersLeft([['a', 'b'], ['a'], ['b', 'c']])).toEqual([])
    expect(membersLeft([['a', 'b', 'c'], ['a', 'b', 'c'], ['a']])).toEqual([])
  })

  it('one per piece too few, and those with none', () => {
    expect(membersLeft([['a'], ['a'], ['a']])).toHaveLength(2)
    expect(membersLeft([['a', 'b'], ['a', 'b'], ['a', 'b'], []])).toEqual([
      2, 3,
    ])
  })
})
