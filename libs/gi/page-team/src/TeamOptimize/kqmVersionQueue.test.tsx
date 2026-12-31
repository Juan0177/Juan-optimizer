/**
 * The queue of a family's searches and runs: in what order, from which rotation each search starts,
 * and what Stop, a team taken out, Undo and a reload leave
 */

import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { RotationPlayed } from '@genshin-optimizer/gi/rotation-search'
import { NoFirstBuilds } from '@genshin-optimizer/gi/rotation-search'
import { isAppBusy, showUndoToast } from '@genshin-optimizer/gi/ui'
import { renderHook } from '@testing-library/react'
import type { i18n } from 'i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VersionJob } from './kqmVersionQueue'
import {
  dropVersionJobs,
  forgetInterruptedJobs,
  interruptedVersionJobs,
  queueVersionJobs,
  searchedFor,
  searchesSeconds,
  stopVersionJobs,
  undoFoundRotation,
  useVersionSearch,
  useVersionWork,
  versionStage,
  versionTime,
} from './kqmVersionQueue'
import { startVersionRun } from './kqmVersionRun'
import type { VersionFound } from './kqmVersionSearch'
import {
  countFoundFirst,
  searchVersionRotation,
  tryVersionRotation,
} from './kqmVersionSearch'
import { createVersion } from './kqmVersions'
import { kqmRotationId, setWrittenRotation } from './rotationStore'
import { cancelKqmRun, kqmRunEnd, kqmSummaryFresh } from './useKqmRun'

vi.mock('./kqmVersionRun', () => ({ startVersionRun: vi.fn(async () => {}) }))
vi.mock('./kqmVersionSearch', () => ({
  countFoundFirst: vi.fn(() => false),
  searchVersionRotation: vi.fn(),
  tryVersionRotation: vi.fn(async () => undefined),
}))
vi.mock('./useKqmRun', async (original) => ({
  ...(await original<typeof import('./useKqmRun')>()),
  cancelKqmRun: vi.fn(),
  kqmRunEnd: vi.fn(async () => {}),
  kqmSummaryFresh: vi.fn(() => false),
}))
vi.mock('@genshin-optimizer/gi/ui', async (original) => ({
  ...(await original<typeof import('@genshin-optimizer/gi/ui')>()),
  showUndoToast: vi.fn(),
}))

const MEMBERS: CharacterKey[] = ['Mavuika', 'Bennett', 'Citlali', 'Rosaria']
const names = {
  i18n: {
    t: (key: string, options?: { defaultValue?: string } & object) =>
      options?.defaultValue
        ? options.defaultValue.replace(
            /{{(\w+)}}/g,
            (_, k: string) =>
              `${(options as Record<string, string | number>)[k] ?? ''}`
          )
        : (key.split(':').pop() ?? key),
  } as unknown as i18n,
  gender: 'F' as const,
}

/** An original with a C1 and a C2 variant of its members, and one with a member swapped */
function family() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const root = database.teams.new({
    name: 'Melt',
    loadoutData: MEMBERS.map((k) => ({
      teamCharId: database.teamChars.new(k),
    })) as LoadoutDatum[],
  })
  setWrittenRotation(database, kqmRotationId(root), {
    text: 'Mavuika E Q',
    opener: '',
  })
  const variant = (
    swaps: { from: CharacterKey; to: CharacterKey }[],
    cons: Partial<Record<CharacterKey, number>>
  ) => createVersion(database, root, swaps, names, undefined, cons)
  return {
    database,
    root,
    c1: variant([], { Mavuika: 1 }),
    c2: variant([], { Mavuika: 2 }),
    swapped: variant([{ from: 'Rosaria', to: 'Xilonen' }], {}),
  }
}
type Family = ReturnType<typeof family>

type Search = {
  id: string
  options: Parameters<typeof searchVersionRotation>[2]
  end: (found?: VersionFound) => void
  fail: (error: Error) => void
}
let searches: Search[] = []
const search = { seconds: 60 }
const nextSearch = async (n: number) => {
  await vi.waitFor(() => expect(searches).toHaveLength(n))
  return searches[n - 1]
}

