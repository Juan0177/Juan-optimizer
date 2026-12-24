// juanlab: three teams for Stygian Onslaught, tests of what to ask next
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { asks } from './asks'
import { bestTrio } from './trio'
import type { TimedTeam } from './types'

const team = (
  members: CharacterKey[],
  seconds: (number | undefined)[]
): TimedTeam => ({
  id: [...members].sort().join('|'),
  main: members[0]!,
  characters: members.map(charKeyToLocCharKey),
  gear: [],
  seconds,
  full: seconds.map(() => false),
  erShort: false,
})

const huTao = (seconds: (number | undefined)[]) =>
  team(['HuTao', 'Yelan', 'Xingqiu', 'Zhongli'], seconds)
const ayaka = (seconds: (number | undefined)[]) =>
  team(['KamisatoAyaka', 'Shenhe', 'SangonomiyaKokomi', 'Venti'], seconds)
const raiden = (seconds: (number | undefined)[]) =>
  team(['RaidenShogun', 'Xiangling', 'Bennett', 'TravelerGeo'], seconds)

describe('asks', () => {
  it('no trio: every main, with everyone', () => {
    const mains: CharacterKey[] = ['HuTao', 'KamisatoAyaka', 'RaidenShogun']
    const found = asks(undefined, mains)
    expect(found.map((a) => a.main)).toEqual(mains)
    expect(found.map((a) => a.without)).toEqual([[], [], []])
  })

  it('a boss without a team first, for the mains the other two leave', () => {
    const trio = bestTrio([
      huTao([200, 200, undefined]),
      ayaka([200, 100, undefined]),
    ])!
    expect(trio.teams.map((t) => t?.main)).toEqual([
      'HuTao',
      'KamisatoAyaka',
      undefined,
    ])
    const found = asks(trio, ['HuTao', 'Chasca', 'Yelan', 'Wanderer'])
    const first = found.filter((a) => a.boss === 2)
    expect(found.slice(0, first.length)).toEqual(first)
    expect(first.map((a) => a.main)).toEqual(['Chasca', 'Wanderer'])
    const without = [
      ...trio.teams[0]!.characters,
      ...trio.teams[1]!.characters,
    ].sort()
    expect(without).toHaveLength(8)
    expect(first[0]!.without).toEqual(without)
  })

  it('then the longest over the limit, then the longest; its own main first', () => {
    const trio = bestTrio([
      huTao([110, 500, 500]),
      ayaka([500, 300, 500]),
      raiden([500, 500, 130]),
    ])!
    const found = asks(trio, [
      'Chasca',
      'HuTao',
      'KamisatoAyaka',
      'RaidenShogun',
    ])
    expect(found.map((a) => [a.boss, a.main])).toEqual([
      [1, 'KamisatoAyaka'],
      [1, 'Chasca'],
      [2, 'RaidenShogun'],
      [2, 'Chasca'],
      [0, 'HuTao'],
      [0, 'Chasca'],
    ])
    expect(found[0]!.without).toEqual(
      [...trio.teams[0]!.characters, ...trio.teams[2]!.characters].sort()
    )
  })

  it('a Traveler in another team leaves out the other elements', () => {
    const trio = bestTrio([raiden([100, undefined, undefined])])!
    const found = asks(trio, ['TravelerAnemo', 'HuTao'])
    expect(found.map((a) => [a.boss, a.main])).toEqual([
      [1, 'HuTao'],
      [2, 'HuTao'],
      [0, 'TravelerAnemo'],
      [0, 'HuTao'],
    ])
  })
})
