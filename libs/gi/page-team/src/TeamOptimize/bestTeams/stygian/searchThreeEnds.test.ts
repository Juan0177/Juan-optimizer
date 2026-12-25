// juanlab: three teams for Stygian Onslaught, tests of how the search ends and what it tells meanwhile
import { releaseKqmBuilders } from '@genshin-optimizer/engine/optimizers/kqm'
import { TeamOptCancelled } from '@genshin-optimizer/engine/optimizers/team'
import { releaseKqmWorkers } from '@genshin-optimizer/gi/solver'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RunArgs } from '../testRuns'
import { built, membersOf, mocked } from '../testRuns'
import { stored, testDatabase } from '../testTeams'
import { findThreeTeams, SEED } from './searchThree'
import {
  APART,
  BOSSES,
  fullsOf,
  linesOf,
  own,
  searching,
  shortsOf,
  slowRuns,
  type Times,
  team,
  teamsOf,
} from './searchThreeKit'
import type { ThreeProgress } from './types'

vi.mock('@genshin-optimizer/engine/optimizers/kqm', async (original) => ({
  ...(await original<object>()),
  releaseKqmBuilders: vi.fn(),
}))
vi.mock('@genshin-optimizer/gi/solver', async (original) => ({
  ...(await original<object>()),
  releaseKqmWorkers: vi.fn(),
}))

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})