/** A rotation found, written into the version as the search does; `undo` as it was before */
function found({ database }: Family, id: string, text: string, isNew = true) {
  const rid = kqmRotationId(id)
  const before = database.teams.get(id)?.rotationDocuments?.kqm?.Text ?? ''
  setWrittenRotation(database, rid, { text, opener: '' })
  const rotation: RotationPlayed = {
    text,
    opener: { text: '', counted: false },
  }
  return {
    rotation,
    isNew,
    hasRun: true,
    undo: vi.fn(() =>
      setWrittenRotation(database, rid, { text: before, opener: '' })
    ),
  }
}
const textOf = ({ database }: Family, id: string) =>
  database.teams.get(id)?.rotationDocuments?.kqm?.Text
const start = ({ database }: Family, jobs: VersionJob[]) =>
  queueVersionJobs({ database, ...names }, jobs)
const work = () => {
  const { result, unmount } = renderHook(useVersionWork)
  const now = result.current
  unmount()
  return now
}
const isIdle = () => vi.waitFor(() => expect(work().jobs).toHaveLength(0))

beforeEach(() => {
  searches = []
  vi.mocked(searchVersionRotation).mockImplementation(
    (_site, id, options) =>
      new Promise((end, fail) => searches.push({ id, options, end, fail }))
  )
})
afterEach(async () => {
  stopVersionJobs()
  stopVersionJobs()
  for (const { end } of searches) end()
  await isIdle()
  vi.clearAllMocks()
  sessionStorage.clear()
})

