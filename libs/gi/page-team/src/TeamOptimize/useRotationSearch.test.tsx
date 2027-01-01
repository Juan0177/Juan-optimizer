// @vitest-environment jsdom

import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import { fightStart } from '@genshin-optimizer/engine/optimizers/rotation'
import type { RotationTimingSettings } from '@genshin-optimizer/engine/sim'
import { tabStartsWithoutEnergy } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { defaultTeamOptKqm, initTeamOpt } from '@genshin-optimizer/gi/db'
import { DatabaseContext, useTeam } from '@genshin-optimizer/gi/db-ui'
import type {
  RotationSearchStart,
  SearchView,
} from '@genshin-optimizer/gi/rotation-search'
import { followAppBusy, isAppBusy } from '@genshin-optimizer/gi/ui'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { scopedEnemyTeam } from '../Enemy/enemyScope'
import { setTeamGameMode } from '../Enemy/gameMode'
import { forgetSearches, searchMemory } from './rotationSearchMemory'
import {
  rotationIdOf,
  saveRotationTiming,
  useRotationSettings,
} from './rotationStore'
import { chooseForSearches, readChoicesAgain } from './searchChoices'
import { replayTeam } from './tests/replayTeam'
import { rememberSearch, useRotationSearch } from './useRotationSearch'

/** What each search is started with: it ends at once, with the rotations of `finds` */
const runs = vi.hoisted((): RotationSearchStart[] => [])
const finds = vi.hoisted((): string[] => [])
vi.mock('@genshin-optimizer/gi/rotation-search', async (original) => ({
  ...(await original<object>()),
  startRotationSearch: async (search: RotationSearchStart) => {
    runs.push(search)
    return { ended: 'time', found: finds.map((text) => ({ text })), played: 0 }
  },
}))

/** How the fight begins that a search plays its rotations in */
const fightOf = ({
  database,
  teamId,
  tab,
  teamOpt,
  saved,
}: RotationSearchStart) =>
  fightStart(
    saved.timing,
    tabStartsWithoutEnergy(database, teamId, tab === 'kqm', teamOpt)
  )

afterEach(() => {
  runs.length = 0
  finds.length = 0
  forgetSearches()
  localStorage.clear()
  readChoicesAgain()
})

const first6: RotationTimingSettings = { edits: {}, rotations: 6 }

const namesOf = (keys: CharacterKey[]) =>
  keys.map((characterKey) => ({ characterKey, name: characterKey }))

