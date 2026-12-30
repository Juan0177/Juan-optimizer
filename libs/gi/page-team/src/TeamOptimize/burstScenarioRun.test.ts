import type {
  BurstPlan,
  RotationScore,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import type {
  FindBuilds,
  RotationSearchSource,
} from '@genshin-optimizer/gi/rotation-search'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { burstBoards, burstEntry, otherPlan } from './burstBoard'
import { burstStore, forgetBursts } from './burstMemory'
import type { BurstComparison } from './burstScenarioRun'
import { compareBursts, planBuilds } from './burstScenarioRun'

const team: CharacterKey[] = ['Furina', 'Bennett']
const names = team.map((characterKey) => ({ characterKey, name: characterKey }))

/** What each plan comes to */
const dpsOf = ({ choices, key }: BurstPlan) =>
  (key.startsWith('own:') ? 1005 : 1000) +
  ({ 2: 40, 3: 10, 0: -100 }[choices.Furina?.cadence as 2] ?? 0) +
  ({ 2: 50, 3: -20, 0: -300 }[choices.Bennett?.cadence as 2] ?? 0) +
  (choices.Furina?.instead ? 5 : 0)
const sourceOf = (dps: number, tab: 'kqm' | 'team' = 'kqm') =>
  ({
    tab,
    funded: {},
    prices: () => Promise.resolve({}),
    shown: { dps, time: 20 },
    dps,
  }) as unknown as RotationSearchSource
const found = (plan: BurstPlan, dps = dpsOf(plan)) =>
  ({
    er: { Bennett: 150 },
    next: sourceOf(dps),
    run: { tab: 'kqm', teamOpt: initTeamOpt() },
  }) as unknown as Awaited<ReturnType<FindBuilds>>
const failure = { type: 'requirements', shortfalls: {} } as const

/** A comparison with these builds and plays, as the page has one, and what it asked for */
function compare(
  options: Partial<BurstComparison> & {
    text?: string
    builds?: (plan: BurstPlan) => Awaited<ReturnType<FindBuilds>>
    onFound?: (plan: BurstPlan) => void
  } = {},
  store = burstStore('kqm', 'team')
) {
  const {
    text = 'Furina E Q -> Bennett E Q',
    builds = found,
    onFound,
    ...rest
  } = options
  const { boardOf, builtOf, keyOf } = burstBoards({
    text,
    names,
    opener: { text: '' },
    edits: {},
    set: {},
  })
  const board = () => boardOf(store.get())
  const order: string[] = []
  const from: (RotationSearchSource | undefined)[] = []
  const alone: (boolean | undefined)[] = []
  const played: string[][] = []
  const now: string[][] = []
  const done = compareBursts({
    plans: () => board().plans,
    combinations: (of) => board().combinations(of),
    built: (plan) => builtOf(store.get(), plan),
    keep: (plan, own) => {
      store.keep('settings', keyOf(plan), burstEntry(board(), plan, own))
      onFound?.(plan)
    },
    find: async (plan, { from: own, isAlone }) => {
      order.push(plan.key)
      from.push(own)
      alone.push(isAlone)
      return builds(plan)
    },
    play: async (some) => {
      played.push(some.map((p) => p.key))
      return some.map(
        (plan) => ({ dps: dpsOf(plan), er: {}, time: 20 }) as RotationScore
      )
    },
    pause: () => Promise.resolve(),
    isCancelled: () => false,
    onNow: (plans) => now.push(plans.map((plan) => plan.key)),
    ...rest,
  })
  const resultOf = (key: string) =>
    [...store.get().built.values()].find(
      ({ bursts, other }) =>
        (other === undefined ? board().planOf(bursts) : otherPlan(other))
          ?.key === key
    )?.builds
  return { done, order, from, alone, resultOf, played, now, store, board }
}
const isSingle = (key: string) => !!key && !key.includes(' ')

afterEach(forgetBursts)

describe('compareBursts', () => {
  it('finds builds for the rotation as it is, every change of one member, and what may be the best', async () => {
    const { done, order, from, resultOf, played, now } = compare()
    expect(await done).toBe(true)
    expect(order[0]).toBe('')
    expect(order).toContain('Furina:2 Bennett:2')
    expect(order.filter(isSingle).sort()).toEqual([
      'Bennett:0',
      'Bennett:2',
      'Bennett:3',
      'Furina:0',
      'Furina:2',
      'Furina:3',
    ])
    // (none of those far behind)
    expect(order).not.toContain('Furina:0 Bennett:0')
    expect(new Set(order).size).toBe(order.length)
    expect(resultOf('Furina:2 Bennett:2')?.shown?.dps).toBe(1090)
    // (played once with the first builds: changes of one member, then the rest)
    expect(played.map((own) => own.length)).toEqual([7, 9])
    // (the others begin at the first one's builds)
    expect(from[0]).toBeUndefined()
    expect(new Set(from.slice(1)).size).toBe(1)
    // (one at a time)
    expect(now.every((plans) => plans.length < 2)).toBe(true)
    expect(now[now.length - 1]).toEqual([])
  })

  it('goes on with what has builds from before', async () => {
    const first = compare()
    await first.done
    const again = compare({})
    expect(await again.done).toBe(true)
    expect(again.order).toEqual([])
    const { built } = first.store.get()
    const some = [...built].slice(0, 3)
    forgetBursts()
    const store = burstStore('kqm', 'team')
    for (const [key, entry] of some) store.keep('settings', key, entry)
    const rest = compare({}, store)
    await rest.done
    expect(rest.order.sort()).toEqual(first.order.slice(3).sort())
  })

  it('takes what the player asks for next, combinations too', async () => {
    const asked: BurstPlan[] = []
    const { done, order, board } = compare({
      asked: () => asked,
      most: 0,
      onFound: ({ key }) => {
        const never = { cadence: 0 } as const
        if (key === 'Bennett:2')
          asked.push(board().planOf({ Furina: never, Bennett: never })!)
      },
    })
    await done
    expect(order[order.indexOf('Bennett:2') + 1]).toBe('Furina:0 Bennett:0')
    expect(order.filter((key) => key.includes(' '))).toHaveLength(1)
  })

  it('plays what there is without finding any builds, and only those asked for', async () => {
    const first = compare({ onlyAsked: () => true })
    expect(await first.done).toBe(true)
    // (no builds to play with yet)
    expect(first).toMatchObject({ order: [], played: [] })
    const plan = first.board().planOf({ Bennett: { cadence: 3 } })!
    const asked = [first.board().plans[0], plan]
    const second = compare({ onlyAsked: () => true, asked: () => asked })
    await second.done
    expect(second.order).toEqual(['', 'Bennett:3'])
    // (its changes of one member; no combinations)
    expect(second.played.map((own) => own.length)).toEqual([7])
  })

  it('gives up what is no longer asked for', async () => {
    const { board } = compare({ onlyAsked: () => true })
    const bennett = (cadence: 2 | 3) =>
      board().planOf({ Bennett: { cadence } })!
    let asked = [board().plans[0], bennett(3)]
    const order: string[] = []
    const { done } = compare({
      onlyAsked: () => true,
      asked: () => asked,
      find: async (plan, { isCancelled }) => {
        order.push(plan.key)
        if (plan.key !== 'Bennett:3') return found(plan)
        asked = [bennett(2)]
        return isCancelled() ? undefined : found(plan)
      },
    })
    expect(await done).toBe(true)
    expect(order).toEqual(['', 'Bennett:3', 'Bennett:2'])
  })

  it('plays what is best in a Burst’s place before anything else, and compares with that', async () => {
    const store = burstStore('kqm', 'team')
    const { done, order, played, resultOf } = compare(
      {
        settle: async (play) => {
          const scores = await play([otherPlan('a'), otherPlan('b')])
          expect(scores).toHaveLength(2)
          store.set({
            settled: {
              text: 'Furina E Q -> Bennett E Q',
              instead: { Furina: 'N3' },
            },
          })
        },
      },
      store
    )
    await done
    expect(order.filter((key) => isSingle(key) && key[0] === 'F')).toEqual([
      'Furina:2/N3',
      'Furina:3/N3',
      'Furina:0/N3',
    ])
    expect(played[1]).toContain('Furina:2/N3')
    expect(resultOf('Furina:2/N3')?.shown?.dps).toBe(1045)
  })

  it('compares other rotations the player wrote, too', async () => {
    const store = burstStore('kqm', 'team')
    store.set({ others: ['Bennett E Q -> Furina E Q'] })
    const { done, order, resultOf } = compare({}, store)
    await done
    expect(order).toContain('own:Bennett E Q -> Furina E Q')
    expect(resultOf('own:Bennett E Q -> Furina E Q')?.shown?.dps).toBe(1005)
  })

  it('a rotation as it is that needs too much Energy Recharge: plays the others with the first builds that have enough', async () => {
    const short = { Bennett: { needs: 285, reached: 240 } }
    const { done, order, from, played, resultOf } = compare({
      builds: (plan) =>
        plan.choices.Bennett
          ? found(plan)
          : { short, failure, nearest: found(plan) as never },
    })
    expect(await done).toBe(true)
    expect(order.slice(0, 2)).toEqual(['', 'Bennett:2'])
    expect(from.slice(0, 3).map((own) => own?.dps)).toEqual([
      undefined,
      undefined,
      1050,
    ])
    expect(played[0]).toContain('Bennett:2')
    // (builds as near as they come: shown, and said to be short)
    expect(resultOf('')).toMatchObject({ short, shown: { dps: 1000 } })
  })

  it('two members out of reach: both changed at once', async () => {
    const short = {
      Bennett: { needs: 285, reached: 240 },
      Furina: { needs: 300, reached: 200 },
    }
    const { done, order } = compare({
      builds: (plan) =>
        plan.choices.Bennett && plan.choices.Furina
          ? found(plan)
          : { short, failure },
    })
    await done
    expect(order.slice(0, 2)).toEqual(['', 'Furina:2 Bennett:2'])
  })

  it('ends with the rotation as it is where something other than Energy stops it', async () => {
    const { done, order, resultOf } = compare({ builds: () => ({ failure }) })
    expect(await done).toBe(true)
    expect(order).toEqual([''])
    expect(resultOf('')).toEqual({ failure })
  })

  it('stops at once when cancelled, and one plan that fails does not end it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    let isCancelled = false
    const stopped = compare({
      isCancelled: () => isCancelled,
      onFound: () => {
        isCancelled = true
      },
    })
    expect(await stopped.done).toBe(false)
    expect(stopped.order).toEqual([''])
    forgetBursts()
    const failing = compare({
      builds: (plan) => {
        if (plan.key === 'Furina:2') throw new Error('worker failed')
        return found(plan)
      },
    })
    expect(await failing.done).toBe(true)
    expect(failing.resultOf('Furina:2')?.failure).toMatchObject({
      type: 'broken',
    })
    expect(failing.resultOf('Bennett:2')?.shown?.dps).toBe(1050)
    log.mockRestore()
  })

  it('finds builds for several at once, the same ones however long each takes', async () => {
    const compareAtOnce = async (ms: (order: number) => number) => {
      forgetBursts()
      let going = 0
      let most = 0
      const order: string[] = []
      const { done, now } = compare({
        atOnce: 3,
        find: async (plan) => {
          most = Math.max(most, ++going)
          order.push(plan.key)
          await new Promise((end) => setTimeout(end, ms(order.length)))
          going--
          return found(plan)
        },
      })
      expect(await done).toBe(true)
      expect(new Set(order).size).toBe(order.length)
      // (the rotation as it is on its own: the others begin at its builds)
      expect(now.slice(0, 2)).toEqual([[''], []])
      expect(Math.max(...now.map((plans) => plans.length))).toBe(3)
      expect(now[now.length - 1]).toEqual([])
      // (combinations after every change of one member)
      const combined = order.findIndex((key) => key.includes(' '))
      expect(order.slice(0, combined).filter(isSingle)).toHaveLength(6)
      return { most, keys: [...order].sort() }
    }
    const first = await compareAtOnce(() => 2)
    expect(first).toMatchObject({ most: 3 })
    expect(first.keys).toContain('Furina:2 Bennett:2')
    expect(await compareAtOnce((n) => (n % 3) * 4)).toEqual(first)
    expect(await compareAtOnce((n) => 12 - n)).toEqual(first)
  })

  it('several at once: stops those no longer asked for, and all of them at the end', async () => {
    const { board } = compare({ onlyAsked: () => true })
    const bennett = (cadence: 2 | 3) =>
      board().planOf({ Bennett: { cadence } })!
    let asked = [board().plans[0], bennett(2), bennett(3)]
    let isCancelled = false
    let askedAgain = () => {}
    const stopped: string[] = []
    const order: string[] = []
    const { done } = compare({
      atOnce: 3,
      onlyAsked: () => true,
      asked: () => asked,
      isCancelled: () => isCancelled,
      onStart: (again) => {
        askedAgain = again
      },
      find: (plan, { onAbort }) => {
        order.push(plan.key)
        if (!plan.key) return Promise.resolve(found(plan))
        return new Promise((resolve) => {
          onAbort?.(() => {
            stopped.push(plan.key)
            resolve(undefined)
          })
        })
      },
    })
    await vi.waitFor(() => expect(order).toHaveLength(3))
    asked = [bennett(3)]
    askedAgain()
    expect(stopped).toEqual(['Bennett:2'])
    isCancelled = true
    askedAgain()
    expect(await done).toBe(false)
    expect(new Set(stopped)).toEqual(new Set(['Bennett:2', 'Bennett:3']))
  })

  it('several at once: begins with what is asked for in between where a run is free', async () => {
    const asked: BurstPlan[] = []
    const never = { cadence: 0 } as const
    let askedAgain = () => {}
    let end = () => {}
    const order: string[] = []
    const { done, board } = compare({
      atOnce: 3,
      asked: () => asked,
      onStart: (again) => {
        askedAgain = again
      },
      find: async (plan) => {
        order.push(plan.key)
        // (the last change of one member takes long: the combinations wait for it)
        if (order.length === 7)
          await new Promise<void>((resolve) => {
            end = resolve
          })
        return found(plan)
      },
    })
    await vi.waitFor(() => expect(order).toHaveLength(7))
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(order).toHaveLength(7)
    asked.push(board().planOf({ Furina: never, Bennett: never })!)
    askedAgain()
    await vi.waitFor(() => expect(order[7]).toBe('Furina:0 Bennett:0'))
    end()
    expect(await done).toBe(true)
    expect(order).toContain('Furina:2 Bennett:2')
  })

  it('takes turns where there is no room to play plans beside a run', async () => {
    const slow = {
      play: async (some: readonly BurstPlan[]) => {
        await new Promise((done) => setTimeout(done, 5))
        return some.map(
          (plan) => ({ dps: dpsOf(plan), er: {}, time: 20 }) as RotationScore
        )
      },
    }
    const beside = compare(slow)
    await beside.done
    expect(beside.alone.slice(0, 2)).toEqual([true, false])
    forgetBursts()
    const turns = compare({ ...slow, takesTurns: true })
    await turns.done
    expect(new Set(turns.alone)).toEqual(new Set([true]))
  })
})

it('planBuilds: builds with enough Energy Recharge, builds as near as they come, or why there are none', async () => {
  const short = { Bennett: { needs: 285, reached: 240 } }
  const plan = { key: '', choices: {}, text: '', burstEvery: {} }
  expect(await planBuilds(async () => found(plan))).toMatchObject({
    shown: { dps: 1000, time: 20 },
    er: { Bennett: 150 },
    every: {},
  })
  expect(await planBuilds(async () => ({ short, failure }))).toEqual({
    short,
    failure,
  })
  expect(await planBuilds(async () => ({ failure }))).toEqual({ failure })
  expect(await planBuilds(async () => undefined)).toBeUndefined()
})