describe('the queue of a family’s searches', () => {
  it('looks for the teams of the same members one after another, each from the best rotation so far, and tries the last one with the others', async () => {
    const f = family()
    start(
      f,
      [f.c1, f.swapped, f.c2].map((id) => ({ id, search }))
    )
    const first = await nextSearch(1)
    expect(first.id).toBe(f.c1)
    expect(first.options.seed).toBeUndefined()
    const a = found(f, f.c1, 'Mavuika Q E')
    first.end(a)

    const second = await nextSearch(2)
    expect(second.id).toBe(f.c2)
    expect(second.options.seed).toBe(a.rotation)
    const b = found(f, f.c2, 'Mavuika Q E 2[N1C]')
    second.end(b)

    // (another line-up starts from its own)
    const third = await nextSearch(3)
    expect(third.id).toBe(f.swapped)
    expect(third.options.seed).toBeUndefined()
    expect(work().jobs.map((j) => [j.id, !!j.tries])).toEqual([
      [f.swapped, false],
      [f.c1, true],
    ])
    third.end(found(f, f.swapped, 'Mavuika E Q', false))
    await isIdle()
    expect(vi.mocked(tryVersionRotation).mock.calls).toEqual([
      [expect.anything(), f.c1, b.rotation, expect.anything()],
    ])
    expect(searchedFor(f.database, f.c1)).toBe('found')
    expect(searchedFor(f.database, f.swapped)).toBe('kept')

    // one message for both, whose Undo puts both back
    expect(showUndoToast).toHaveBeenCalledTimes(1)
    const { message, undo } = vi.mocked(showUndoToast).mock.calls[0][0]
    expect(message).toBe('Rotations found for 2 teams')
    undo()
    expect(textOf(f, f.c1)).toBe('Mavuika E Q')
    expect(textOf(f, f.c2)).toBe('Mavuika E Q')
    expect(searchedFor(f.database, f.c1)).toBeUndefined()
  })

  it('runs a team whose rotation can’t be looked for or whose settings changed meanwhile', async () => {
    const f = family()
    start(f, [
      { id: f.c1, search },
      { id: f.swapped, search },
    ])
    ;(await nextSearch(1)).fail(
      new NoFirstBuilds({ type: 'noWeapons' } as never)
    )
    const second = await nextSearch(2)
    expect(vi.mocked(startVersionRun).mock.calls.map((c) => c[3])).toEqual([
      f.c1,
    ])
    second.end({ ...found(f, f.swapped, 'Mavuika Q'), hasRun: false })
    await isIdle()
    expect(vi.mocked(startVersionRun).mock.calls.map((c) => c[3])).toEqual([
      f.c1,
      f.swapped,
    ])
  })

  it('runs the teams again whose first rotation the search made count', async () => {
    const f = family()
    vi.mocked(kqmSummaryFresh).mockImplementation((_d, id) => id !== f.c2)
    vi.mocked(countFoundFirst).mockReturnValueOnce(true)
    start(f, [{ id: f.c1, search }])
    ;(await nextSearch(1)).end(found(f, f.c1, 'Mavuika Q'))
    await isIdle()
    // (those with a run that held; not the one searched, nor the one out of date before)
    expect(vi.mocked(startVersionRun).mock.calls.map((c) => c[3])).toEqual([
      f.root,
      f.swapped,
    ])
    vi.mocked(kqmSummaryFresh).mockImplementation(() => false)
  })

  it('holds the databases until all of it is through', async () => {
    const f = family()
    let endRun = () => {}
    vi.mocked(startVersionRun).mockImplementationOnce(
      () =>
        new Promise((end) => {
          endRun = end
        })
    )
    start(f, [{ id: f.c1, search }, { id: f.swapped }])
    expect(isAppBusy()).toBe(true)
    ;(await nextSearch(1)).end(found(f, f.c1, 'Mavuika Q'))
    await vi.waitFor(() => expect(startVersionRun).toHaveBeenCalledTimes(1))
    expect(isAppBusy()).toBe(true)
    endRun()
    await isIdle()
    await vi.waitFor(() => expect(isAppBusy()).toBe(false))
  })

  it('Stop ends with the best so far, and at once when pressed again', async () => {
    const f = family()
    start(
      f,
      [f.c1, f.c2, f.swapped].map((id) => ({ id, search }))
    )
    const first = await nextSearch(1)
    first.options.onView({ phase: 'search', began: Date.now(), dps: 1000 })
    stopVersionJobs()
    expect(first.options.token).toEqual({ stopped: true, cancelled: false })
    expect(work()).toMatchObject({ isStopping: true, jobs: [{ id: f.c1 }] })
    stopVersionJobs()
    expect(first.options.token.cancelled).toBe(true)
    expect(cancelKqmRun).toHaveBeenCalledWith(f.database, f.c1)
    first.end()
    await isIdle()
    expect(searches).toHaveLength(1)
    // (a cancelled one is not run either)
    expect(startVersionRun).not.toHaveBeenCalled()
    expect(showUndoToast).not.toHaveBeenCalled()
  })

  it('Stop in a search’s last builds keeps what it found, one team’s only that one’s', async () => {
    const f = family()
    start(
      f,
      [f.c1, f.c2, f.swapped].map((id) => ({ id, search }))
    )
    const first = await nextSearch(1)
    // (nothing found yet: at once)
    first.options.onView({ phase: 'firstBuilds' })
    stopVersionJobs([f.c1])
    expect(first.options.token.cancelled).toBe(true)
    first.end()

    const second = await nextSearch(2)
    second.options.onView({ phase: 'finishing', began: Date.now(), dps: 1000 })
    stopVersionJobs([f.c2])
    expect(second.options.token).toEqual({ stopped: true, cancelled: false })
    expect(work()).toMatchObject({
      isStopping: false,
      jobs: [{ id: f.c2 }, { id: f.swapped }],
    })
    second.end(found(f, f.c2, 'Mavuika Q'))

    const third = await nextSearch(3)
    expect(searchedFor(f.database, f.c2)).toBe('found')
    third.options.onView({ phase: 'finishing', began: Date.now(), dps: 1000 })
    stopVersionJobs([f.swapped])
    expect(third.options.token).toEqual({ stopped: true, cancelled: false })
    expect(work().isStopping).toBe(true)
    third.end(found(f, f.swapped, 'Mavuika Q E'))
    await isIdle()
    expect(cancelKqmRun).toHaveBeenCalledTimes(1)
    expect(searchedFor(f.database, f.swapped)).toBe('found')
  })

  it('Stop during the run after the last search: that is all, nothing is tried with the others', async () => {
    const f = family()
    start(f, [
      { id: f.c1, search },
      { id: f.c2, search },
    ])
    ;(await nextSearch(1)).end(found(f, f.c1, 'Mavuika Q'))
    let endRun = () => {}
    vi.mocked(startVersionRun).mockImplementationOnce(
      () =>
        new Promise((end) => {
          endRun = end
        })
    )
    const last = await nextSearch(2)
    last.end({ ...found(f, f.c2, 'Mavuika E'), hasRun: false })
    await vi.waitFor(() => expect(startVersionRun).toHaveBeenCalledTimes(1))
    stopVersionJobs()
    endRun()
    await isIdle()
    expect(cancelKqmRun).toHaveBeenCalledWith(f.database, f.c2)
    expect(tryVersionRotation).not.toHaveBeenCalled()
    expect(searchedFor(f.database, f.c2)).toBe('found')
  })

  it('a rotation found with quick builds: its run is the end of its search, and Stop leaves those', async () => {
    const f = family()
    start(f, [
      { id: f.c1, search },
      { id: f.c2, search },
    ])
    const endRuns: (() => void)[] = []
    vi.mocked(kqmRunEnd).mockImplementation(
      () => new Promise((end) => endRuns.push(end))
    )
    const first = await nextSearch(1)
    first.options.onView({ phase: 'search', began: Date.now(), dps: 1000 })
    first.end(found(f, f.c1, 'Mavuika Q'))
    await vi.waitFor(() => expect(endRuns).toHaveLength(1))
    expect(kqmRunEnd).toHaveBeenLastCalledWith(f.database, f.c1)
    const shown = () => {
      const { result, unmount } = renderHook(() => useVersionSearch(f.c1))
      unmount()
      return result.current
    }
    expect(shown()).toMatchObject({ phase: 'finishing', dps: 1000 })
    expect(searches).toHaveLength(1)

    endRuns[0]()
    await vi.waitFor(() => expect(endRuns).toHaveLength(2))
    // (shown until its team is through)
    expect(shown()).toMatchObject({ phase: 'finishing', dps: 1000 })
    endRuns[1]()
    const second = await nextSearch(2)
    expect(shown()).toBeUndefined()
    second.options.onView({ phase: 'search', began: Date.now() })
    second.end(found(f, f.c2, 'Mavuika E'))
    await vi.waitFor(() => expect(endRuns).toHaveLength(3))
    stopVersionJobs()
    expect(cancelKqmRun).toHaveBeenCalledWith(f.database, f.c2)
    vi.mocked(kqmRunEnd).mockImplementation(async () => {})
    endRuns[2]()
    await isIdle()
    expect(startVersionRun).not.toHaveBeenCalled()
    expect(tryVersionRotation).not.toHaveBeenCalled()
    expect(searchedFor(f.database, f.c2)).toBe('found')
  })

  it('a database swapped or imported meanwhile: its work is done, the other’s ends', async () => {
    const before = family()
    start(before, [{ id: before.c1, search }, { id: before.c2 }])
    const first = await nextSearch(1)
    const now = family()
    start(now, [{ id: now.swapped, search }, { id: now.root }])
    expect(first.options.token.cancelled).toBe(true)
    expect(cancelKqmRun).toHaveBeenCalledWith(before.database, before.c1)
    first.end()
    const second = await nextSearch(2)
    expect(second.id).toBe(now.swapped)
    expect(work().jobs.map((j) => j.id)).toEqual([now.swapped, now.root])
    second.end(found(now, now.swapped, 'Mavuika Q'))
    await isIdle()
    expect(
      vi.mocked(startVersionRun).mock.calls.map(([d, , , id]) => [d, id])
    ).toEqual([[now.database, now.root]])
    expect(searchedFor(now.database, now.swapped)).toBe('found')
  })

  it('a team taken out: one waiting never starts, the one under way ends, the others go on', async () => {
    const f = family()
    start(
      f,
      [f.c1, f.c2, f.swapped].map((id) => ({ id, search }))
    )
    const first = await nextSearch(1)
    dropVersionJobs([f.c2])
    expect(work().jobs.map((j) => j.id)).toEqual([f.c1, f.swapped])
    dropVersionJobs([f.c1])
    expect(first.options.token.cancelled).toBe(true)
    first.end()
    const second = await nextSearch(2)
    expect(second.id).toBe(f.swapped)
    expect(second.options.token.cancelled).toBe(false)
  })

  it('a team deleted on another page: its search ends with no run, and one waiting never starts', async () => {
    const f = family()
    start(
      f,
      [f.c1, f.c2, f.swapped].map((id) => ({ id, search }))
    )
    const first = await nextSearch(1)
    f.database.teams.set(f.c1, (team) => {
      team.name = 'Renamed'
    })
    expect(first.options.token.cancelled).toBe(false)
    f.database.teams.remove(f.c1)
    expect(first.options.token.cancelled).toBe(true)
    f.database.teams.remove(f.c2)
    first.end()
    const second = await nextSearch(2)
    expect(second.id).toBe(f.swapped)
    expect(second.options.token.cancelled).toBe(false)
    expect(startVersionRun).not.toHaveBeenCalled()
  })

  it('one that waits already is done as asked last, once', async () => {
    const f = family()
    start(f, [{ id: f.c1, search }, { id: f.c2 }])
    start(f, [{ id: f.c2, search: { seconds: 30, main: 'Mavuika' } }])
    expect(work().jobs).toHaveLength(2)
    ;(await nextSearch(1)).end()
    const second = await nextSearch(2)
    expect(second.id).toBe(f.c2)
    expect(second.options).toMatchObject({ seconds: 30, main: 'Mavuika' })
    // (a run of the one under way adds nothing)
    start(f, [{ id: f.c2 }])
    expect(work().jobs).toHaveLength(1)
  })

  it('a team changed by hand during its search: the run asked for then is done once that ends', async () => {
    const f = family()
    start(
      f,
      [f.c1, f.swapped].map((id) => ({ id, search }))
    )
    const first = await nextSearch(1)
    dropVersionJobs([f.c1])
    start(f, [{ id: f.c1 }])
    expect(work().jobs.map((j) => [j.id, !!j.search])).toEqual([
      [f.c1, true],
      [f.swapped, true],
      [f.c1, false],
    ])
    first.end()
    ;(await nextSearch(2)).end(found(f, f.swapped, 'Mavuika Q'))
    await isIdle()
    expect(vi.mocked(startVersionRun).mock.calls.map((c) => c[3])).toEqual([
      f.c1,
    ])
  })

  it('Undo after two searches goes back to the rotation before both', async () => {
    const f = family()
    for (const [i, text] of ['Mavuika Q', 'Mavuika Q N3'].entries()) {
      start(f, [{ id: f.c1, search }])
      const now = await nextSearch(i + 1)
      now.end(found(f, f.c1, text))
      await isIdle()
    }
    expect(textOf(f, f.c1)).toBe('Mavuika Q N3')
    undoFoundRotation(f.database, f.c1)
    expect(textOf(f, f.c1)).toBe('Mavuika E Q')
  })

  it('what a search found is said only while the team has that rotation', async () => {
    const f = family()
    start(f, [{ id: f.c1, search }])
    const now = await nextSearch(1)
    now.end(found(f, f.c1, 'Mavuika Q'))
    await isIdle()
    expect(searchedFor(f.database, f.c1)).toBe('found')
    setWrittenRotation(f.database, kqmRotationId(f.c1), {
      text: 'Mavuika N4',
      opener: '',
    })
    expect(searchedFor(f.database, f.c1)).toBeUndefined()
    // (nor is a rotation written since undone)
    undoFoundRotation(f.database, f.c1)
    expect(textOf(f, f.c1)).toBe('Mavuika N4')
  })

  it('what waited is kept for this tab: a page loaded again can go on with it', async () => {
    const f = family()
    start(f, [{ id: f.c1, search }, { id: f.swapped }])
    await nextSearch(1)
    // (while it works there is nothing to go on with)
    expect(interruptedVersionJobs(f.database, f.root)).toEqual([])
    const kept = sessionStorage.getItem('kqmVersionJobs:1')!
    stopVersionJobs()
    stopVersionJobs()
    searches[0].end()
    await isIdle()
    expect(interruptedVersionJobs(f.database, f.root)).toEqual([])

    sessionStorage.setItem('kqmVersionJobs:1', kept)
    expect(interruptedVersionJobs(f.database, f.root)).toEqual([
      { id: f.c1, search },
      { id: f.swapped },
    ])
    // (only its own family's, of teams there still are)
    f.database.teams.remove(f.swapped)
    expect(interruptedVersionJobs(f.database, f.root)).toHaveLength(1)
    expect(interruptedVersionJobs(f.database, 'another')).toEqual([])
    forgetInterruptedJobs(f.database)
    expect(interruptedVersionJobs(f.database, f.root)).toEqual([])
  })

  it('shows the search under way and about how long is left', async () => {
    const f = family()
    start(
      f,
      [f.c1, f.c2].map((id) => ({ id, search }))
    )
    const first = await nextSearch(1)
    first.options.onView({
      phase: 'search',
      began: Date.now() - 30_000,
      dps: 1000,
    })
    const { result, unmount } = renderHook(() => ({
      own: useVersionSearch(f.c1),
      other: useVersionSearch(f.c2),
      any: useVersionSearch(),
      work: useVersionWork(),
    }))
    const { own, other, any, work } = result.current
    unmount()
    expect(own).toMatchObject({ id: f.c1, seconds: 60, dps: 1000 })
    expect(other).toBeUndefined()
    expect(any).toBe(own)
    // (and the last one's rotation is to be tried with the first)
    const both = searchesSeconds(2, 60)
    expect(work.triesToCome).toBe(1)
    const { left, share } = versionTime(work, any)
    expect(left).toBeGreaterThan(both - 30)
    expect(left).toBeLessThan(both)
    expect(share).toBeCloseTo(30 / (left + 30), 2)
    expect(kqmRunEnd).not.toHaveBeenCalled()
  })

  it('counts searches, comparisons and runs apart, and only ever goes forward', async () => {
    const f = family()
    let last = 0
    const stage = () => {
      const now = work()
      const { share } = versionTime(now, undefined)
      expect(share).toBeGreaterThanOrEqual(last)
      last = share
      const { kind, at, total } = versionStage(now)
      return `${kind} ${at}/${total}`
    }
    let endTry = () => {}
    vi.mocked(tryVersionRotation).mockImplementation(
      () =>
        new Promise((end) => {
          endTry = () => end(undefined)
        })
    )
    start(f, [
      { id: f.c1, search },
      { id: f.swapped },
      { id: f.c2, search },
      { id: f.root, search },
    ])
    ;(await nextSearch(1)).end(found(f, f.c1, 'Mavuika Q'))
    const second = await nextSearch(2)
    expect(stage()).toBe('search 2/3')
    second.end(found(f, f.c2, 'Mavuika Q'))
    const third = await nextSearch(3)
    expect(stage()).toBe('search 3/3')
    let endRun = () => {}
    vi.mocked(startVersionRun).mockImplementationOnce(
      () =>
        new Promise((end) => {
          endRun = end
        })
    )
    third.end(found(f, f.root, 'Mavuika Q'))
    await vi.waitFor(() => expect(stage()).toBe('run 1/1'))
    endRun()
    await vi.waitFor(() => expect(stage()).toBe('tries 1/2'))
    endTry()
    await vi.waitFor(() => expect(stage()).toBe('tries 2/2'))
    endTry()
    await isIdle()
    vi.mocked(tryVersionRotation).mockImplementation(async () => undefined)
  })
})
