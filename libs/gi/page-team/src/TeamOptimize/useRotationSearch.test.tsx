// @vitest-environment jsdom
import type { RotationTimingSettings } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { forgetSearches, searchMemory } from './rotationSearchMemory'
import type { RotationSearchRun } from './rotationSearchRun'
import type { SearchView } from './rotationSearchView'
import { replayTeam } from './tests/replayTeam'
import { rememberSearch, useRotationSearch } from './useRotationSearch'

/** The searches started: each ends at once, with nothing found */
const runs = vi.hoisted((): RotationSearchRun[] => [])
vi.mock('./rotationSearchRun', () => ({
  NoFirstBuilds: class extends Error {},
  runRotationSearch: async (run: RotationSearchRun) => {
    runs.push(run)
    return { ended: 'time', found: [], played: 0 }
  },
}))
const held = vi.hoisted(() => () => ({
  release: () => undefined,
  threads: () => 1,
}))
vi.mock(
  '@genshin-optimizer/engine/optimizers/rotation',
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    rotationSearchPool: held,
    climbThread: held,
  })
)
vi.mock('@genshin-optimizer/engine/optimizers/kqm', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  kqmRunner: held,
}))

afterEach(() => {
  runs.length = 0
  forgetSearches()
})

const first6: RotationTimingSettings = { edits: {}, rotations: 6 }

/** The search of a KQM tab whose rotation has this first one written, and is counted so */
function open(
  timing: RotationTimingSettings,
  opener = '',
  keys: CharacterKey[] = ['Furina', 'Neuvillette'],
  text = 'Furina E Q -> Neuvillette Q E CA'
) {
  const { database, teamId } = replayTeam(keys, '')
  const names = keys.map((characterKey) => ({
    characterKey,
    name: characterKey,
  }))
  const onTiming = vi.fn()
  const { result } = renderHook(
    () =>
      useRotationSearch({
        tab: 'kqm',
        teamId,
        text,
        names,
        teamOpt: initTeamOpt(),
        savedOverride: { opener, timing, frameData: {} },
        onTiming,
      }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <DatabaseContext.Provider value={{ database } as never}>
          {children}
        </DatabaseContext.Provider>
      ),
    }
  )
  return {
    onTiming,
    search: () => result.current,
    pick: (main: CharacterKey) => act(() => result.current.setMain(main)),
    count: (isCounted: boolean) =>
      act(() => result.current.setCounted(isCounted)),
    /** What a search started now is given */
    start: async () => {
      await act(async () => result.current.start())
      return runs[runs.length - 1]!
    },
  }
}

describe('whether a search counts the first rotations it finds', () => {
  it('counts them from the start, where the tab has none of its own', async () => {
    const { search, start } = open(first6)
    expect(search().settings.counted).toBe(true)
    expect((await start()).start).toMatchObject({
      counted: true,
      fromStart: true,
    })
  })

  it('never at the steady pace', async () => {
    const { search, start } = open({ edits: {}, countOpener: true }, 'Furina E')
    expect(search().settings.counted).toBe(false)
    expect((await start()).start).toMatchObject({
      counted: false,
      fromStart: false,
    })
  })

  it.each([false, true])('as the tab’s own is: %s', async (isCounted) => {
    const timing = isCounted ? { ...first6, countOpener: true } : first6
    const { search, start } = open(timing, 'Furina E')
    expect(search().settings.counted).toBe(isCounted)
    const run = await start()
    expect(run.start.counted).toBe(isCounted)
    expect(run.written?.opener).toEqual({
      text: 'Furina E',
      counted: isCounted,
    })
  })

  it('is the search’s own choice where the tab has none: the tab is left as it is', async () => {
    const { search, count, start, onTiming } = open(first6)
    count(false)
    expect(search().settings).toMatchObject({ timing: first6, counted: false })
    expect((await start()).start.counted).toBe(false)
    expect(onTiming).not.toHaveBeenCalled()
  })

  it('changes the tab’s own where there is one', () => {
    const { count, onTiming } = open(first6, 'Furina E')
    count(true)
    expect(onTiming).toHaveBeenCalledWith({ ...first6, countOpener: true })
  })

  it('says that what it found is from before the choice changed', async () => {
    const { search, count, start } = open(first6)
    await start()
    expect(search().stale).toBeUndefined()
    count(false)
    expect(search().stale).toBe('settings')
    count(true)
    expect(search().stale).toBeUndefined()
  })
})

describe('whether a search offers to change the rotation written', () => {
  const wait = 'Anastasya E Q N1 -> YumemizukiMizuki N1 E W8.3'
  const team: CharacterKey[] = ['Anastasya', 'YumemizukiMizuki']

  it('does for the main DPS it is written for', () => {
    const { search, pick } = open(first6)
    expect(search().settings).toMatchObject({
      main: 'Neuvillette',
      canKeep: true,
    })
    pick('Furina')
    expect(search().settings).toMatchObject({ main: 'Furina', canKeep: false })
  })

  it('does for one that waits in its Skill while it attacks', () => {
    const { search, pick } = open(first6, '', team, wait)
    expect(search().settings).toMatchObject({
      main: 'YumemizukiMizuki',
      canKeep: true,
    })
    pick('Anastasya')
    expect(search().settings).toMatchObject({
      main: 'Anastasya',
      canKeep: false,
    })
  })
})

it('the last few searches keep the builds they found, others only the rotations', () => {
  const { database, teamId } = replayTeam(['Furina', 'Neuvillette'], '')
  const ids = Array.from({ length: 5 }, () => database.teams.duplicate(teamId))
  const row = { text: 'Furina E', dps: 1, time: 20, play: {}, run: {} }
  for (const id of ids)
    rememberSearch(database, {
      teamId: id,
      text: '',
      saved: { opener: '', timing: first6, frameData: {} },
      main: 'Neuvillette',
      counted: false,
      run: { start: 0 },
      outcome: {
        found: [row, row],
        yours: row,
        played: 9,
        ended: 'time',
      } as never,
    })
  const views = ids.map(
    (id) => searchMemory<{ view: SearchView }>('kqm', id).values.view!
  )
  for (const { found, yours, played } of views) {
    expect(found.map((r) => r.text)).toEqual([row.text, row.text])
    expect(yours?.dps).toBe(1)
    expect(played).toBe(9)
  }
  const hasBuilds = views.map(
    ({ found, yours }) => !!yours?.run && found.every((r) => r.run)
  )
  expect(hasBuilds).toEqual([false, false, true, true, true])
})
