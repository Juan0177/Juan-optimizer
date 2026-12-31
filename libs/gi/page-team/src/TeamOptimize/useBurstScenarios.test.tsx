// @vitest-environment jsdom

import type { BurstEvery } from '@genshin-optimizer/engine/optimizers/rotation'
import { setBurstCadences } from '@genshin-optimizer/engine/optimizers/rotation'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import type { RotationSearchBase } from '@genshin-optimizer/gi/rotation-search'
import { forgetBursts } from '@genshin-optimizer/gi/rotation-search'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { playedRotationKey } from './rotationStore'
import { replayTeam, withMemoryLocalStorage } from './tests/replayTeam'
import { useBurstScenarios } from './useBurstScenarios'

interface Find {
  /** What builds are found for, as "Furina:2" */
  key: string
  isCancelled: () => boolean
  end: () => void
}
/** The engine as these tests have it: what rotations come to, and the builds being found */
const world = vi.hoisted(() => ({
  finds: [] as Find[],
  /** Builds wait for `end` */
  held: false,
  plays: 0,
  source: (_: object): unknown => undefined,
  find: (
    _: { teamOpt: object },
    __: { text: string },
    ___: { isCancelled: () => boolean }
  ): Promise<unknown> => Promise.resolve(undefined),
  play: (_: object): unknown => undefined,
}))
vi.mock('@genshin-optimizer/engine/optimizers/rotation', async (original) => ({
  ...(await original<object>()),
  rotationSearchPool: () => ({
    player: () => ({
      play: async (play: object) => {
        world.plays++
        return world.play(play)
      },
      release: () => undefined,
    }),
    limit: () => undefined,
    threads: () => 1,
    release: () => undefined,
  }),
}))
vi.mock('@genshin-optimizer/gi/rotation-search', async (original) => ({
  ...(await original<object>()),
  teamSearchSource: ({ result }: { result: object }) => world.source(result),
  teamBuilds:
    (args: { teamOpt: object }) =>
    (played: { text: string }, options: { isCancelled: () => boolean }) =>
      world.find(args, played, options),
}))

const keys: CharacterKey[] = ['Furina', 'Bennett']
const names = keys.map((characterKey) => ({ characterKey, name: characterKey }))
const text = 'Furina E Q -> Bennett E Q'

const cadencesIn = (own: string, set: BurstEvery) =>
  Object.fromEntries(
    keys.map((k) => [k, new RegExp(`${k} E Q`).test(own) ? (set[k] ?? 1) : 0])
  ) as Record<'Furina' | 'Bennett', 0 | 1 | 2 | 3>
/** What a rotation comes to: Furina every 2nd rotation is the best */
const dpsOf = (own: string, set: BurstEvery = {}) => {
  const { Furina, Bennett } = cadencesIn(own, set)
  return (
    1000 +
    { 1: 0, 2: 40, 3: 10, 0: -100 }[Furina] +
    { 1: 0, 2: -90, 3: -95, 0: -300 }[Bennett]
  )
}
const keyOf = (own: string, set: BurstEvery) =>
  Object.entries(cadencesIn(own, set))
    .filter(([, every]) => every !== 1)
    .map(([k, every]) => `${k}:${every}`)
    .join(' ')

world.source = (result) => ({
  tab: 'team',
  setup: {},
  er: { Bennett: 180 },
  shown: { dps: (result as { dps: number }).dps, time: 20 },
})
world.play = (play) => {
  const { text: own, burstEvery = {} } = play as {
    text: string
    burstEvery?: BurstEvery
  }
  const { Bennett } = cadencesIn(own, burstEvery)
  return {
    dps: dpsOf(own, burstEvery),
    time: 20,
    er: { Furina: 120, Bennett: Bennett ? 200 / Bennett : 100 },
    warnings: [],
  }
}
world.find = ({ teamOpt }, { text: own }, { isCancelled }) => {
  const set = setBurstCadences((teamOpt as TeamOpt).energyCalculator)
  return new Promise((resolve) => {
    const find: Find = {
      key: keyOf(own, set),
      isCancelled,
      end: () => {
        const result = { dps: dpsOf(own, set) }
        resolve(
          isCancelled()
            ? undefined
            : {
                er: { Bennett: 180 },
                next: world.source(result),
                run: { tab: 'team', teamOpt, result },
              }
        )
      },
    }
    world.finds.push(find)
    if (!world.held) find.end()
  })
}

