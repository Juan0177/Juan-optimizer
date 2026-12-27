import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { i18nStub, withMemoryLocalStorage } from './tests/replayTeam'
import { adoptKqmRun, finishKqmRun, kqmRunEnd, useKqmRun } from './useKqmRun'

interface Asked {
  atLeast?: KqmResult['builds']
  isCancelled: () => boolean
  onEarly: (result: KqmResult) => void
}
interface Run extends Asked {
  end: (result: KqmResult) => void
  fail: (error: unknown) => void
}
/** The search left out: a test ends each run */
const runs = vi.hoisted((): Run[] => [])
vi.mock('@genshin-optimizer/engine/optimizers/kqm', async (original) => ({
  ...(await original<object>()),
  runTeamKqm: ({ atLeast, isCancelled, onEarly }: Asked) =>
    new Promise((end, fail) =>
      runs.push({ atLeast, isCancelled, onEarly, end, fail })
    ),
}))

const resultOf = (total: number) => {
  const build = { weapon: { key: 'DragonsBane', refinement: 5 }, sets: {} }
  return {
    builds: { HuTao: { ...build, total }, Yelan: { ...build, total } },
    after: { total, members: {} },
    energyRecharge: {},
  } as unknown as KqmResult
}

function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const teamId = database.teams.new({
    loadoutData: (['HuTao', 'Yelan'] as const).map((key) => ({
      teamCharId: database.teamChars.new(key),
    })) as LoadoutDatum[],
    teamOpt: { ...initTeamOpt(), rotationTime: 20 },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DatabaseContext.Provider
      value={{ databases: [database], database, setDatabase: () => undefined }}
    >
      {children}
    </DatabaseContext.Provider>
  )
  const { result: tab } = renderHook(() => useKqmRun(teamId), { wrapper })
  /** A rotation's quick builds taken over, which the tab goes on from; gives back their undo */
  const take = async (quick: KqmResult) => {
    const before = runs.length
    const undo = await act(async () => {
      const undo = adoptKqmRun(database, teamId, { result: quick, seconds: 1 })
      finishKqmRun(database, 'F', i18nStub, teamId)
      return undo
    })
    await waitFor(() => expect(runs).toHaveLength(before + 1))
    return { undo, run: runs.at(-1)! }
  }
  const isFinishing = (quick: KqmResult) =>
    waitFor(() =>
      expect(tab.current.state).toMatchObject({
        type: 'running',
        isFinishing: true,
        early: { result: quick },
      })
    )
  const isDone = (result: KqmResult) =>
    waitFor(() =>
      expect(tab.current.state).toMatchObject({ type: 'done', result })
    )
  return { database, teamId, tab, take, isFinishing, isDone }
}

withMemoryLocalStorage()
afterEach(() => {
  cleanup()
  runs.length = 0
  vi.restoreAllMocks()
})

describe('a found rotation’s quick builds, used on the KQM tab', () => {
  it('are shown until the tab’s own run has better ones', async () => {
    const { tab, take, isFinishing, isDone } = setup()
    const [quick, own] = [resultOf(1000), resultOf(1010)]
    const { run } = await take(quick)
    expect(run.atLeast).toEqual(quick.builds)
    await isFinishing(quick)
    const { startTime } = tab.current.state as { startTime: number }
    // (what it has at first may deal less)
    act(() => run.onEarly(resultOf(990)))
    await isFinishing(quick)
    const better = resultOf(1005)
    act(() => run.onEarly(better))
    await isFinishing(better)
    await act(async () => run.end(own))
    await isDone(own)
    // (one run to the page: it does not scroll to its results again)
    expect(tab.current.state).toMatchObject({ startTime })
  })

  it('stay the last result where that is cancelled or fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { tab, take, isFinishing, isDone } = setup()
    const quick = resultOf(1000)
    const cancelled = await take(quick)
    await isFinishing(quick)
    act(() => tab.current.cancel())
    expect(cancelled.run.isCancelled()).toBe(true)
    await act(async () => cancelled.run.end(resultOf(1010)))
    await isDone(quick)

    const other = resultOf(1100)
    const { run } = await take(other)
    await isFinishing(other)
    await act(async () => run.fail(new Error('broken')))
    await isDone(other)
  })

  it('Undo stops that, and what it had stopped goes on again', async () => {
    const { tab, take, isFinishing, isDone } = setup()
    const [one, other] = [resultOf(1000), resultOf(1100)]
    const first = await take(one)
    const second = await take(other)
    expect(first.run.isCancelled()).toBe(true)
    await isFinishing(other)

    act(() => second.undo())
    expect(second.run.isCancelled()).toBe(true)
    await isFinishing(one)
    await waitFor(() => expect(runs).toHaveLength(3))
    expect(runs[2].atLeast).toEqual(one.builds)
    const own = resultOf(1010)
    await act(async () => runs[2].end(own))
    await isDone(own)

    act(() => first.undo())
    await waitFor(() => expect(tab.current.state.type).toBe('idle'))
  })

  it('are saved by the time their run has ended', async () => {
    const { database, teamId, take } = setup()
    const savedAtEnd = async () => {
      await kqmRunEnd(database, teamId)
      return database.teamKqmResults.getSummary(teamId)?.total
    }
    const { run } = await take(resultOf(1000))
    await act(async () => {
      const saved = savedAtEnd()
      run.end(resultOf(1010))
      expect(await saved).toBe(1010)
    })
    // (final ones: no run is left to do)
    await act(async () => {
      adoptKqmRun(database, teamId, { result: resultOf(1100), seconds: 1 })
      expect(await savedAtEnd()).toBe(1100)
    })
  })
})
