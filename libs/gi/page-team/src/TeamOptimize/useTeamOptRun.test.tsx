// @vitest-environment jsdom

import {
  TeamOptCancelled,
  type TeamOptResult,
} from '@genshin-optimizer/engine/optimizers/team'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { isAppBusy } from '@genshin-optimizer/gi/ui'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setAutoRankEquipment } from './autoRankEquipment'
import { useTeamOptRun } from './useTeamOptRun'

const capturedJobs: Array<{
  job: Record<string, unknown>
  updates: {
    onResult: (result: TeamOptResult) => void
    onOptions: (ck: string, ranked: unknown) => void
    onSetOptions?: (ck: string, ranked: unknown) => void
    onGearComparisons?: (comparisons: unknown[]) => void
  }
  stop: () => void
}> = []

const savedRuns: Record<string, unknown> = {}

/** What a run waits for before it finds anything */
let hold: Promise<void> | undefined

const mockDatabase = {
  teams: {
    get: () => ({
      loadoutData: [],
      teamOpt: initTeamOpt(),
    }),
    follow: () => () => {},
  },
  teamChars: { get: () => undefined, followAny: () => () => {} },
  chars: { get: () => undefined, followAny: () => () => {} },
  buildTcs: { get: () => undefined, followAny: () => () => {} },
  optConfigs: {
    get: () => undefined,
    followAny: () => () => {},
  },
  arts: { get: () => undefined, data: {}, followAny: () => () => {} },
  weapons: { get: () => undefined, data: {}, followAny: () => () => {} },
  builds: { followAny: () => () => {} },
  teamOptResults: {
    get: () => ({ runs: savedRuns }),
    getRun: (id: string) => savedRuns[id],
    setRun: (id: string, value: unknown) => {
      if (value === undefined) delete savedRuns[id]
      else savedRuns[id] = value
    },
  },
}

vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDatabase: () => mockDatabase,
  useDBMeta: () => ({ gender: 'F' }),
}))

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({ i18n: {} }),
}))

vi.mock('./rotationReplay', () => ({
  teamRunRotationForRun: () => undefined,
}))
vi.mock('./rotationStore', () => ({
  playedRotationKey: () => 'rot_key',
  runPlayedRotationKey: () => 'rot_key',
}))

vi.mock('./runScope', () => ({
  sameBuildRoster: () => true,
  sameRoster: (a: string, b: string) => a === b,
  runAsPlaced: (run: unknown) => run,
  teamRoster: () => 'Furina,Yelan',
  teamRunKey: (_db: unknown, teamId: string) => `run:${teamId}`,
}))

vi.mock('./useTeamOpt', () => ({
  inventoryRequirementsKey: () => 'req_key',
  damageInputsKey: () => 'inputs_key',
}))

vi.mock('@genshin-optimizer/gi/solver', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  nextPaint: () => Promise.resolve(),
}))

const sampleResult = (): TeamOptResult => ({
  builds: { Furina: {}, Yelan: {} },
  weapons: { Furina: 'w1', Yelan: 'w2' },
  before: {
    total: 100,
    members: { Furina: 50, Yelan: 50 },
    attacks: {},
    unmet: {},
  },
  after: {
    total: 120,
    members: { Furina: 60, Yelan: 60 },
    attacks: {},
    unmet: {},
  },
  rounds: 2,
  optimized: ['Furina', 'Yelan'],
})

vi.mock('@genshin-optimizer/gi/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useNumWorkers: () => [2, vi.fn()],
  runEnemyOf: () => undefined,
}))
vi.mock(
  '@genshin-optimizer/engine/optimizers/team',
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    teamOptResultSession: async () => undefined,
    startTeamOptWorker: (
      _db: unknown,
      job: Record<string, unknown>,
      updates: (typeof capturedJobs)[number]['updates']
    ) => {
      let isStopped = false
      let fail: (reason: Error) => void
      const stopped = new Promise<void>((_, reject) => {
        fail = reject
      })
      const stop = vi.fn(() => {
        isStopped = true
        fail(new TeamOptCancelled())
      })
      capturedJobs.push({ job, updates, stop })
      const work = Promise.resolve(hold).then(() => {
        if (isStopped) return
        updates.onResult(sampleResult())
        if (!isStopped && (job['ranking'] || job['rankFrom'])) {
          updates.onOptions('Furina', { best: 120, weapons: [], sets: [] })
          updates.onOptions('Yelan', { best: 120, weapons: [], sets: [] })
        }
      })
      return { done: Promise.race([work, stopped]), stop }
    },
  })
)
vi.mock('@genshin-optimizer/engine/team', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  teamOptMembers: () => [],
}))

