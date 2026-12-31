import type { BurstPlan } from '@genshin-optimizer/engine/optimizers/rotation'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { BurstMemory } from '@genshin-optimizer/gi/rotation-search'
import { burstBoards } from '@genshin-optimizer/gi/rotation-search'
import { describe, expect, it } from 'vitest'
import type { BurstTicks } from './burstSelection'
import {
  lastTicked,
  planOfWay,
  plansOfWays,
  tickedWays,
  toggledTick,
  wayOfPlan,
} from './burstSelection'

const team: CharacterKey[] = ['Furina', 'Bennett', 'Navia', 'Xilonen']
const names = team.map((characterKey) => ({ characterKey, name: characterKey }))
const text = 'Furina E Q -> Bennett E Q -> Xilonen E Q -> Navia E Q N3'
const boardWith = (memory: Partial<BurstMemory> = {}, own = text) => {
  const { boardOf, keyOf } = burstBoards({
    text: own,
    names,
    opener: { text: '' },
    edits: {},
    set: {},
  })
  const board = boardOf({
    settings: '',
    built: new Map(),
    instead: {},
    others: [],
    ...memory,
  })
  const ways = (ticks: BurstTicks) =>
    tickedWays(board, ticks, keyOf).map((plan) => plan.key)
  return { board, ways }
}

describe('ticks: the ways to compare', () => {
  it('are taken in and out one by one, the last one last', () => {
    let ticks: BurstTicks = {}
    for (const [k, n] of [
      ['Furina', 2],
      ['Navia', 3],
      ['Furina', 3],
    ] as const)
      ticks = toggledTick(ticks, k, n)
    expect(ticks).toEqual({ Furina: [2, 3], Navia: [3] })
    expect(lastTicked(ticks)).toEqual({ Furina: 3, Navia: 3 })
    ticks = toggledTick(ticks, 'Furina', 3)
    expect(lastTicked(ticks)).toEqual({ Furina: 2, Navia: 3 })
    ticks = toggledTick(toggledTick(ticks, 'Furina', 2), 'Navia', 3)
    expect(ticks).toEqual({})
    expect(lastTicked(ticks)).toBeUndefined()
  })

  it('of several members are used together, of one member each its own way', () => {
    const { ways } = boardWith()
    expect(ways({})).toEqual([])
    expect(ways({ Furina: [2] })).toEqual(['Furina:2'])
    expect(ways({ Furina: [2, 0] })).toEqual(['Furina:2', 'Furina:0'])
    expect(ways({ Navia: [2], Furina: [2] })).toEqual(['Furina:2 Navia:2'])
    expect(ways({ Furina: [2, 3], Navia: [0] })).toEqual([
      'Furina:2 Navia:0',
      'Furina:3 Navia:0',
    ])
  })

  it('may keep a member as it is too: each change alone, then together', () => {
    const { ways } = boardWith()
    expect(ways({ Furina: [1, 2], Navia: [1, 2] })).toEqual([
      '',
      'Navia:2',
      'Furina:2',
      'Furina:2 Navia:2',
    ])
    expect(ways({ Navia: [1] })).toEqual([''])
  })

  it('make none of what can’t be played', () => {
    const { ways } = boardWith({}, 'Furina Q -> Navia Q')
    expect(ways({ Furina: [0], Navia: [0, 2] })).toEqual(['Furina:0 Navia:2'])
  })

  it('make every way of the whole team when all of them are ticked', () => {
    const every = [1, 2, 3, 0]
    const all = Object.fromEntries(team.map((k) => [k, every]))
    const ways = boardWith().ways(all)
    expect(new Set(ways).size).toBe(256)
    expect(ways[0]).toBe('')
    expect(ways[255].split(' ')).toHaveLength(4)
  })

  it('are played with what is in Bursts’ places now, however long ago they were ticked', () => {
    const before = boardWith().board
    const { board } = boardWith({ instead: { Navia: 'N3 CA' } })
    const plan = before.wayOf({ Furina: 2, Navia: 2 }) as BurstPlan
    const way = wayOfPlan(plan)
    expect(planOfWay(before, way)).toEqual(plan)
    expect(planOfWay(board, way)?.key).toBe('Furina:2 Navia:2/N3 CA')
    // (one picked from the list is that very plan)
    expect(planOfWay(board, { choices: plan.choices })?.key).toBe(
      'Furina:2 Navia:2'
    )
    const other = { other: 'Navia E Q' }
    expect(wayOfPlan(planOfWay(board, other)!)).toEqual(other)
    expect(
      plansOfWays(board, [way, other, { every: { Navia: 2, Furina: 2 } }]).map(
        (own) => own.key
      )
    ).toEqual(['Furina:2 Navia:2/N3 CA', 'own:Navia E Q'])
  })
})