describe('how it ends', () => {
  it('no known time for any team: the search ends', async () => {
    const none: Times = [undefined, undefined, undefined]
    const { args, run } = searching(APART.map((t) => ({ ...t, seconds: none })))
    const out = await findThreeTeams(args)
    expect(linesOf(run)).toHaveLength(3)
    expect(out).toMatchObject({
      beaten: 0,
      total: undefined,
      tried: 3,
      interrupted: false,
      without: [],
    })
    expect(out.rows.map((r) => [r.row, r.settled])).toEqual(
      Array(3).fill([undefined, false])
    )
  })

  it('a full run that is always slower: the search ends, at the most full runs', async () => {
    // (twelve teams, each losing its place once calculated)
    const world = ['Thoma', 'Xinyan', 'Amber', 'Lisa'].flatMap((k, i) => [
      team(`HuTao Yelan Zhongli ${k}`, Array(3).fill(80 + i), {
        full: Array(3).fill(500 + i),
      }),
      team(
        `RaidenShogun Bennett Xiangling ${['Sucrose', 'Rosaria', 'Dori', 'Noelle'][i]}`,
        Array(3).fill(80 + i),
        { full: Array(3).fill(500 + i) }
      ),
      team(
        `Neuvillette Furina Nahida ${['Fischl', 'Barbara', 'Beidou', 'Razor'][i]}`,
        Array(3).fill(80 + i),
        { full: Array(3).fill(500 + i) }
      ),
    ])
    const { args, run } = searching(world)
    const out = await findThreeTeams(args)
    expect(fullsOf(run)).toHaveLength(9)
    expect(out.budgetCut).toBe(true)
  })

  it('two usable mains', async () => {
    const { args } = searching(APART.slice(0, 2))
    const out = await findThreeTeams(args)
    expect(out.without).toEqual(['Neuvillette'])
    expect(out.beaten).toBe(2)
    expect(out.total).toBeUndefined()
    // (on the bosses they are fastest against)
    expect(teamsOf(out)).toEqual([
      ...APART.slice(0, 2).map((t) => t.members.join(' ')),
      undefined,
    ])
    expect(out.rows[2]).toMatchObject({
      boss: BOSSES[2],
      settled: false,
      copies: [],
      unowned: [],
      alternatives: [],
    })
    expect(out.rows[2]!.team).toBeUndefined()
    expect(out.rows.slice(0, 2).every((r) => r.settled)).toBe(true)
  })

  it('a main whose every run fails is one no team could be made for', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { args, run } = searching(APART)
    const failing = mocked(async (a) => {
      if (membersOf(a)[0] === 'HuTao') throw new Error('no')
      return run(a)
    })
    const out = await findThreeTeams({ ...args, run: failing })
    expect(out.without).toEqual(['HuTao'])
    expect(out.tried).toBe(2)
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })

  it('a first team that fails is no seed: the next ones are made, whatever the time', async () => {
    const { args, run } = searching([
      ...APART,
      team('HuTao Yelan Zhongli Xinyan', [85, 95, 105]),
      team('HuTao Yelan Zhongli Amber', [86, 96, 106]),
    ])
    const failing = mocked(async (a) =>
      membersOf(a).includes('Thoma') ? undefined : run(a)
    )
    const out = await findThreeTeams({ ...args, ...slowRuns(failing, 100) })
    expect(linesOf(run).slice(0, 4)).toEqual([
      'short HuTao Yelan Zhongli Xinyan',
      'short RaidenShogun Bennett Xiangling Sucrose',
      'short Neuvillette Furina Nahida Fischl',
      'short HuTao Yelan Zhongli Amber',
    ])
    expect(out.rows.every((r) => r.settled)).toBe(true)
  })

  it.each([
    ['estimate', true],
    ['full run', false],
  ])('an endless %s is given up, the search goes on', async (_, short) => {
    const { args, run } = searching([
      ...APART,
      team('HuTao Yelan Zhongli Xinyan', [85, 95, 105]),
    ])
    let ms = 0
    const endless: RunArgs[] = []
    const stuck = mocked(async (a) => {
      ms += 2000
      if (!!a.skipRankings !== short || !membersOf(a).includes('Thoma'))
        return run(a)
      endless.push(a)
      while (!a.isCancelled!()) ms += 1000
      throw new TeamOptCancelled()
    })
    const out = await findThreeTeams({ ...args, run: stuck, now: () => ms })
    expect(endless).toHaveLength(1)
    // (what it left in the queue is never made)
    expect(endless[0]!.isCancelled!()).toBe(true)
    expect(out.interrupted).toBe(false)
    expect(teamsOf(out)[0]).toBe('HuTao Yelan Zhongli Xinyan')
    expect(out.rows.every((r) => r.settled)).toBe(true)
    // 30 s for the estimate, 5 times the 12 s a full one is taken to last; 2 s for each other run
    expect(ms / 1000).toBeLessThan((short ? 30 : 60) + 25)
  })

  it('stopped during the seed', async () => {
    let stopped = false
    const { args, run } = searching(APART)
    const stopping = mocked(async (a) => {
      if (run.mock.calls.length === 2) stopped = true
      return run(a)
    })
    const out = await findThreeTeams({
      ...args,
      run: stopping,
      isCancelled: () => stopped,
    })
    expect(out.interrupted).toBe(true)
    expect(out.rows.every((r) => !r.settled)).toBe(true)
    // (the third run, cut short, is not counted)
    expect(out.rows.map((r) => r.row?.members[0])).toEqual([
      'HuTao',
      'RaidenShogun',
      undefined,
    ])
    expect(out.tried).toBe(2)
    expect(out.without).toEqual([])
    expect(releaseKqmBuilders).toHaveBeenCalledWith(0)
    expect(releaseKqmWorkers).toHaveBeenCalledWith(0)
  })

  it('stopped while times are worked out: those are not kept', async () => {
    let stopped = false
    const { args } = searching(APART)
    const out = await findThreeTeams({
      ...args,
      // (what the real one gives when cancelled)
      secondsOf: async ({ bosses }) => {
        stopped = true
        return bosses.map(() => undefined)
      },
      isCancelled: () => stopped,
    })
    expect(out).toMatchObject({ interrupted: true, tried: 0, rows: [] })
  })

  it('stopped while the candidates are chosen', async () => {
    let stopped = false
    const { args, run } = searching(APART, {
      choose: ({ signal }) =>
        new Promise((_, reject) => {
          stopped = true
          signal!.addEventListener('abort', () => reject(signal!.reason))
        }),
      isCancelled: () => stopped,
    })
    const out = await findThreeTeams(args)
    expect(out).toMatchObject({
      interrupted: true,
      rows: [],
      tried: 0,
      without: [],
    })
    expect(run).not.toHaveBeenCalled()
  })

  it('stopped among the full runs: only those made are settled', async () => {
    let stopped = false
    const { args, run } = searching(APART)
    const stopping = mocked(async (a) => {
      if (fullsOf(run).length === 1) stopped = true
      return run(a)
    })
    const out = await findThreeTeams({
      ...args,
      run: stopping,
      isCancelled: () => stopped,
    })
    expect(out.interrupted).toBe(true)
    expect(out.rows.map((r) => [r.settled, r.row!.stage])).toEqual([
      [true, 'full'],
      [false, 'estimate'],
      [false, 'estimate'],
    ])
  })

  it('out of time: the seed and the first trio’s full runs are still made', async () => {
    const world = [
      ...APART,
      team('HuTao Yelan Zhongli Xinyan', [85, 95, 105]),
      team('RaidenShogun Bennett Xiangling Rosaria', [95, 85, 105]),
      team('Neuvillette Furina Nahida Barbara', [105, 95, 85]),
      team('HuTao Yelan Zhongli Amber', [60, 60, 60]),
    ]
    const { args, run } = searching(world)
    const out = await findThreeTeams({ ...args, ...slowRuns(run, 60) })
    expect(shortsOf(run)).toHaveLength(SEED * 3)
    expect(fullsOf(run)).toHaveLength(3)
    expect(out.budgetCut).toBe(true)
    expect(out.interrupted).toBe(false)
    expect(out.rows.every((r) => r.settled)).toBe(true)
  })

  it('out of time after the first three full runs: one more is not begun', async () => {
    const { args, run } = searching([
      team('HuTao Yelan Zhongli Thoma', [80, 90, 100], {
        full: [300, 90, 100],
      }),
      team('HuTao Yelan Zhongli Xinyan', [85, 95, 105]),
      ...APART.slice(1),
    ])
    const out = await findThreeTeams({ ...args, ...slowRuns(run, 110) })
    expect(shortsOf(run)).toHaveLength(4)
    expect(fullsOf(run)).toHaveLength(3)
    expect(out.budgetCut).toBe(true)
    // (as it stands: what is no full run says so)
    expect(teamsOf(out)[0]).toBe('HuTao Yelan Zhongli Xinyan')
    expect(out.rows.map((r) => [r.settled, r.row!.stage])).toEqual([
      [true, 'full'],
      [true, 'full'],
      [false, 'estimate'],
    ])
  })

  it('leaves the time of the full runs', async () => {
    // estimates of 10 s: a full run is taken to last 60, six of them 360
    const names =
      'Thoma Xinyan Amber Lisa Dori Noelle Razor Beidou Barbara Ningguang'
    const world = [
      ...APART,
      ...names
        .split(' ')
        .slice(1)
        .map((k, i) =>
          // (each better than the one before: always one more to hope for)
          team(`HuTao Yelan Zhongli ${k}`, Array(3).fill(70 - i))
        ),
    ]
    const { args, run } = searching(world)
    const out = await findThreeTeams({ ...args, ...slowRuns(run, 10) })
    // (120 s left for the estimates)
    expect(shortsOf(run)).toHaveLength(12)
    expect(out.budgetCut).toBe(true)
  })

  it('leaves the time the full runs’ timing takes', async () => {
    const world = [
      ...APART,
      ...['Xinyan', 'Amber', 'Lisa', 'Dori', 'Noelle', 'Razor'].map((k, i) =>
        team(`HuTao Yelan Zhongli ${k}`, Array(3).fill(70 - i))
      ),
    ]
    const { args, run, secondsOf } = searching(world)
    let ms = 0
    await findThreeTeams({
      ...args,
      now: () => ms,
      run: mocked(async (a) => {
        ms += 2000
        return run(a)
      }),
      secondsOf: async (a) => {
        ms += 40_000
        return secondsOf(a)
      },
    })
    // 480 less six full runs of 12 s and their timing of 40: 168 s, the seed's four of 42 each
    // (408 s without the timing: more would be made)
    expect(shortsOf(run)).toHaveLength(4)
  })

  it('the user’s database is not written', async () => {
    const { database } = testDatabase()
    for (const k of ['HuTao', 'Yelan', 'Bennett'] as const) built(database, k)
    own(database, 'Xiangling')
    const before = stored(database)
    const { args, run } = searching(APART, {}, database)
    await findThreeTeams(args)
    expect(run).toHaveBeenCalled()
    expect(stored(database)).toBe(before)
    let runs = 0
    await findThreeTeams({ ...args, isCancelled: () => runs++ > 20 })
    expect(stored(database)).toBe(before)
    for (const [a] of run.mock.calls) expect(a.database).not.toBe(database)
  })
})