afterEach(() => {
  capturedJobs.length = 0
  for (const k of Object.keys(savedRuns)) delete savedRuns[k]
  setAutoRankEquipment(false)
  hold = undefined
})

it('scopes inspector sessions to the team and gear even when save times coincide', () => {
  const first = renderHook(() => useTeamOptRun('team_first')).result
  const other = renderHook(() => useTeamOptRun('team_other')).result
  const run = {
    type: 'done' as const,
    result: sampleResult(),
    savedAt: 10,
    teamOpt: initTeamOpt(),
    seconds: 1,
  }
  const session = first.current.sessionOf(run)
  expect(first.current.sessionOf({ ...run, optionsRunning: true })).toBe(
    session
  )
  expect(other.current.sessionOf(run)).not.toBe(session)
  expect(
    first.current.sessionOf({
      ...run,
      result: {
        ...run.result,
        weapons: { ...run.result.weapons, Furina: 'w3' },
      },
    })
  ).not.toBe(session)
  act(() => first.current.clear())
})

it('keeps a fingerprint across rankings and restores a stale run even when its gear was deleted', async () => {
  setAutoRankEquipment(true)
  const { result } = renderHook(() => useTeamOptRun('team_new'))
  await act(async () => result.current.run())
  expect(result.current.gearChanged).toBe(false)
  expect(result.current.gearKey).toBeTruthy()
  expect(savedRuns.team_new).toMatchObject({ gearKey: result.current.gearKey })
  savedRuns.team_reload = {
    ...(savedRuns.team_new as object),
    gearKey: 'previous gear',
  }
  const restored = renderHook(() => useTeamOptRun('team_reload')).result
  expect(restored.current.state.type).toBe('done')
  expect(restored.current.gearChanged).toBe(true)
})

it('does not report changed gear for earlier results without a fingerprint', () => {
  savedRuns.team_old = {
    result: { ...sampleResult(), weapons: {} },
    savedAt: 1,
    teamOpt: initTeamOpt(),
    seconds: 1,
  }
  const { result } = renderHook(() => useTeamOptRun('team_old'))
  expect(result.current.state.type).toBe('done')
  expect(result.current.gearChanged).toBe(false)
})

