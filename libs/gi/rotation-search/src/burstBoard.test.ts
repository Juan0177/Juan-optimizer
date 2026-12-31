import type { BurstPlan } from '@genshin-optimizer/engine/optimizers/rotation'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { afterEach, describe, expect, it } from 'vitest'
import type { BurstContext } from './burstBoard'
import { burstBoards, burstEntry, isReadyPlan, otherPlan } from './burstBoard'
import { burstStore, forgetBursts, keepBursts } from './burstMemory'
import type { PlanBuilds } from './burstScenarioRun'

const team: CharacterKey[] = ['Furina', 'Bennett', 'Navia']
const names = team.map((characterKey) => ({ characterKey, name: characterKey }))
const context = (more?: Partial<BurstContext>): BurstContext => ({
  text: 'Furina E Q -> Bennett E Q -> Navia E Q N3',
  names,
  opener: { text: '' },
  edits: {},
  set: {},
  ...more,
})
const buildsOf = (dps: number, more?: object) =>
  ({
    shown: { dps, time: 20 },
    every: {},
    source: {},
    ...more,
  }) as unknown as PlanBuilds

afterEach(forgetBursts)

describe('burstBoards: a rotation’s Burst plans as they are known now', () => {
  const store = () => burstStore('kqm', 'team')

  it('has each way to use each Burst, the one in use marked', () => {
    const { boardOf } = burstBoards(context({ set: { Bennett: 2 } }))
    const { cadences, rows, plans } = boardOf(store().get())
    expect(cadences).toEqual([1, 2, 3, 0])
    expect(rows.map((r) => r.member.characterKey)).toEqual(team)
    expect(
      rows.map((r) => r.cells.map((c) => (c.isNow ? 'now' : c.plan?.key)))
    ).toEqual([
      ['now', 'Furina:2', 'Furina:3', 'Furina:0'],
      ['Bennett:1', 'now', 'Bennett:3', 'Bennett:0'],
      ['now', 'Navia:2', 'Navia:3', 'Navia:0'],
    ])
    expect(plans).toHaveLength(1 + 9)
  })

  it('has a rarer cadence in use as a column of its own', () => {
    const { boardOf } = burstBoards(context({ set: { Bennett: 5 } }))
    const { cadences, rows } = boardOf(store().get())
    expect(cadences).toEqual([1, 2, 3, 5, 0])
    expect(rows[1].cells[3]).toMatchObject({ isNow: true, plan: { key: '' } })
    expect(rows[0].cells[3]).toEqual({ cadence: 5, isNow: false })
  })

  it('has nothing where leaving a Burst out leaves nothing to play', () => {
    const { boardOf } = burstBoards(context({ text: 'Navia Q' }))
    const [{ cells }] = boardOf(store().get()).rows
    expect(cells.map((c) => c.plan?.key)).toEqual([
      '',
      'Navia:2',
      'Navia:3',
      undefined,
    ])
  })

  it('something else in a Burst’s place changes the one in use too', () => {
    const own = context({ set: { Navia: 2 } })
    const { boardOf } = burstBoards(own)
    store().set({
      instead: { Navia: 'N3 CA' },
      settled: { text: own.text, instead: { Navia: 'N1 CA', Furina: 'CA' } },
    })
    const { rows } = boardOf(store().get())
    expect(rows[2]).toMatchObject({ instead: 'N3 CA' })
    expect(rows[2].cells.map((c) => c.plan?.key)).toEqual([
      'Navia:1',
      'Navia:2/N3 CA',
      'Navia:3/N3 CA',
      'Navia:0/N3 CA',
    ])
    expect(rows[2].cells.some((c) => c.isNow)).toBe(false)
    expect(rows[0].instead).toBe('CA')
    // (what is best for another rotation says nothing of this one)
    store().set({ settled: { text: 'other', instead: { Furina: 'CA' } } })
    expect(boardOf(store().get()).rows[0].instead).toBe('')
  })

  it('is the same board until what is known changes it: its combinations are made once', () => {
    const { boardOf, keyOf } = burstBoards(context())
    const board = boardOf(store().get())
    const [, plan] = board.plans
    store().keep('s', keyOf(plan), burstEntry(board, plan, buildsOf(900)))
    expect(boardOf(store().get())).toBe(board)
    expect(board.combinations()).toBe(board.combinations())
    expect([...board.combinations()]).toHaveLength(4 ** 3 - 10)
    expect(
      [...board.combinations(['Furina', 'Navia'])].map((p) => p.key)
    ).toHaveLength(9)
    store().set({ others: ['Navia E Q'] })
    const next = boardOf(store().get())
    expect(next).not.toBe(board)
    expect(next.plans[next.plans.length - 1]).toEqual(otherPlan('Navia E Q'))
  })

  it('counts a Burst as often as the builds found play it', () => {
    const own = context({ text: 'Furina E Q? -> Navia E Q N3' })
    const { boardOf, keyOf } = burstBoards(own)
    const board = boardOf(store().get())
    const nowOf = () => boardOf(store().get()).rows.map((r) => r.member.now)
    expect(nowOf()).toEqual([2, 1])
    const [current] = board.plans
    store().keep(
      's',
      keyOf(current),
      burstEntry(board, current, buildsOf(1000, { every: { Navia: 2 } }))
    )
    expect(nowOf()).toEqual([1, 2])
  })

  it('lists what has builds, the best first, and still once one of them is in use', () => {
    const before = context()
    const { boardOf, keyOf, knownOf } = burstBoards(before)
    const keep = (plan: BurstPlan | undefined, dps: number, more?: object) =>
      store().keep(
        's',
        keyOf(plan!),
        burstEntry(boardOf(store().get()), plan!, buildsOf(dps, more))
      )
    const { planOf, plans } = boardOf(store().get())
    const rarer = { cadence: 2 } as const
    const both = planOf({ Furina: rarer, Navia: rarer })!
    keep(plans[0], 1000)
    keep(planOf({ Furina: rarer }), 1040)
    keep(both, 1060)
    keep(planOf({ Bennett: rarer }), 1100, {
      short: { Bennett: { needs: 300, reached: 250 } },
    })
    const listed = (own = knownOf) =>
      own(store().get()).map((k) => `${k.plan.key}=${k.builds.shown?.dps}`)
    expect(listed()).toEqual([
      'Furina:2 Navia:2=1060',
      'Furina:2=1040',
      '=1000',
      'Bennett:2=1100',
    ])
    expect(knownOf(store().get()).map(isReadyPlan)).toEqual([
      true,
      true,
      true,
      false,
    ])

    // (the tab plays the best of them now, its cadences set on the ER calculator)
    const used = burstBoards({
      ...before,
      text: both.text,
      set: both.burstEvery,
      own: buildsOf(1060, { every: both.burstEvery }),
    })
    expect(listed(used.knownOf)).toEqual([
      '=1060',
      'Navia:1=1040',
      'Furina:1 Navia:1=1000',
      'Furina:1 Bennett:2 Navia:1=1100',
    ])
    // (another first rotation, or others found for: none of those is this one)
    const other = burstBoards({ ...before, opener: { text: 'Furina E' } })
    expect(listed(other.knownOf)).toEqual([])
  })
})