/** The search of a KQM tab whose rotation has this first one written, and is counted so */
function open(
  timing: RotationTimingSettings,
  opener = '',
  keys: CharacterKey[] = ['Furina', 'Neuvillette'],
  text = 'Furina E Q -> Neuvillette Q E CA',
  teamOpt = initTeamOpt()
) {
  const { database, teamId } = replayTeam(keys, '')
  const onTiming = vi.fn()
  const { result, rerender } = renderHook(
    ({ text, names }) =>
      useRotationSearch({
        tab: 'kqm',
        teamId,
        text,
        names,
        teamOpt,
        savedOverride: { opener, timing, frameData: {} },
        onTiming,
      }),
    {
      initialProps: { text, names: namesOf(keys) },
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
    /** Another rotation, for the same team or another */
    write: (text: string, team = keys) =>
      rerender({ text, names: namesOf(team) }),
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

it('a search holds the databases until it has ended', async () => {
  const { start } = open(first6)
  const held: boolean[] = []
  const stop = followAppBusy(() => held.push(isAppBusy()))
  await start()
  stop()
  expect(held).toEqual([true, false])
})

describe('whether a search counts the first rotations it finds', () => {
  it('counts them from the start, where the tab has none of its own', async () => {
    const { search, start } = open(first6)
    expect(search().settings.counted).toBe(true)
    expect(fightOf(await start())).toMatchObject({
      counted: true,
      fromStart: true,
    })
  })

  it('never at the steady pace', async () => {
    const { search, start } = open({ edits: {}, countOpener: true }, 'Furina E')
    expect(search().settings.counted).toBe(false)
    expect(fightOf(await start())).toMatchObject({
      counted: false,
      fromStart: false,
    })
  })

  it.each([false, true])('as the tab’s own is: %s', async (isCounted) => {
    const timing = isCounted ? { ...first6, countOpener: true } : first6
    const { search, start } = open(timing, 'Furina E')
    expect(search().settings.counted).toBe(isCounted)
    const run = await start()
    expect(fightOf(run).counted).toBe(isCounted)
    expect(run).toMatchObject({
      counted: isCounted,
      saved: { opener: 'Furina E' },
    })
  })

  it('is the search’s own choice where the tab has none: the tab is left as it is', async () => {
    const { search, count, start, onTiming } = open(first6)
    count(false)
    expect(search().settings).toMatchObject({ timing: first6, counted: false })
    expect(fightOf(await start()).counted).toBe(false)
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

describe('the main DPS of what a search found', () => {
  const keys: CharacterKey[] = ['Furina', 'Neuvillette']
  /** Neuvillette's, though Furina attacks more often in it */
  const his = 'Neuvillette E hCA -> Furina E N1 D N1 Q'

  it('says whose they are once another one is picked', async () => {
    finds.push(his)
    const { search, pick, start } = open(first6)
    pick('Furina')
    expect(search().otherMain).toBeUndefined()
    expect((await start()).main).toBe('Furina')
    expect(search().otherMain).toBeUndefined()
    pick('Neuvillette')
    expect(search().otherMain).toEqual({ before: 'Furina', now: 'Neuvillette' })
    await start()
    expect(search().otherMain).toBeUndefined()
  })

  it('says nothing where it found nothing', async () => {
    const { search, pick, start } = open(first6)
    await start()
    pick('Furina')
    expect(search().otherMain).toBeUndefined()
  })

  it('stays the main DPS once one of them is used, until another is written', async () => {
    finds.push(his)
    const { search, write, start } = open(first6, '', keys, 'Neuvillette E hCA')
    expect((await start()).main).toBe('Neuvillette')
    write(his)
    expect(search().settings.main).toBe('Neuvillette')
    expect(search().otherMain).toBeUndefined()
    write('Neuvillette E -> Furina E N1 D N1 Q')
    expect(search().settings.main).toBe('Furina')
    expect(search().otherMain).toEqual({ before: 'Neuvillette', now: 'Furina' })
  })

  it.each([
    'found',
    'picked',
  ])('is someone of the team once the %s one has left it', async (way) => {
    finds.push(his)
    const { search, pick, write, start } = open(first6, '', keys, his)
    if (way === 'picked') pick('Neuvillette')
    else write('Neuvillette E hCA')
    expect((await start()).main).toBe('Neuvillette')
    write(his, ['Furina', 'HuTao'])
    expect(search().settings.main).toBe('Furina')
    expect(search().otherMain).toBeUndefined()
    expect((await start()).main).toBe('Furina')
  })
})

describe('what a search is set to, for a team nobody chose anything for', () => {
  const text = 'Furina E Q -> Neuvillette Q E CA'
  const last = {
    mode: 'stygian',
    isFull: false,
    rotations: 4,
    skill: 'casual',
    isCounted: false,
  } as const

  /** The search of a saved team's tab, which follows what is saved */
  function openSaved(
    tab: 'team' | 'kqm' = 'team',
    from?: ReturnType<typeof replayTeam>
  ) {
    const keys: CharacterKey[] = ['Furina', 'Neuvillette']
    const { database, teamId } = from ?? replayTeam(keys, '')
    const names = namesOf(keys)
    const rid = rotationIdOf(teamId, tab === 'kqm')
    const { result, unmount } = renderHook(
      () => {
        const teamOpt = useTeam(teamId)?.teamOpt ?? initTeamOpt()
        const { timing } = useRotationSettings(rid)
        const search = useRotationSearch({
          tab,
          teamId,
          text,
          names,
          teamOpt,
          onTiming: (next) => saveRotationTiming(database, rid, next),
        })
        return { search, timing }
      },
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <DatabaseContext.Provider value={{ database } as never}>
            {children}
          </DatabaseContext.Provider>
        ),
      }
    )
    return {
      saved: { database, teamId },
      unmount,
      settings: () => result.current.search.settings,
      set: (change: (search: typeof result.current.search) => void) =>
        act(() => change(result.current.search)),
      /** What the team has saved of them */
      has: () => {
        const team = database.teams.get(teamId)!
        const { fightSettings, teamOpt } = scopedEnemyTeam(team, tab)
        const host = tab === 'kqm' ? teamOpt?.kqm : teamOpt
        return {
          particles: host?.energyCalculator?.enemyParticles,
          fullEnergy: fightSettings?.fullEnergy,
          timing: result.current.timing,
        }
      },
      start: async () => {
        await act(async () => result.current.search.start())
        return runs[runs.length - 1]!
      },
    }
  }

  it.each([
    'team',
    'kqm',
  ] as const)('is what the last one was; its team takes it over with its search only (%s)', async (tab) => {
    chooseForSearches({ ...last, budget: 900, length: 30 })
    const { settings, has, start } = openSaved(tab)
    expect(settings()).toMatchObject({
      mode: 'stygian',
      isFull: false,
      timing: { rotations: 4, playerSkill: 'casual' },
      counted: false,
      budget: 900,
      length: 30,
    })
    expect(has()).toEqual({
      particles: undefined,
      fullEnergy: undefined,
      timing: { edits: {} },
    })
    const run = await start()
    expect(runs).toHaveLength(1)
    expect(run).toMatchObject({ seconds: 900, longest: 30 })
    expect(fightOf(run)).toMatchObject({ zeroEnergy: true, counted: false })
    expect(has()).toEqual({
      particles: 0,
      fullEnergy: false,
      timing: { edits: {}, rotations: 4, playerSkill: 'casual' },
    })
  })

  it('stays as it was searched with, whatever others are set to later', async () => {
    const { settings, start, unmount, saved } = openSaved()
    await start()
    unmount()
    chooseForSearches({ ...last, length: 20 })
    expect(settings()).toMatchObject({ mode: 'abyss', isFull: true })
    const again = openSaved('team', saved)
    expect(again.settings()).toMatchObject({
      mode: 'abyss',
      isFull: true,
      timing: { edits: {} },
      length: 20,
    })
  })

  it('is its own where the usual one was picked for it', () => {
    chooseForSearches(last)
    const { settings, set, saved, unmount } = openSaved()
    set((search) => search.setTiming({ edits: {}, playerSkill: 'casual' }))
    expect(settings().timing).toEqual({ edits: {}, playerSkill: 'casual' })
    unmount()
    chooseForSearches({ rotations: 6 })
    expect(openSaved('team', saved).settings().timing.rotations).toBe(undefined)
    // (and the next team's search starts from what was picked)
    chooseForSearches({ rotations: 0 })
    expect(openSaved().settings().timing).toEqual({
      edits: {},
      playerSkill: 'casual',
    })
  })

  it('is remembered from a search, not only from what was picked', async () => {
    const first = openSaved()
    act(() =>
      saveRotationTiming(first.saved.database, first.saved.teamId, {
        edits: {},
        rotations: 2,
        playerSkill: 'normal',
      })
    )
    await first.start()
    expect(openSaved().settings().timing).toMatchObject({
      rotations: 2,
      playerSkill: 'normal',
    })
  })

  it('leaves particles typed into the ER calculator alone', () => {
    chooseForSearches({ mode: 'stygian' })
    const { settings, saved } = openSaved()
    act(() => {
      setTeamGameMode(saved.database, saved.teamId, false, 'abyss')
      saved.database.teams.set(saved.teamId, (team) => {
        team.teamOpt!.energyCalculator!.enemyParticles = 14
      })
    })
    expect(settings().mode).toBe('abyss')
  })

  it('counts a first rotation written apart as the last one did', async () => {
    chooseForSearches({ rotations: 3, isCounted: true })
    const { search, onTiming } = open({ edits: {} }, 'Furina E')
    expect(search().settings).toMatchObject({
      timing: { rotations: 3, countOpener: true },
      counted: true,
    })
    await act(async () => search().start())
    expect(onTiming).toHaveBeenCalledWith({
      edits: {},
      rotations: 3,
      countOpener: true,
    })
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

describe('how often members use their Bursts in what a search finds', () => {
  it('is as it is set, for any rotation', async () => {
    const { search, start } = open(first6)
    expect((await start()).bursts).toBeUndefined()
    act(() => search().setBursts({ Furina: 'other' }))
    expect(search().settings.bursts).toEqual({ Furina: 'other' })
    expect((await start()).bursts).toEqual({ Furina: 'other' })
    expect(search().searched?.bursts).toEqual({ Furina: 'other' })
    act(() => search().setScope('yours'))
    expect((await start()).bursts).toBeUndefined()
  })

  it('leaves those set by hand on the ER calculator as they are there', async () => {
    const teamOpt = initTeamOpt()
    const calculator = defaultEnergyCalculator(['Furina', 'Neuvillette'])
    calculator.members.Furina = {
      ...calculator.members.Furina!,
      burstEvery: 2,
      edited: ['burstEvery'],
    }
    teamOpt.kqm = {
      ...defaultTeamOptKqm,
      energySource: 'calculator',
      energyCalculator: calculator,
    }
    const { search, start } = open(first6, '', undefined, undefined, teamOpt)
    act(() => search().setBursts({ Furina: 'every', Neuvillette: 'every' }))
    expect(search().settings).toMatchObject({
      bursts: { Neuvillette: 'every' },
      fixedBursts: { Furina: 2 },
    })
    expect((await start()).bursts).toEqual({ Neuvillette: 'every' })
  })
})
