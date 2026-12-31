import { SandboxStorage } from '@genshin-optimizer/common/database'
import { WORKER_START_MS } from '@genshin-optimizer/common/util'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  disposeTeamOptWorkerPool,
  keepTeamOptWorkers,
  optionsReply,
  progressReports,
  startTeamOptWorker,
  type TeamOptWorkerReply,
  TeamOptWorkerUnavailable,
} from '../runClient'
import { initStatus } from '../runSolver'
import {
  TeamOptCancelled,
  TeamOptRequirementsUnmet,
  TeamOptSetRulesUnmet,
  TeamOptSlotsUnfilled,
} from '../solveTypes'

class StubWorker {
  static current: StubWorker
  onmessage?: (event: { data: TeamOptWorkerReply }) => void
  postMessage = vi.fn()
  terminate = vi.fn()

  constructor() {
    StubWorker.current = this
  }

  reply(data: TeamOptWorkerReply) {
    this.onmessage?.({ data })
  }
}

function start(
  database = new ArtCharDatabase(1, new SandboxStorage()),
  teamId = 'team_0',
  teamOpt = initTeamOpt()
) {
  vi.stubGlobal('Worker', StubWorker)
  const updates = {
    onResult: vi.fn(),
    onOptions: vi.fn(),
    onSetOptions: vi.fn(),
    onGearComparisons: vi.fn(),
    onProgress: vi.fn(),
  }
  const run = startTeamOptWorker(
    database,
    {
      teamId,
      gender: 'F',
      teamOpt,
      maxWorkers: 4,
      lowImpact: true,
    },
    updates
  )
  return { run, worker: StubWorker.current, updates }
}

afterEach(() => {
  disposeTeamOptWorkerPool()
  vi.unstubAllGlobals()
})

describe('progressReports', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('posts at the steps of a run that gives its timer no turn, not each of them', () => {
    vi.useFakeTimers()
    const status = initStatus()
    const post = vi.fn()
    const progress = progressReports(status, post)
    progress.atStep()
    expect(post.mock.calls).toEqual([[{ type: 'progress', status }]])
    // (time passes, the timer's turn never comes)
    const start = performance.now()
    const now = vi.spyOn(performance, 'now')
    for (let ms = 10; ms <= 300; ms += 10) {
      now.mockReturnValue(start + ms)
      progress.atStep()
    }
    expect(post).toHaveBeenCalledTimes(7)
    now.mockRestore()
  })

  it('posts between the steps too, and nothing once stopped', () => {
    vi.useFakeTimers()
    const post = vi.fn()
    const progress = progressReports(initStatus(), post)
    vi.advanceTimersByTime(900)
    expect(post).toHaveBeenCalledTimes(3)
    progress.stop()
    vi.advanceTimersByTime(900)
    progress.atStep()
    expect(post).toHaveBeenCalledTimes(3)
  })
})