describe('useTeamOptRun auto-rank equipment preference', () => {
  it('skips equipment ranking by default when Auto-rank equipment is off', async () => {
    setAutoRankEquipment(false)
    const { result } = renderHook(() => useTeamOptRun('team_manual'))
    await act(async () => {
      await result.current.run()
    })

    expect(capturedJobs).toHaveLength(1)
    expect(capturedJobs[0].job['ranking']).toBe(false)
    await waitFor(() => {
      expect(result.current.state.type).toBe('done')
    })
    if (result.current.state.type === 'done') {
      expect(result.current.state.optionsRunning).toBeUndefined()
      expect(result.current.state.result.rankingsComplete).toBeUndefined()
    }
  })

  it('automatically ranks equipment in the same run when Auto-rank equipment is enabled', async () => {
    setAutoRankEquipment(true)
    const { result } = renderHook(() => useTeamOptRun('team_auto'))
    await act(async () => {
      await result.current.run()
    })

    expect(capturedJobs).toHaveLength(1)
    expect(capturedJobs[0].job['ranking']).toBe(true)
    await waitFor(() => {
      expect(result.current.state.type).toBe('done')
      if (result.current.state.type === 'done') {
        expect(result.current.state.optionsRunning).toBeUndefined()
        expect(result.current.state.result.rankingsComplete).toBe(true)
        expect(result.current.state.result.rankedMembers).toEqual([
          'Furina',
          'Yelan',
        ])
      }
    })
  })

  const doneOf = (hook: { current: ReturnType<typeof useTeamOptRun> }) => {
    const { state } = hook.current
    if (state.type !== 'done') throw new Error(`the run is ${state.type}`)
    return state
  }
  const adopt = async (
    hook: { current: ReturnType<typeof useTeamOptRun> },
    result = sampleResult()
  ) => {
    let undo = () => {}
    await act(async () => {
      undo = hook.current.adopt({ result, seconds: 3 })
    })
    return undo
  }
  const later = () => {
    let release = () => {}
    hold = new Promise((resolve) => {
      release = resolve
    })
    return release
  }

  it('ranks the equipment of builds found elsewhere', async () => {
    setAutoRankEquipment(true)
    const { result } = renderHook(() => useTeamOptRun('team_used'))
    await adopt(result)
    await waitFor(() => expect(capturedJobs).toHaveLength(1))
    expect(capturedJobs[0].job['rankFrom']).toMatchObject({
      weapons: { Furina: 'w1', Yelan: 'w2' },
      optimized: ['Furina', 'Yelan'],
    })
    await waitFor(() =>
      expect(doneOf(result).result.rankingsComplete).toBe(true)
    )
    expect(doneOf(result).optionsRunning).toBeUndefined()
    expect(savedRuns['team_used']).toMatchObject({
      result: { rankedMembers: ['Furina', 'Yelan'] },
    })
  })

  it('leaves builds found elsewhere unranked when it is off, or nothing is left to rank', async () => {
    const { result } = renderHook(() => useTeamOptRun('team_used_off'))
    await adopt(result)
    setAutoRankEquipment(true)
    await adopt(result, { ...sampleResult(), rankingsComplete: true })
    await adopt(result, { ...sampleResult(), optimized: [] })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60))
    })
    expect(capturedJobs).toHaveLength(0)
    expect(doneOf(result).optionsRunning).toBeUndefined()
  })

  it('stops ranking on Undo, and goes on with the ranking it had stopped', async () => {
    setAutoRankEquipment(true)
    const { result } = renderHook(() => useTeamOptRun('team_undo'))
    const releaseFirst = later()
    await adopt(result, {
      ...sampleResult(),
      weapons: { Furina: 'first', Yelan: 'w2' },
    })
    await waitFor(() => expect(capturedJobs).toHaveLength(1))
    const undo = await adopt(result)
    await waitFor(() => expect(capturedJobs).toHaveLength(2))
    expect(capturedJobs[0].stop).toHaveBeenCalled()
    await act(async () => undo())
    expect(capturedJobs[1].stop).toHaveBeenCalled()
    expect(doneOf(result).result.weapons['Furina']).toBe('first')
    await waitFor(() => expect(capturedJobs).toHaveLength(3))
    expect(capturedJobs[2].job['rankFrom']).toMatchObject({
      weapons: { Furina: 'first' },
    })
    releaseFirst()
    await waitFor(() =>
      expect(doneOf(result).result.rankingsComplete).toBe(true)
    )
    expect(doneOf(result).result.weapons['Furina']).toBe('first')
  })

  it('holds the databases while it ranks: until that is done, or its page is left', async () => {
    setAutoRankEquipment(true)
    const { result, unmount } = renderHook(() => useTeamOptRun('team_held'))
    expect(isAppBusy()).toBe(false)
    const release = later()
    await adopt(result)
    expect(isAppBusy()).toBe(true)
    release()
    await waitFor(() =>
      expect(doneOf(result).result.rankingsComplete).toBe(true)
    )
    expect(isAppBusy()).toBe(false)

    later()
    await adopt(result)
    expect(isAppBusy()).toBe(true)
    unmount()
    expect(isAppBusy()).toBe(false)
  })

  it('takes the switch as it is when a run finds its builds', async () => {
    const { result } = renderHook(() => useTeamOptRun('team_switch'))
    let release = later()
    let running = Promise.resolve()
    act(() => {
      running = result.current.run()
    })
    await waitFor(() => expect(capturedJobs).toHaveLength(1))
    setAutoRankEquipment(true)
    await act(async () => {
      release()
      await running
    })
    expect(capturedJobs).toHaveLength(2)
    expect(capturedJobs[1].job['rankFrom']).toBeTruthy()
    await waitFor(() =>
      expect(doneOf(result).result.rankingsComplete).toBe(true)
    )

    release = later()
    act(() => {
      running = result.current.run()
    })
    await waitFor(() => expect(capturedJobs).toHaveLength(3))
    expect(capturedJobs[2].job['ranking']).toBe(true)
    setAutoRankEquipment(false)
    await act(async () => {
      release()
      await running
    })
    expect(capturedJobs).toHaveLength(3)
    expect(capturedJobs[2].stop).toHaveBeenCalled()
    await waitFor(() => expect(result.current.state.type).toBe('done'))
    expect(doneOf(result).optionsRunning).toBeUndefined()
    expect(doneOf(result).result.rankedMembers).toBeUndefined()
  })
})