describe('the progress', () => {
  it('names the team, never goes back, and keeps the rows’ objects', async () => {
    const seen: ThreeProgress[] = []
    const { args, run } = searching(APART, {
      onProgress: (p) => seen.push(p),
    })
    const out = await findThreeTeams(args)
    expect(seen.map((p) => `${p.stage} ${p.members!.join(' ')}`)).toEqual(
      linesOf(run).map((l) => l.replace('short', 'estimate'))
    )
    expect(seen[0]!.rows).toEqual([])
    for (const [i, p] of seen.entries()) {
      expect(p.done).toBeLessThan(p.total)
      const last = seen[i - 1]
      if (last?.stage === p.stage)
        expect(p.done / p.total).toBeGreaterThanOrEqual(last.done / last.total)
    }
    expect(seen.at(-1)).toMatchObject({ stage: 'full', done: 2, total: 3 })
    // the first full run's row, in every later progress and in the outcome
    const made = seen.at(-1)!.rows[0]!.row
    expect(made!.stage).toBe('full')
    expect(seen.at(-2)!.rows[0]!.row).toBe(made)
    expect(out.rows[0]!.row).toBe(made)
    // (an estimate that is still shown, too)
    expect(seen.at(-1)!.rows[2]!.row).toBe(seen.at(-3)!.rows[2]!.row)
  })

  it('never goes back when the runs get faster', async () => {
    const seen: ThreeProgress[] = []
    const world = [
      ...APART,
      ...['Xinyan', 'Amber', 'Lisa', 'Dori', 'Noelle', 'Razor'].map((k, i) =>
        team(`HuTao Yelan Zhongli ${k}`, Array(3).fill(70 - i))
      ),
    ]
    const { args, run } = searching(world, { onProgress: (p) => seen.push(p) })
    let ms = 0
    await findThreeTeams({
      ...args,
      now: () => ms,
      run: mocked(async (a) => {
        ms += run.mock.calls.length < 2 ? 10_000 : 100
        return run(a)
      }),
    })
    const estimates = seen.filter((p) => p.stage === 'estimate')
    expect(estimates.length).toBeGreaterThan(6)
    // (the plan has grown with the pace)
    expect(estimates.at(-1)!.total).toBeGreaterThan(estimates[1]!.total)
    for (const [i, p] of estimates.entries())
      if (i)
        expect(p.done / p.total).toBeGreaterThanOrEqual(
          estimates[i - 1]!.done / estimates[i - 1]!.total
        )
  })
})
