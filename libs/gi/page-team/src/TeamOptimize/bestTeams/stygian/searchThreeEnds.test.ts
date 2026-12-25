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

  it('full runs that are always slower: the last ones complete a trio, the time is not to blame', async () => {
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
    expect(out.budgetCut).toBe(false)
    expect(out.rows.map((r) => [r.settled, r.row!.stage])).toEqual(
      Array(3).fill([true, 'full'])
    )
    // (the ones still hoped for)
    expect(out.rows[0]!.alternatives[0]!.row.stage).toBe('estimate')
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

  it('a first team that fails at once is no seed: the next ones are made', async () => {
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
    // 30 s for the estimate, 90 for the full run; 2 s for each other run
    expect(ms / 1000).toBeLessThan((short ? 30 : 90) + 25)
  })

  it('full runs of a second say nothing of a long one: it is not given up', async () => {
    const { args, run } = searching([
      ...APART,
      team('Neuvillette Furina Nahida Barbara', [105, 95, 85]),
    ])
    let ms = 0
    const long = mocked(async (a) => {
      const until =
        ms + (a.skipRankings ? 2 : fullsOf(run).length < 2 ? 1 : 80) * 1000
      while (ms < until) {
        ms += 1000
        if (a.isCancelled!()) throw new TeamOptCancelled()
      }
      return run(a)
    })
    const out = await findThreeTeams({ ...args, run: long, now: () => ms })
    expect(teamsOf(out)).toEqual(APART.map((t) => t.members.join(' ')))
    expect(out.rows.every((r) => r.settled)).toBe(true)
  })

  it('a full run has five times what the estimates let expect', async () => {
    const { args, run } = searching(APART)
    let ms = 0
    // (estimates of 10 s: full runs of 60)
    const long = mocked(async (a) => {
      const seconds = a.skipRankings ? 10 : fullsOf(run).length < 2 ? 1 : 250
      const until = ms + seconds * 1000
      while (ms < until) {
        ms += 1000
        if (a.isCancelled!()) throw new TeamOptCancelled()
      }
      return run(a)
    })
    const out = await findThreeTeams({ ...args, run: long, now: () => ms })
    expect(out.rows.every((r) => r.settled)).toBe(true)
  })

  it('a full run given up tells of its boss alone, and is not made again', async () => {
    const thoma = 'HuTao Yelan Zhongli Thoma'
    const { args, run } = searching([
      // (first for the first boss, then for the second)
      team(thoma, [50, 60, 100]),
      team('RaidenShogun Bennett Xiangling Sucrose', [95, 100, 100]),
      team('Neuvillette Furina Nahida Fischl', [100, 100, 80]),
    ])
    let ms = 0
    let endless = 0
    const stuck = mocked(async (a) => {
      ms += 2000
      if (a.skipRankings || !membersOf(a).includes('Thoma') || endless)
        return run(a)
      endless++
      while (!a.isCancelled!()) ms += 1000
      throw new TeamOptCancelled()
    })
    const out = await findThreeTeams({ ...args, run: stuck, now: () => ms })
    expect(teamsOf(out)).toEqual([
      'RaidenShogun Bennett Xiangling Sucrose',
      thoma,
      'Neuvillette Furina Nahida Fischl',
    ])
    expect(out.rows.map((r) => r.seconds)).toEqual([95, 60, 80])
    expect(out.rows.every((r) => r.settled)).toBe(true)
    expect(fullsOf(run)).toHaveLength(3)
  })

  it('an endless first estimate is that turn’s seed: the other mains are next', async () => {
    const { args, run } = searching([
      ...APART,
      team('HuTao Yelan Zhongli Xinyan', [85, 95, 105]),
      team('HuTao Yelan Zhongli Amber', [86, 96, 106]),
    ])
    let ms = 0
    const made: string[] = []
    const stuck = mocked(async (a) => {
      ms += 2000
      made.push(membersOf(a).join(' '))
      if (membersOf(a)[0] !== 'HuTao') return run(a)
      if (membersOf(a).includes('Xinyan')) return undefined
      while (!a.isCancelled!()) ms += 1000
      throw new TeamOptCancelled()
    })
    await findThreeTeams({ ...args, run: stuck, now: () => ms })
    // (the one of the second turn fails at once: the next is made)
    expect(made.slice(0, 5).map((m) => m.split(' ').at(-1))).toEqual([
      'Thoma',
      'Sucrose',
      'Fischl',
      'Xinyan',
      'Amber',
    ])
  })

  it('teams that fail are made up for only while there is time', async () => {
    const { args, run } = searching([
      ...'Thoma Xinyan Amber Lisa Dori Noelle Razor Beidou'
        .split(' ')
        .map((k, i) => team(`HuTao Yelan Zhongli ${k}`, Array(3).fill(80 + i))),
      ...APART.slice(1),
    ])
    let failed = 0
    const failing = mocked(async (a) => {
      if (membersOf(a)[0] !== 'HuTao') return run(a)
      failed++
      return undefined
    })
    const out = await findThreeTeams({ ...args, ...slowRuns(failing, 100) })
    // 480 s less six full runs of 15.6: four in the first turn, then the second's one
    expect(failed).toBe(5)
    expect(out.budgetCut).toBe(true)
    // (some of its teams were not tried)
    expect(out.without).toEqual([])
    expect(out.rows.map((r) => r.settled).filter(Boolean)).toHaveLength(2)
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

  it('out of time: the first trio is completed, not one that needs more full runs', async () => {
    const thoma = 'HuTao Yelan Zhongli Thoma'
    const { args, run } = searching([
      team(thoma, [80, 90, 100], { full: [300, 90, 100] }),
      team('HuTao Yelan Zhongli Xinyan', [85, 95, 105]),
      ...APART.slice(1),
    ])
    const out = await findThreeTeams({ ...args, ...slowRuns(run, 110) })
    expect(shortsOf(run)).toHaveLength(4)
    expect(fullsOf(run)).toHaveLength(3)
    expect(out.budgetCut).toBe(true)
    expect(teamsOf(out)[0]).toBe(thoma)
    expect(out).toMatchObject({ beaten: 2, total: 300 + 80 + 80 })
    expect(out.rows.map((r) => [r.settled, r.row!.stage])).toEqual(
      Array(3).fill([true, 'full'])
    )
    // (the one hoped for says it is an estimate)
    expect(
      out.rows[0]!.alternatives.map((a) => [
        a.row.members.at(-1),
        a.row.stage,
        a.seconds,
      ])
    ).toEqual([['Xinyan', 'estimate', 85]])
  })

  /** The third full run is slower than its estimate: another team is then hoped for */
  const SLIPS = [
    ...APART.slice(0, 2),
    team('Neuvillette Furina Nahida Fischl', [100, 90, 80], {
      full: [100, 90, 300],
    }),
    team('Neuvillette Furina Nahida Barbara', [105, 95, 85]),
  ]
  it.each([
    ['out of time', 160],
    ['stopped', 1],
  ])('%s with a better trio not calculated: the one that is', async (_, s) => {
    const { args, run } = searching(SLIPS)
    // (the estimates are quick: the full runs take the time)
    let ms = 0
    const slow = {
      now: () => ms,
      run: mocked(async (a) => {
        ms += (a.skipRankings ? 1 : s) * 1000
        return run(a)
      }),
    }
    // (stopped in the fourth full run)
    const isCancelled = () => fullsOf(run).length > 3
    const out = await findThreeTeams({ ...args, ...slow, isCancelled })
    expect(out.interrupted).toBe(s === 1)
    expect(out.budgetCut).toBe(s === 160)
    expect(out.rows.map((r) => [r.settled, r.seconds])).toEqual([
      [true, 80],
      [true, 80],
      [true, 300],
    ])
    expect(out.total).toBe(460)
    expect(out.rows[2]!.alternatives.map((a) => a.row.stage)).toEqual([
      'estimate',
    ])
  })

  /** Forty more teams of Hu Tao's, each better than the one before: always one more to hope for */
  const MORE = 'Xinyan Amber Lisa Dori Noelle Razor Beidou Barbara'
    .split(' ')
    .flatMap((a) =>
      'Ningguang Gorou Sayu Lynette Kachina'
        .split(' ')
        .map((b) => `HuTao Yelan ${a} ${b}`)
    )
    .map((members, i) => team(members, Array(3).fill(79 - i / 10)))
  const lasting = (
    run: ReturnType<typeof mocked>,
    lasts: { estimate: number; full: number }
  ) => {
    let ms = 0
    return {
      now: () => ms,
      run: mocked(async (a) => {
        ms += (a.skipRankings ? lasts.estimate : lasts.full) * 1000
        return run(a)
      }),
    }
  }
  it.each([
    // 480 s less the seed's four, the full one and six such: 270
    [{ estimate: 10, full: 25 }, 4 + 27],
    // (no full run is taken to last less than two estimates: 480 - 45 - 120)
    [{ estimate: 10, full: 5 }, 4 + 32],
  ])('one full run after the seed tells the time to leave for them: %j', async (lasts, estimates) => {
    const { args, run } = searching([...APART, ...MORE])
    const out = await findThreeTeams({ ...args, ...lasting(run, lasts) })
    expect(linesOf(run).findIndex((l) => l.startsWith('full'))).toBe(4)
    expect(shortsOf(run)).toHaveLength(estimates)
    expect(out.budgetCut).toBe(true)
    expect(out.rows.every((r) => r.settled)).toBe(true)
  })

  it('that full run is of the trio’s team with the most TC builds, for its boss, and is kept', async () => {
    const { database } = testDatabase()
    for (const k of ['HuTao', 'Neuvillette'] as const) built(database, k)
    const seen: ThreeProgress[] = []
    const { args, run } = searching(
      [
        ...APART,
        team('HuTao Yelan Zhongli Xinyan', [400, 400, 400]),
        team('HuTao Yelan Zhongli Amber', [400, 400, 400]),
      ],
      { onProgress: (p) => seen.push(p) },
      database
    )
    const out = await findThreeTeams(args)
    expect(linesOf(run)[4]).toBe('full RaidenShogun Bennett Xiangling Sucrose')
    expect(out.rows[1]).toMatchObject({ settled: true, seconds: 80 })
    expect(fullsOf(run)).toHaveLength(3)
    // (shown as part of the estimates, which it does not add to)
    expect(seen.slice(3, 6).map((p) => [p.stage, p.done])).toEqual([
      ['estimate', 3],
      ['estimate', 4],
      ['estimate', 4],
    ])
    expect(seen.at(-1)).toMatchObject({ stage: 'full', done: 2, total: 3 })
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
    // the seed's four and a full run, of 42 s each: 210; six more of 4 s and their timing of 40 are
    // 264. One more (two without the timing of the full runs)
    expect(shortsOf(run)).toHaveLength(5)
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
