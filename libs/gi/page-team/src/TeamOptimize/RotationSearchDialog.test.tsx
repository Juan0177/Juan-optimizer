// @vitest-environment jsdom

import { allRotationEdits } from '@genshin-optimizer/engine/optimizers/rotation'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import type { FoundRotation } from '@genshin-optimizer/gi/rotation-search'
import { createTheme, ThemeProvider } from '@mui/material'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RotationSearchDialog } from './RotationSearchDialog'
import { replayTeam } from './tests/replayTeam'
import type { UsedRotation, useRotationSearch } from './useRotationSearch'
import { useTeamOpt } from './useTeamOpt'

type Search = ReturnType<typeof useRotationSearch>

const hook = vi.hoisted(() => ({ search: {} as unknown, tabRuns: false }))
vi.mock('./useRotationSearch', () => ({
  useRotationSearch: () => hook.search,
}))
vi.mock('./useKqmRun', async (original) => ({
  ...(await original<object>()),
  useKqmRunning: () => hook.tabRuns,
}))
vi.mock('./MemberAvatar', () => ({ MemberAvatar: () => null }))
vi.mock('./RotationTimeline', () => ({ laneColor: () => '#ddd' }))

afterEach(() => {
  cleanup()
  hook.tabRuns = false
})

const theme = createTheme({ palette: { mode: 'dark' } })
const keys: CharacterKey[] = ['Furina', 'Neuvillette']
const names = keys.map((characterKey) => ({ characterKey, name: characterKey }))
const written = 'Furina E Q -> Neuvillette Q E CA'
const saved = { opener: '', timing: { edits: {} }, frameData: {} }
const found = (text: string, dps: number, opener?: string): FoundRotation => ({
  text,
  ...(opener && { opener: { text: opener, counted: true } }),
  dps,
  time: 20,
  play: { text, dps, estimate: dps, time: 20, er: {}, warnings: [] },
})
const yours = found(written, 100)
const best = found('Furina E Q -> Neuvillette Q E N1 CA', 110)
const second = found(written, 105, `Neuvillette hE -> ${written}`)

/** The dialog of a tab, with its settings as they are */
function Dialog(
  props: Omit<Parameters<typeof RotationSearchDialog>[0], 'teamOpt'>
) {
  const [teamOpt] = useTeamOpt(props.teamId)
  return <RotationSearchDialog {...props} teamOpt={teamOpt} />
}

/** The dialog over a search as its hook tells it */
function open(
  over: Partial<Search> = {},
  {
    tab = 'kqm',
    text = written,
    onUse = vi.fn(async (_: UsedRotation, onUsed: () => void) => {
      onUsed()
      return true
    }),
  }: {
    tab?: 'kqm' | 'team'
    text?: string
    onUse?: (used: UsedRotation, onUsed: () => void) => Promise<boolean>
  } = {}
) {
  const { database, teamId } = replayTeam(keys, '')
  const search: Search = {
    settings: {
      main: 'Neuvillette',
      scope: 'any',
      canKeep: true,
      mode: 'abyss',
      isFull: true,
      timing: saved.timing,
      counted: false,
      budget: 120,
      length: 25,
      bursts: {},
      fixedBursts: undefined,
      kinds: allRotationEdits,
    },
    setMain: vi.fn(),
    setScope: vi.fn(),
    setTiming: vi.fn(),
    setCounted: vi.fn(),
    setBudget: vi.fn(),
    setLength: vi.fn(),
    setBursts: vi.fn(),
    setKinds: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    cancel: vi.fn(),
    source: undefined,
    manualEr: false,
    opener: '',
    fightStart: { counted: false, zeroEnergy: false },
    run: { start: 0, budget: 120, end: 60_000 },
    running: false,
    stage: undefined,
    recent: [],
    view: { found: [best, second], yours, played: 1234 },
    ended: 'time',
    error: undefined,
    searched: { main: 'Neuvillette', scope: 'any', saved },
    stale: undefined,
    staleFrom: undefined,
    otherMain: undefined,
    inUse: () => false,
    usedOf: (rotation) => ({ rotation, saved, withBuilds: true }),
    ...over,
  }
  hook.search = search
  const onClose = vi.fn()
  const onWrite = vi.fn()
  const { unmount } = render(
    <DatabaseContext.Provider value={{ database } as never}>
      <ThemeProvider theme={theme}>
        <Dialog
          tab={tab}
          teamId={teamId}
          text={text}
          names={names}
          onTiming={vi.fn()}
          onClose={onClose}
          onUse={onUse}
          onWrite={onWrite}
        />
      </ThemeProvider>
    </DatabaseContext.Provider>
  )
  return { search, onClose, onUse, onWrite, unmount, database, teamId }
}
const uses = () => screen.getAllByRole('button', { name: /^Use / })
/** A promise to settle by hand, as a tab that is still taking a rotation */
function pending() {
  let settle: (isUsed: boolean) => void = () => undefined
  const promise = new Promise<boolean>((resolve) => {
    settle = resolve
  })
  return {
    onUse: async (_: UsedRotation, onUsed: () => void) => {
      const isUsed = await promise
      if (isUsed) onUsed()
      return isUsed
    },
    settle: (isUsed: boolean) => act(async () => settle(isUsed)),
  }
}