describe('burstMemory', () => {
  it('keeps builds for one tab’s settings at a time', () => {
    const store = burstStore('team', 'team')
    const entry = { builds: buildsOf(1), bursts: {} }
    store.keep('a', 'x', entry)
    store.keep('a', 'y', entry)
    expect([...store.get().built.keys()]).toEqual(['x', 'y'])
    store.keep('b', 'z', entry)
    expect([...store.get().built.keys()]).toEqual(['z'])
    expect(burstStore('kqm', 'team').get().built.size).toBe(0)
  })

  it('lets go of the oldest builds before a comparison only, never of the rotation’s own', () => {
    const store = burstStore('team', 'team')
    const entry = { builds: buildsOf(1), bursts: {} }
    const failed = {
      builds: { failure: { type: 'unplayable' as const } },
      bursts: {},
    }
    store.keep('a', 'own', entry)
    store.keep('a', 'failed', failed)
    for (let i = 0; i < 310; i++) store.keep('a', `${i}`, entry)
    expect(store.get().built.size).toBe(312)
    store.makeRoom('own', (builds) => !!builds.failure)
    const { built } = store.get()
    expect(built.size).toBe(300)
    expect([...built.keys()].slice(0, 2)).toEqual(['own', '11'])
    expect(built.has('309')).toBe(true)
    store.makeRoom('own', (builds) => !!builds.failure)
    expect(store.get().built).toBe(built)
  })

  it('goes on with settings that using a rotation changed, until that is undone', () => {
    const store = burstStore('team', 'team')
    store.keep('a', 'x', { builds: buildsOf(1), bursts: {} })
    expect(keepBursts('team', 'team', 'other', 'b')()).toBeUndefined()
    expect(store.get().settings).toBe('a')
    const undo = keepBursts('team', 'team', 'a', 'b')
    expect(store.get()).toMatchObject({ settings: 'b' })
    expect(store.get().built.size).toBe(1)
    undo()
    expect(store.get().settings).toBe('a')
  })
})
