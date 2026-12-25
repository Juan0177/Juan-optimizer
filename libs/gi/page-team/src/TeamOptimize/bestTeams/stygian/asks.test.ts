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
  unowned: false,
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
    const found = asks(undefined, mains, [])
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
    const found = asks(trio, ['HuTao', 'Chasca', 'Yelan', 'Wanderer'], [])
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

  it('for a boss only some teams can beat, apart from the same ask for another', () => {
    const trio = bestTrio([huTao([100, undefined, undefined])])!
    const bosses = (isPicky?: (boss: number) => boolean) =>
      asks(trio, ['Chasca'], [], isPicky).flatMap((a) =>
        a.main === 'Chasca' && a.without.length === 4 ? [a.boss] : []
      )
    expect(bosses()).toHaveLength(1)
    expect(bosses((boss) => boss === 2).sort()).toEqual([1, 2])
  })

  it('then the longest over the limit, then the longest; its own main first', () => {
    const trio = bestTrio([
      huTao([110, 500, 500]),
      ayaka([500, 300, 500]),
      raiden([500, 500, 130]),
    ])!
    const found = asks(
      trio,
      ['Chasca', 'HuTao', 'KamisatoAyaka', 'RaidenShogun'],
      []
    )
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
    const found = asks(trio, ['TravelerAnemo', 'HuTao'], [])
    expect(found.map((a) => [a.boss, a.main])).toEqual([
      // (for boss 2 they would be the same asks)
      [1, 'HuTao'],
      // (to free the Traveler)
      [0, 'RaidenShogun'],
      [0, 'TravelerAnemo'],
      [0, 'HuTao'],
    ])
  })

  const raidenXiangling = (time: number) =>
    team(
      ['RaidenShogun', 'Xiangling', 'Bennett', 'Xingqiu'],
      [time, undefined, undefined]
    )
  const neuvillette = (time: number) =>
    team(
      ['Neuvillette', 'Furina', 'KaedeharaKazuha', 'Zhongli'],
      [undefined, time, undefined]
    )
  const four: CharacterKey[] = [
    'RaidenShogun',
    'Xiangling',
    'Neuvillette',
    'Furina',
  ]

  it('a boss without a team and no free main: the mains the others hold as supports are freed', () => {
    const [a, b] = [raidenXiangling(100), neuvillette(90)]
    const found = asks(bestTrio([a, b]), four, [a, b])
    expect(found.slice(0, 2)).toEqual([
      {
        boss: 0,
        main: 'RaidenShogun',
        without: ['Xiangling', ...b.characters].sort(),
      },
      {
        boss: 1,
        main: 'Neuvillette',
        without: ['Furina', ...a.characters].sort(),
      },
    ])
  })

  it('after the free mains, and for a boss over the limit too, not for one within it', () => {
    const [a, b] = [raidenXiangling(100), neuvillette(90)]
    const third = (time: number) =>
      team(['HuTao', 'Yelan', 'Shenhe', 'Venti'], [undefined, undefined, time])
    const asked = (time: number) =>
      asks(bestTrio([a, b, third(time)]), [...four, 'HuTao', 'Chasca'], [])
    expect(asked(130).slice(0, 5)).toMatchObject([
      { boss: 2, main: 'HuTao' },
      { boss: 2, main: 'Chasca' },
      { boss: 0, main: 'RaidenShogun' },
      { boss: 1, main: 'Neuvillette' },
      // (the next boss’s own)
      { boss: 0, main: 'RaidenShogun' },
    ])
    // (to free Xiangling: without Xiangling and the third team’s, not those of the team to replace)
    expect(asked(130)[2]!.without).toEqual(
      ['Xiangling', ...b.characters].sort()
    )
    // (all beaten: only each boss’s free mains)
    expect(asked(110).map((ask) => [ask.boss, ask.main])).toEqual([
      [2, 'HuTao'],
      [2, 'Chasca'],
      // (a support of a boss's own team is free for that boss)
      [0, 'RaidenShogun'],
      [0, 'Xiangling'],
      [0, 'Chasca'],
      [1, 'Neuvillette'],
      [1, 'Furina'],
      [1, 'Chasca'],
    ])
  })

  it('never asks twice for one main without the same characters', () => {
    // (both elements are the Traveler the third team holds)
    const mains: CharacterKey[] = ['TravelerGeo', 'TravelerAnemo', 'HuTao']
    const trios = [
      bestTrio([raiden([130, undefined, undefined])]),
      bestTrio([raidenXiangling(130), neuvillette(140)]),
      bestTrio([huTao([130, 130, 130]), raiden([130, 130, 130])]),
    ]
    const teams = [
      team(['RaidenShogun', 'Yelan', 'Jean', 'Sucrose'], [150, 150, 150]),
    ]
    for (const trio of trios) {
      const keys = asks(trio, [...mains, ...four], teams).map((ask) =>
        [ask.main, ...ask.without].join()
      )
      expect(new Set(keys).size).toBe(keys.length)
    }
    const freed = asks(trios[0], mains, []).filter(
      (ask) => ask.main === 'RaidenShogun'
    )
    expect(freed).toEqual([
      { boss: 0, main: 'RaidenShogun', without: ['Traveler'] },
    ])
  })

  const freed = (support: CharacterKey, time: number | undefined) =>
    team(['RaidenShogun', support, 'Bennett', 'Sucrose'], [time, 1, undefined])

  it('once a team that frees a main is known, first that main’s own team for the boss in need', () => {
    const a = raidenXiangling(100)
    const b = { ...neuvillette(90), gear: ['artifact_1'] }
    const freeing = {
      boss: 0,
      main: 'RaidenShogun',
      without: ['Xiangling', ...b.characters].sort(),
    }
    const useless = [
      a,
      b,
      // of no known time there
      freed('Jean', undefined),
      freed('Jean', Number.NaN),
      // with someone or something of the third team
      freed('Furina', 99),
      { ...freed('Amber', 99), gear: ['artifact_1'] },
      // still with Xiangling
      freed('Xiangling', 99),
      // of another main
      team(['Bennett', 'RaidenShogun', 'Jean', 'Sucrose'], [99, 1, 1]),
    ]
    expect(asks(bestTrio([a, b]), four, useless)[0]).toEqual(freeing)
    const [slow, fast] = [freed('Yelan', 150), freed('Fischl', 140)]
    const found = asks(bestTrio([a, b]), four, [...useless, slow, fast])
    expect(found.slice(0, 3)).toEqual([
      {
        boss: 2,
        main: 'Xiangling',
        without: [...fast.characters, ...b.characters].sort(),
      },
      freeing,
      {
        boss: 1,
        main: 'Neuvillette',
        without: ['Furina', ...a.characters].sort(),
      },
    ])
  })

  it('so too when there is no third team', () => {
    const a = raidenXiangling(100)
    const fast = freed('Fischl', 140)
    expect(asks(bestTrio([a]), ['Xiangling'], [a, fast]).slice(0, 2)).toEqual([
      { boss: 1, main: 'Xiangling', without: [...fast.characters].sort() },
      { boss: 0, main: 'RaidenShogun', without: ['Xiangling'] },
    ])
  })

  it('of two as fast, the first by id, whatever their order', () => {
    const a = raidenXiangling(100)
    const [first, last] = [freed('Fischl', 140), freed('Yelan', 140)]
    expect(first.id < last.id).toBe(true)
    for (const teams of [
      [a, first, last],
      [last, first, a],
    ])
      expect(asks(bestTrio([a]), ['Xiangling'], teams)[0]!.without).toEqual(
        [...first.characters].sort()
      )
  })

  it('asked and answered in turns, a boss without a team gets one, though each team freed is slower', () => {
    const start = [
      team(['RaidenShogun', 'Xiangling', 'Bennett', 'Xingqiu'], [80, 200, 200]),
      team(
        ['Neuvillette', 'Furina', 'KaedeharaKazuha', 'Zhongli'],
        [200, 80, 200]
      ),
    ]
    const world = [
      ...start,
      // (the best first, as the candidates come)
      team(['Xiangling', 'Bennett', 'Xingqiu', 'Sucrose'], [90, 90, 90]),
      team(['RaidenShogun', 'Yelan', 'Bennett', 'Xingqiu'], [100, 220, 220]),
      team(['Neuvillette', 'Fischl', 'Zhongli', 'Jean'], [220, 100, 220]),
      team(['Xiangling', 'Chevreuse', 'Sucrose', 'Rosaria'], [118, 118, 118]),
    ]
    const tried = [...start]
    expect(bestTrio(tried)).toMatchObject({ covered: 2 })
    let made = 0
    while (bestTrio(tried)!.covered < 3) {
      const next = asks(bestTrio(tried), four, tried)
        .map(({ main, without }) =>
          world.find(
            (t) =>
              t.main === main &&
              !tried.includes(t) &&
              !t.characters.some((c) => without.includes(c))
          )
        )
        .find(Boolean)
      if (!next) break
      tried.push(next)
      made++
    }
    expect(bestTrio(tried)).toMatchObject({ covered: 3, beaten: 3 })
    expect(bestTrio(tried)!.teams.map((t) => t?.main)).toEqual([
      'RaidenShogun',
      'Neuvillette',
      'Xiangling',
    ])
    expect(made).toBeLessThanOrEqual(3)
  })
})