/** A device with cores for everything, whose player lets runs have this many threads */
function setThreads(threads: number) {
  Object.defineProperty(navigator, 'hardwareConcurrency', {
    configurable: true,
    value: 16,
  })
  localStorage.setItem('num_opt_workers', String(threads))
}

withMemoryLocalStorage()
// (one run at a time)
beforeEach(() => setThreads(3))
afterEach(() => {
  cleanup()
  forgetBursts()
  world.finds = []
  world.held = false
  world.plays = 0
})

/** A team's Burst scenarios as their dialog has them; opened again with `again` */
function open({ base }: { base?: RotationSearchBase } = {}) {
  const { database, teamId } = replayTeam(keys, '')
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DatabaseContext.Provider value={{ database } as never}>
      {children}
    </DatabaseContext.Provider>
  )
  const again = () =>
    renderHook(
      () => {
        const teamOpt = database.teams.get(teamId)?.teamOpt ?? initTeamOpt()
        return useBurstScenarios({
          tab: 'team',
          teamId,
          text,
          names,
          teamOpt,
          base,
        })
      },
      { wrapper }
    )
  return { ...again(), again, database, teamId }
}
type View = ReturnType<typeof open>['result']

const found = () => world.finds.map((f) => f.key)
const known = ({ current }: View) => current.known.map((k) => k.plan.key)
const selected = ({ current }: View) => current.selected.map((p) => p.key)
const waiting = ({ current }: View) => current.waiting.map((p) => p.key)
/** Ticks cells one after the other, as clicks do */
function tick(
  view: View,
  ...ticks: [k: 'Furina' | 'Bennett', cadence: number][]
) {
  for (const own of ticks) act(() => view.current.tick(...own))
}
const compare = (view: View) => act(() => view.current.compare())
const compareAll = (view: View) => act(() => view.current.compareAll())
const ended = (view: View) =>
  waitFor(() => expect(view.current.running).toBe(false))
/** Ends the builds under way, and waits for the next ones */
async function endFind() {
  const { length } = world.finds
  await act(async () => world.finds[length - 1].end())
  await waitFor(() => expect(world.finds.length).toBeGreaterThan(length))
}