describe('the rotation search dialog', () => {
  it('lists each rotation with its exact DPS, against yours, and no estimates', async () => {
    open()
    expect(await screen.findByText('With their own KQM builds')).toBeTruthy()
    expect(
      screen.getByText(
        '1,234 rotations tried · 2 with builds of their own · time up'
      )
    ).toBeTruthy()
    expect(uses()).toHaveLength(2)
    expect(screen.getByText('+10.0%')).toBeTruthy()
    expect(screen.getByText('+5.0%')).toBeTruthy()
    expect(screen.queryByText(/≈|stimate/)).toBeNull()
    // (yours begun otherwise is a row of its own)
    expect(screen.getByText('with a better first rotation')).toBeTruthy()
  })
  it('Use ends the search and closes once the tab has the rotation', async () => {
    const { onUse, settle } = pending()
    const spy = vi.fn(onUse)
    const { search, onClose } = open(
      { running: true, stage: { phase: 'search' }, ended: undefined },
      { onUse: spy }
    )
    fireEvent.click(uses()[1])
    expect(search.cancel).toHaveBeenCalled()
    expect(spy.mock.calls[0][0]).toEqual({
      rotation: second,
      saved,
      withBuilds: true,
    })
    const [first, pressed] = uses() as HTMLButtonElement[]
    expect(pressed.getAttribute('aria-busy')).toBe('true')
    expect(first.disabled).toBe(true)
    expect(onClose).not.toHaveBeenCalled()
    await settle(true)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('while the tab finishes the builds of one, others can be used; a search waits', () => {
    hook.tabRuns = true
    const waits = () => screen.queryByRole('button', { name: /^Finishing/ })
    open()
    expect(waits()).toHaveProperty('disabled', true)
    for (const use of uses()) expect(use).toHaveProperty('disabled', false)
    cleanup()
    open({}, { tab: 'team' })
    expect(waits()).toBeNull()
  })

  it('one the tab could not take: the buttons come back', async () => {
    const { onUse, settle } = pending()
    const { onClose } = open({}, { onUse })
    fireEvent.click(uses()[0])
    expect(uses()[0].getAttribute('aria-busy')).toBe('true')
    await settle(false)
    expect(onClose).not.toHaveBeenCalled()
    for (const button of uses() as HTMLButtonElement[]) {
      expect(button.getAttribute('aria-busy')).toBeNull()
      expect(button.disabled).toBe(false)
    }
  })
  it('closed meanwhile, it does not close another one', async () => {
    const { onUse, settle } = pending()
    const { onClose, unmount } = open({}, { onUse })
    fireEvent.click(uses()[0])
    unmount()
    await settle(true)
    expect(onClose).not.toHaveBeenCalled()
  })
  it('"Open in the writer" hands over the rotation and its first one, and closes', () => {
    const { onWrite, onClose } = open({
      view: { found: [second], yours, played: 10 },
    })
    // (the best is open once the search ended)
    fireEvent.click(screen.getByRole('button', { name: 'Open in the writer' }))
    expect(onWrite).toHaveBeenCalledWith({
      text: second.text,
      opener: second.opener,
    })
    expect(onClose).toHaveBeenCalled()
  })
  it('while it runs: what it is checking over the list, gone once it ended', () => {
    open({
      running: true,
      ended: undefined,
      stage: { phase: 'finishing' },
      view: {
        found: [best],
        yours,
        played: 10,
        checking: { text: second.text, opener: second.opener, step: 'builds' },
      },
      recent: [{ text: best.text, as: 'better' }],
    })
    expect(screen.getByText('Checking now')).toBeTruthy()
    expect(screen.getByText('Finding its KQM builds')).toBeTruthy()
    expect(screen.getByText('looks better')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Stop now' })).toBeTruthy()
    cleanup()
    open()
    expect(screen.queryByText('Checking now')).toBeNull()
  })
  it("the tab's game mode is set in it: the KQM tab's own", () => {
    const { database, teamId } = open()
    fireEvent.click(screen.getByRole('radio', { name: 'Stygian' }))
    const { teamOpt } = database.teams.get(teamId)!
    expect(teamOpt?.kqm?.energyCalculator?.enemyParticles).toBe(0)
    expect(teamOpt?.energyCalculator?.enemyParticles).not.toBe(0)
  })
  it('your rotation on top, with how it begins and what it does', () => {
    open({
      opener: `Neuvillette hE -> ${written}`,
      run: undefined,
      view: undefined,
      ended: undefined,
      source: {
        funded: { Furina: 150 },
        shown: { dps: 100, time: 21.4 },
      } as never,
    })
    const block = screen.getByText('Your rotation').parentElement!
    expect(within(block).getByText(/^21\.4 s/)).toBeTruthy()
    expect(screen.getByText('Setup')).toBeTruthy()
    expect(screen.getByText('hE')).toBeTruthy()
    expect(screen.getByText('What it does')).toBeTruthy()
  })
  it('on a phone: its button stays at the top of what scrolls, over your rotation', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    try {
      const { search } = open()
      const again = screen.getByRole('button', { name: 'Search again' })
      const row = again.parentElement!
      expect(getComputedStyle(row).position).toBe('sticky')
      const scrolled = row.parentElement!
      for (const text of ['Your rotation', 'With their own KQM builds'])
        expect(scrolled.contains(screen.getAllByText(text)[0]!)).toBe(true)
      expect(
        again.compareDocumentPosition(
          screen.getAllByText('Your rotation')[0]!
        ) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
      scrolled.scrollTop = 500
      fireEvent.click(again)
      expect(search.start).toHaveBeenCalledOnce()
      expect(scrolled.scrollTop).toBe(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('a search from before says so, its gains against yours of then', () => {
    open({ stale: 'settings' })
    expect(screen.getByText(/before this tab’s settings changed/)).toBeTruthy()
    cleanup()
    open({ stale: 'used', inUse: (r) => r.text === best.text })
    expect(screen.getByText(/· yours before$/)).toBeTruthy()
    expect(screen.getByText('In use')).toBeTruthy()
    expect(uses()).toHaveLength(1)
  })
  it('another main DPS picked since: says whose rotations are listed, before anything else', () => {
    open({
      stale: 'used',
      otherMain: { before: 'Furina', now: 'Neuvillette' },
    })
    expect(
      screen.getByText(
        /with Furina as the main DPS\. Search again for rotations with Neuvillette/
      )
    ).toBeTruthy()
    expect(screen.queryByText(/you’ve since used one/)).toBeNull()
    expect(screen.getByText(/· yours before$/)).toBeTruthy()
  })
  it('too few artifacts: says which, and searches again with more of them', async () => {
    const { search, database, teamId } = open(
      {
        view: undefined,
        ended: undefined,
        error: {
          type: 'slots',
          slots: {
            Furina: [{ slotKey: 'goblet', levelLow: 20, levelHigh: 20 }],
          },
          pool: {
            worn: 2,
            level: 0,
            mainStat: 0,
            excluded: 0,
            several: 0,
            waysOut: [{ everyone: true }],
          },
        },
      },
      { tab: 'team' }
    )
    expect(screen.getByText('Not enough artifacts for the team')).toBeTruthy()
    expect(
      screen.getByText(/2 worn by characters outside the team/)
    ).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', { name: 'other characters’ artifacts' })
    )
    expect(database.teams.get(teamId)!.teamOpt!.useOtherChars).toBe(true)
    await vi.waitFor(() => expect(search.start).toHaveBeenCalledTimes(1))
  })
  describe('yours needs more Energy Recharge than its builds have', () => {
    const short: FoundRotation['short'] = {
      Furina: { needs: 411.6, reached: 170.7 },
    }
    const over = { ...found(written, 200), short }
    const told =
      /needs more Energy Recharge than its builds have: Furina needs 412% and has 171%\. /
    const never =
      /needs more Energy Recharge than its builds have: Furina can’t have a Burst ready in time\. /

    it('says whose, and compares the others with the best of them', () => {
      open({ view: { found: [best, second], yours: over, played: 10 } })
      expect(screen.getByText(told).textContent).toMatch(/aren’t compared/)
      expect(uses()).toHaveLength(2)
      expect(screen.queryByText('+10.0%')).toBeNull()
      expect(screen.queryByText(/· yours/)).toBeNull()
      cleanup()
      const unreachable = { Furina: { needs: 1_000_000, reached: 170 } }
      open({
        view: { found: [], yours: { ...over, short: unreachable }, played: 1 },
      })
      expect(screen.getByText(never)).toBeTruthy()
    })
    it('changes to yours only are still compared with it', () => {
      open({
        view: { found: [found(best.text, 210)], yours: over, played: 10 },
        searched: { main: 'Neuvillette', scope: 'yours', saved },
      })
      expect(screen.getByText(told).textContent).toMatch(/Any rotation finds/)
      expect(screen.getByText('+5.0%')).toBeTruthy()
    })
    it('nothing its builds can charge either', () => {
      const none = { found: [], yours: over, played: 10 }
      open({ view: none, running: true, ended: undefined })
      expect(
        screen.getByText('The best rotations appear here as they’re found.')
      ).toBeTruthy()
      cleanup()
      open({ view: none })
      expect(screen.getByText(/^It found no rotation that your/)).toBeTruthy()
      cleanup()
      open({ view: none, ended: 'cancelled' })
      expect(screen.getByText(/^Stopped before it found a rot/)).toBeTruthy()
    })
  })
  describe('how long a rotation may be', () => {
    const searched = {
      main: 'Neuvillette' as const,
      scope: 'any' as const,
      longest: 25,
      saved,
    }
    const long = { ...found(written, 200), time: 36.2, isLong: true }
    long.play = { ...long.play, time: 36.2 }

    it('is set beside its other settings', () => {
      const { search } = open()
      const lengths = screen.getByRole('radiogroup', {
        name: 'Longest rotation',
      })
      expect(
        within(lengths)
          .getAllByRole('radio')
          .map((r) => r.textContent)
      ).toEqual(['20 s', '25 s', '30 s', 'Any'])
      fireEvent.click(within(lengths).getByRole('radio', { name: 'Any' }))
      expect(search.setLength).toHaveBeenCalledWith(0)
    })
    it('yours is longer: says so, and compares the others with the best of them', () => {
      open({
        searched,
        view: { found: [best, second], yours: long, played: 10 },
      })
      expect(
        screen.getByText(/takes 36\.2 s, longer than the 25 s/).textContent
      ).toMatch(/aren’t compared/)
      expect(uses()).toHaveLength(2)
      expect(screen.queryByText(/· yours/)).toBeNull()
    })
    it('none that short', () => {
      open({ searched, view: { found: [], yours: long, played: 10 } })
      expect(
        screen.getByText(/^It found no rotation of 25 s or less/)
      ).toBeTruthy()
      cleanup()
      open({ searched, view: { found: [], yours, played: 10 } })
      expect(screen.getByText('None of them beats yours.')).toBeTruthy()
    })
  })
  describe('how often members use their Bursts', () => {
    const searched = {
      main: 'Neuvillette' as const,
      scope: 'any' as const,
      longest: 25,
      bursts: { Furina: 'other' as const },
      saved,
    }
    const other = { ...found(written, 200), hasOtherBursts: true }

    it('is set beside its other settings', () => {
      const { search } = open()
      fireEvent.click(screen.getByRole('button', { name: 'Bursts: Auto' }))
      fireEvent.click(
        within(screen.getByRole('radiogroup', { name: 'Furina' })).getByRole(
          'radio',
          { name: 'Every other' }
        )
      )
      expect(search.setBursts).toHaveBeenCalledWith({ Furina: 'other' })
    })
    it('yours uses them otherwise: says so, and compares the others with the best of them', () => {
      open({
        searched,
        view: { found: [best, second], yours: other, played: 10 },
      })
      expect(
        screen.getByText(/doesn’t use its Bursts the way/).textContent
      ).toMatch(/aren’t compared/)
      expect(uses()).toHaveLength(2)
      expect(screen.queryByText(/· yours/)).toBeNull()
    })
    it('none that does', () => {
      open({ searched, view: { found: [], yours: other, played: 10 } })
      expect(
        screen.getByText(/^It found no rotation with the Bursts/)
      ).toBeTruthy()
    })
  })
  it('one that can’t be used says so, and yours stays', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { onClose } = open({}, { onUse: async () => false })
    fireEvent.click(uses()[0])
    expect(await screen.findByText(/yours is still in use/)).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
    cleanup()
    open(
      {},
      { onUse: async () => Promise.reject(new Error('Failed to fetch')) }
    )
    fireEvent.click(uses()[0])
    expect(await screen.findByText(/Part of the site didn’t load/)).toBeTruthy()
    log.mockRestore()
  })
  it('none beats yours: the others are listed all the same, with how far below they are', () => {
    const behind = { ...best, text: `${best.text} N1`, dps: yours.dps * 0.95 }
    const further = { ...best, text: `${best.text} N2`, dps: yours.dps * 0.9 }
    const onUse = vi.fn(async () => true)
    open({ view: { found: [behind, further], yours, played: 10 } }, { onUse })
    expect(screen.getByText('None of them beats yours.')).toBeTruthy()
    expect(screen.getByText(/^vs .* DPS · yours$/)).toBeTruthy()
    expect(screen.getByText('−5.0%')).toBeTruthy()
    expect(screen.getByText('−10.0%')).toBeTruthy()
    fireEvent.click(uses()[1])
    expect(onUse).toHaveBeenCalledWith(
      { rotation: further, saved, withBuilds: true },
      expect.any(Function)
    )
    cleanup()
    // (a tie is no gain)
    const tie = { ...best, text: `${best.text} N3`, dps: yours.dps * 1.00004 }
    open({ view: { found: [tie], yours, played: 10 } })
    expect(screen.getByText('0.0%')).toBeTruthy()
    cleanup()
    // (only once it ended: nothing moves under the pointer while it runs)
    open({
      running: true,
      stage: { phase: 'search' },
      ended: undefined,
      view: { found: [behind], yours, played: 10 },
    })
    expect(screen.queryByText('−5.0%')).toBeNull()
    cleanup()
    // (with better ones: only those)
    open({ view: { found: [best, behind], yours, played: 10 } })
    expect(screen.queryByText('None of them beats yours.')).toBeNull()
    expect(screen.getByText('+10.0%')).toBeTruthy()
    expect(uses()).toHaveLength(1)
  })
  it('nothing better, nothing found, no builds', () => {
    open({ view: { found: [], yours, played: 10 } })
    expect(screen.getByText('None of them beats yours.')).toBeTruthy()
    cleanup()
    open({ view: { found: [], played: 0 }, ended: 'cancelled' }, { text: '' })
    expect(screen.getByText('Stopped before it found a rotation.')).toBeTruthy()
    cleanup()
    open({
      view: undefined,
      ended: undefined,
      error: { type: 'settings', message: 'Select a weapon for Furina.' },
    })
    expect(screen.getByText('A setting needs a change')).toBeTruthy()
    expect(screen.getByText('Select a weapon for Furina.')).toBeTruthy()
    cleanup()
    open(
      {
        view: { found: [], yours, played: 0 },
        running: true,
        stage: { phase: 'starting' },
        ended: undefined,
      },
      { tab: 'team' }
    )
    expect(
      screen.getByText('Better rotations appear here as they’re found.')
    ).toBeTruthy()
  })
})