describe('Team Optimize worker', () => {
  it('reports progress, the team and its rankings, then pools the worker for reuse', async () => {
    const { run, worker, updates } = start()
    const status = { ...initStatus(), tested: 10, total: 20 }
    const evaluation = { total: 1, members: {}, attacks: {}, unmet: {} }
    const result = {
      builds: {},
      weapons: {},
      rounds: 1,
      optimized: [],
      before: evaluation,
      after: evaluation,
    }
    const options = { best: 1, sets: [], weapons: [] }
    expect(worker.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ teamId: 'team_0', dbIndex: 1 })
    )
    worker.reply({ type: 'ready' })
    worker.reply({ type: 'progress', status })
    worker.reply({ type: 'result', result })
    const sets = [{ weaponId: 'one', set: 'ViridescentVenerer', value: 10 }]
    worker.reply({
      type: 'setOptions',
      characterKey: 'Sucrose',
      options: { ...options, sets },
    })
    const comparisons = [
      {
        changed: ['Sucrose' as const],
        builds: {},
        weapons: {},
        after: evaluation,
      },
    ]
    worker.reply({ type: 'gearComparisons', comparisons })
    const extra = { ...comparisons[0], changed: ['Fischl' as const] }
    worker.reply({ type: 'gearComparisons', comparisons: [extra] })
    worker.reply({ type: 'options', characterKey: 'Sucrose', options })
    worker.reply({ type: 'done' })
    await run.done
    expect(updates.onProgress).toHaveBeenCalledWith(status)
    expect(updates.onResult).toHaveBeenCalledWith(result)
    expect(updates.onSetOptions).toHaveBeenCalledWith('Sucrose', {
      ...options,
      sets,
    })
    expect(updates.onGearComparisons).toHaveBeenCalledWith(comparisons)
    expect(updates.onGearComparisons).toHaveBeenLastCalledWith([
      ...comparisons,
      extra,
    ])
    expect(updates.onOptions).toHaveBeenCalledWith('Sucrose', {
      ...options,
      sets,
    })
    // Pooled warm instead of terminated immediately
    expect(worker.terminate).not.toHaveBeenCalled()
    // Next run reuses the exact same pooled worker
    const second = start()
    expect(second.worker).toBe(worker)
    second.run.stop()
    await expect(second.run.done).rejects.toBeInstanceOf(TeamOptCancelled)
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })

  it('keeps as many finished workers warm as there are runs at once', async () => {
    keepTeamOptWorkers(2)
    const runs = [start(), start(), start()]
    const workers = runs.map(({ worker }) => worker)
    expect(new Set(workers).size).toBe(3)
    const ended = () => workers.map((w) => w.terminate.mock.calls.length)
    for (const worker of workers) worker.reply({ type: 'done' })
    await Promise.all(runs.map(({ run }) => run.done))
    expect(ended()).toEqual([1, 0, 0])
    // (the next two take those)
    const next = [start(), start()]
    expect(StubWorker.current).toBe(workers[2])
    for (const worker of workers.slice(1)) worker.reply({ type: 'done' })
    await Promise.all(next.map(({ run }) => run.done))
    expect(ended()).toEqual([1, 0, 0])
    keepTeamOptWorkers(1)
    expect(ended().reduce((a, b) => a + b)).toBe(2)
  })

  it('keeps a member’s set rankings in its options when no setOptions carried them', async () => {
    const sets = [{ weaponId: 'one', set: 'ViridescentVenerer', value: 10 }]
    const options = { best: 1, sets, weapons: [] }
    // (sent with setOptions: left out, the page puts them back)
    expect(optionsReply('Sucrose', options, new Set(['Sucrose']))).toEqual({
      type: 'options',
      characterKey: 'Sucrose',
      options: { ...options, sets: [] },
    })
    // (the set rankings stopped before this member: its options carry them)
    const reply = optionsReply('Fischl', options, new Set(['Sucrose']))
    expect(reply).toEqual({ type: 'options', characterKey: 'Fischl', options })
    const { run, worker, updates } = start()
    worker.reply({ type: 'ready' })
    worker.reply(reply)
    worker.reply({ type: 'done' })
    await run.done
    expect(updates.onOptions).toHaveBeenCalledWith('Fischl', options)
  })

  it('reuses saved attacks only when the job uses the exact saved timeline', async () => {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    const teamOpt = initTeamOpt()
    teamOpt.attacks = {
      Fischl: [{ path: ['normal', '0'], hits: 1, hitMode: 'avgHit' }],
    }
    const teamId = db.teams.new({ teamOpt })
    const saved = db.teams.get(teamId)!.teamOpt!
    const first = start(db, teamId, saved)
    const request = first.worker.postMessage.mock.calls[0][0]
    expect(request.useSavedAttacks).toBe(true)
    expect(request.teamOpt.attacks).toEqual({})
    const copy = new ArtCharDatabase(
      1,
      new SandboxStorage({ ...request.entries })
    )
    expect(copy.teams.get(teamId)?.teamOpt?.attacks).toEqual(saved.attacks)
    first.worker.reply({ type: 'done' })
    await first.run.done
    const override = { ...saved, attacks: {} }
    const second = start(db, teamId, override)
    expect(
      second.worker.postMessage.mock.calls.at(-1)?.[0].useSavedAttacks
    ).toBeUndefined()
    second.worker.reply({ type: 'done' })
    await second.run.done
  })

  it('gives up a worker that does not start, but not for the time the device slept', async () => {
    vi.useFakeTimers()
    try {
      const { run, worker } = start()
      const failed = vi.fn()
      run.done.catch(failed)
      vi.setSystemTime(Date.now() + 10 * WORKER_START_MS)
      await vi.advanceTimersToNextTimerAsync()
      expect(failed).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(WORKER_START_MS)
      expect(failed).toHaveBeenCalledWith(expect.any(TeamOptWorkerUnavailable))
      expect(worker.terminate).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops an active run and ignores late progress', async () => {
    const { run, worker, updates } = start()
    worker.reply({ type: 'ready' })
    run.stop()
    worker.reply({ type: 'progress', status: initStatus() })
    run.stop()
    await expect(run.done).rejects.toBeInstanceOf(TeamOptCancelled)
    expect(updates.onProgress).not.toHaveBeenCalled()
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })

  it.each([
    [
      { type: 'unavailable', message: 'Nested workers unavailable' },
      TeamOptWorkerUnavailable,
    ],
    [
      { type: 'requirements', shortfalls: {}, kept: {} },
      TeamOptRequirementsUnmet,
    ],
    [
      { type: 'sets', characterKeys: ['Sucrose'], kept: {} },
      TeamOptSetRulesUnmet,
    ],
    [
      {
        type: 'slots',
        slots: {
          Sucrose: [{ slotKey: 'sands', levelLow: 16, levelHigh: 20 }],
        },
      },
      TeamOptSlotsUnfilled,
    ],
  ] satisfies [
    TeamOptWorkerReply,
    abstract new (...args: never[]) => Error,
  ][])('preserves structured errors from the worker', async (reply, error) => {
    const { run, worker } = start()
    worker.reply(reply)
    await expect(run.done).rejects.toBeInstanceOf(error)
  })

  it('keeps the kept members below their minimums that a failed run names', async () => {
    const kept = {
      Xiangling: [{ path: ['basic', 'enerRech_'], min: 1.5, value: 1 }],
    }
    const requirements = start()
    requirements.worker.reply({ type: 'requirements', shortfalls: {}, kept })
    await expect(requirements.run.done).rejects.toMatchObject({ kept })
    const sets = start()
    sets.worker.reply({ type: 'sets', characterKeys: ['Sucrose'], kept })
    await expect(sets.run.done).rejects.toMatchObject({
      characterKeys: ['Sucrose'],
      kept,
    })
  })
})