describe('useBurstScenarios', () => {
  it('finds nothing before it is asked to', async () => {
    const { result } = open()
    await act(async () => undefined)
    expect(found()).toEqual([])
    expect(result.current).toMatchObject({
      running: false,
      compared: false,
      plan: { key: '' },
      progress: { ways: 7, found: 0 },
    })
  })

  it('compares every way, and ends at the best with builds to use', async () => {
    const { result } = open()
    compareAll(result)
    expect(result.current.running).toBe(true)
    await ended(result)
    expect(found()[0]).toBe('')
    expect(
      found()
        .filter((k) => k && !k.includes(' '))
        .sort()
    ).toEqual([
      'Bennett:0',
      'Bennett:2',
      'Bennett:3',
      'Furina:0',
      'Furina:2',
      'Furina:3',
    ])
    const { best, plan, ended: how, usedOf, asIsBuilds } = result.current
    expect(how).toBe('done')
    expect(known(result).slice(0, 3)).toEqual(['Furina:2', 'Furina:3', ''])
    expect(plan.key).toBe('Furina:2')
    expect(asIsBuilds?.shown?.dps).toBe(1000)
    expect(usedOf(best!)).toMatchObject({
      rotation: { text },
      burstEvery: { Furina: 2 },
      run: { result: { dps: 1040 } },
      dps: 1040,
    })
  })

  it('finds builds for three ways at once where there are threads for them', async () => {
    setThreads(16)
    world.held = true
    const { result } = open()
    compareAll(result)
    // (its own alone: the others begin at them)
    await waitFor(() => expect(found()).toEqual(['']))
    await act(async () => world.finds[0].end())
    await waitFor(() => expect(found()).toHaveLength(4))
    expect(result.current.now.map((plan) => plan.key)).toEqual(found().slice(1))
    tick(result, ['Bennett', 0])
    compare(result)
    expect(found()).toHaveLength(4)
    await act(async () => world.finds[2].end())
    await waitFor(() => expect(found()).toHaveLength(5))
    expect(found()[4]).toBe('Bennett:0')
    act(() => result.current.stop())
    expect(result.current).toMatchObject({ running: false, now: [] })
    await act(async () => {
      for (const { end } of world.finds) end()
    })
    expect(known(result).sort()).toEqual(['', found()[2]].sort())
    expect(found()).toHaveLength(5)
  })

  it('keeps what it has when stopped, and goes on with the rest', async () => {
    world.held = true
    const { result } = open()
    compareAll(result)
    await waitFor(() => expect(found()).toEqual(['']))
    await endFind()
    await endFind()
    act(() => result.current.stop())
    expect(result.current).toMatchObject({ running: false, ended: 'stopped' })
    const last = world.finds[world.finds.length - 1]
    expect(last.isCancelled()).toBe(true)
    await act(async () => last.end())
    expect(known(result)).toHaveLength(2)

    const before = found().slice(0, 2)
    world.held = false
    world.finds = []
    compareAll(result)
    await ended(result)
    expect(result.current.ended).toBe('done')
    expect(found()).not.toContain(before[0])
    expect(found()).not.toContain(before[1])
    expect(result.current.progress).toMatchObject({ found: 7, ways: 7 })
    expect(result.current.rest.singles).toBe(0)
  })

  it('stops when it closes, and has what was found when it opens again', async () => {
    world.held = true
    const { result, unmount, again } = open()
    compareAll(result)
    await waitFor(() => expect(found()).toEqual(['']))
    await endFind()
    await endFind()
    unmount()
    expect(world.finds[world.finds.length - 1].isCancelled()).toBe(true)
    const next = again().result
    expect(known(next)).toHaveLength(2)
    expect(next.current).toMatchObject({ running: false, compared: true })
  })

  it('compares anew once a setting changes', async () => {
    const { result, rerender, database, teamId } = open()
    compareAll(result)
    await ended(result)
    expect(known(result).length).toBeGreaterThan(6)
    act(() =>
      database.teams.set(teamId, (team) => {
        team.enemyOverride = { ...team.enemyOverride, enemyLevel: 103 }
      })
    )
    rerender()
    await waitFor(() => expect(known(result)).toEqual([]))
    expect(result.current).toMatchObject({
      running: false,
      compared: false,
      run: undefined,
      ended: undefined,
      plan: { key: '' },
    })
  })

  it('has the last run’s builds for the rotation, and what each way needs with them', async () => {
    const base = {
      tab: 'team',
      teamOpt: initTeamOpt(),
      result: { dps: 1000 },
      rotationKey: playedRotationKey(text, '', { edits: {} } as never, {}),
    } as unknown as RotationSearchBase
    const { result } = open({ base })
    const { board, asIsBuilds } = result.current
    expect(asIsBuilds?.shown?.dps).toBe(1000)
    expect(result.current.compared).toBe(false)
    const [, bennett] = board.rows
    await waitFor(() =>
      expect(result.current.quickEr(bennett.cells[1].plan!)).toEqual({
        Furina: 120,
        Bennett: 100,
      })
    )
    expect(found()).toEqual([])
    // (they are the tab’s already: nothing to use)
    expect(result.current.usedOf(result.current.known[0])).toBeUndefined()
    compareAll(result)
    await ended(result)
    expect(found()).not.toContain('')
  })
})

describe('useBurstScenarios: the ways ticked', () => {
  it('get builds once they are asked for, and no others do', async () => {
    const { result } = open()
    tick(result, ['Bennett', 3])
    expect(result.current).toMatchObject({
      plan: { key: 'Bennett:3' },
      isPicked: true,
      isSelecting: true,
    })
    await act(async () => undefined)
    expect(found()).toEqual([])
    compare(result)
    expect(result.current.ticks).toEqual({})
    expect(selected(result)).toEqual([])
    expect(result.current).toMatchObject({
      running: true,
      isSelecting: false,
      progress: { ways: 2, left: 0 },
    })
    await ended(result)
    // (the rotation as it is too: what it is compared with)
    expect(found()).toEqual(['', 'Bennett:3'])
    expect(result.current).toMatchObject({
      ended: 'done',
      plan: { key: 'Bennett:3' },
      progress: { ways: 2, found: 2 },
      rest: { singles: 5 },
    })

    // (the next tick is one of its own, and only looked at)
    tick(result, ['Furina', 0])
    await act(async () => undefined)
    expect(result.current.plan.key).toBe('Furina:0')
    expect(found()).toHaveLength(2)
    compare(result)
    await ended(result)
    expect(found().slice(2)).toEqual(['Furina:0'])
    expect(result.current.builtOf(result.current.plan)?.shown?.dps).toBe(900)
  })

  it('are used together, one way per combination, and the best is shown at the end', async () => {
    const { result } = open()
    tick(result, ['Furina', 3], ['Furina', 2], ['Bennett', 2])
    expect(result.current.plan.key).toBe('Furina:2 Bennett:2')
    expect(selected(result)).toEqual([
      'Furina:3 Bennett:2',
      'Furina:2 Bennett:2',
    ])
    // (…and with Bennett’s as it is now)
    tick(result, ['Bennett', 1])
    expect(selected(result)).toEqual([
      'Furina:3',
      'Furina:2',
      'Furina:3 Bennett:2',
      'Furina:2 Bennett:2',
    ])
    tick(result, ['Bennett', 2])
    compare(result)
    await ended(result)
    expect(found()).toEqual(['', 'Furina:3', 'Furina:2'])
    expect(result.current).toMatchObject({
      isPicked: false,
      plan: { key: 'Furina:2' },
    })
  })

  it('show what they came to when they have builds already', async () => {
    const { result } = open()
    compareAll(result)
    await ended(result)
    const { length } = found()
    tick(result, ['Bennett', 2])
    expect(result.current).toMatchObject({
      plan: { key: 'Bennett:2' },
      isSelecting: false,
    })
    // (…together with another they may have none)
    tick(result, ['Furina', 0])
    expect(selected(result)).toEqual(['Furina:0 Bennett:2'])
    act(() => result.current.pick(result.current.known[1].plan))
    expect(result.current).toMatchObject({ isSelecting: false, isPicked: true })
    expect(selected(result)).toHaveLength(1)
    compare(result)
    await ended(result)
    expect(found().slice(length)).toEqual(['Furina:0 Bennett:2'])
    // (picking one of the list takes out ticks with nothing left to compare)
    tick(result, ['Bennett', 2])
    act(() => result.current.pick(result.current.known[0].plan))
    expect(result.current.ticks).toEqual({})
  })

  it('can be left out one by one, before and while they are compared', async () => {
    world.held = true
    const { result } = open()
    tick(result, ['Furina', 2], ['Furina', 3], ['Furina', 0])
    const [every2nd, every3rd, never] = result.current.selected
    act(() => result.current.leaveOut(never))
    expect(selected(result)).toEqual(['Furina:2', 'Furina:3'])
    expect(result.current.plan.key).toBe('Furina:3')
    compare(result)
    await waitFor(() => expect(found()).toEqual(['']))
    await endFind()
    expect(found()[1]).toBe('Furina:2')
    expect(waiting(result)).toEqual(['Furina:2', 'Furina:3'])
    act(() => result.current.leaveOut(every2nd))
    expect(world.finds[1].isCancelled()).toBe(true)
    await act(async () => world.finds[1].end())
    await waitFor(() => expect(found()[2]).toBe('Furina:3'))
    act(() => result.current.leaveOut(every3rd))
    await act(async () => world.finds[2].end())
    await ended(result)
    expect(known(result)).toEqual([''])
    expect(waiting(result)).toEqual([])
    // (without the last of them there are no ticks)
    tick(result, ['Bennett', 2])
    act(() => result.current.leaveOut(result.current.selected[0]))
    expect(result.current.ticks).toEqual({})
    expect(result.current.isPicked).toBe(false)
  })

  it('join a comparison that goes on, first in line', async () => {
    world.held = true
    const { result } = open()
    tick(result, ['Bennett', 2], ['Bennett', 3])
    compare(result)
    await waitFor(() => expect(found()).toEqual(['']))
    await endFind()
    tick(result, ['Furina', 2])
    expect(result.current.isSelecting).toBe(true)
    expect(found()).toEqual(['', 'Bennett:2'])
    compare(result)
    expect(waiting(result)).toEqual(['Furina:2', 'Bennett:2', 'Bennett:3'])
    expect(world.finds[1].isCancelled()).toBe(false)
    await endFind()
    await endFind()
    expect(found()).toEqual(['', 'Bennett:2', 'Furina:2', 'Bennett:3'])
    await act(async () => world.finds[3].end())
    await ended(result)
    expect(result.current.progress).toMatchObject({ ways: 4, found: 4 })
    expect(found()).toHaveLength(4)
  })

  it('are left to go on with when they are stopped, unless others are asked for', async () => {
    world.held = true
    const { result } = open()
    tick(result, ['Bennett', 2], ['Bennett', 3])
    compare(result)
    await waitFor(() => expect(found()).toEqual(['']))
    await endFind()
    act(() => result.current.stop())
    expect(result.current).toMatchObject({ running: false, ended: 'stopped' })
    expect(waiting(result)).toEqual(['Bennett:2', 'Bennett:3'])
    world.held = false
    act(() => result.current.resume())
    await ended(result)
    expect(found().slice(2)).toEqual(['Bennett:2', 'Bennett:3'])
    expect(result.current.ended).toBe('done')

    world.held = true
    tick(result, ['Furina', 2], ['Furina', 3])
    compare(result)
    await waitFor(() => expect(found()).toHaveLength(5))
    act(() => result.current.stop())
    world.held = false
    tick(result, ['Furina', 0])
    compare(result)
    await ended(result)
    expect(found().slice(5)).toEqual(['Furina:0'])
    expect(waiting(result)).toEqual([])
  })

  it('are ticked again when something else is played in the Burst’s place', async () => {
    const { result } = open()
    tick(result, ['Furina', 3], ['Furina', 2], ['Bennett', 1])
    compare(result)
    await ended(result)
    act(() => result.current.pick(result.current.known[1].plan))
    const looked = result.current.plan.key
    const { length } = found()
    act(() => result.current.setInstead('Furina', 'N2'))
    await act(async () => undefined)
    // (they are to be compared, and are once that is asked for)
    expect(found()).toHaveLength(length)
    expect(result.current.plan.key).toBe(`${looked}/N2`)
    expect(selected(result).sort()).toEqual(['Furina:2/N2', 'Furina:3/N2'])
    compare(result)
    await ended(result)
    expect(found()).toHaveLength(length + 2)
    // (what was found before is still there: with it again, nothing is left to compare)
    act(() => result.current.setInstead('Furina', ''))
    expect(result.current.ticks).toEqual({})
    expect(known(result)).toHaveLength(5)
  })

  it('another rotation is compared alone, and out again', async () => {
    const { result } = open()
    const other = 'Bennett E Q -> Furina E Q'
    act(() => result.current.addOther(other))
    await ended(result)
    expect(known(result).sort()).toEqual(['', `own:${other}`])
    expect(world.finds).toHaveLength(2)
    expect(result.current.plan.text).toBe(other)
    act(() => result.current.removeOther(other))
    expect(known(result)).toEqual([''])
    expect(result.current.isPicked).toBe(false)
  })
})
