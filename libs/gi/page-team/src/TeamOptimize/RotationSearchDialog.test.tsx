// @vitest-environment jsdom

import { allRotationEdits } from '@genshin-optimizer/engine/optimizers/rotation'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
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
import type { FoundRotation } from './rotationSearchView'
import { replayTeam } from './tests/replayTeam'
import type { UsedRotation, useRotationSearch } from './useRotationSearch'

type Search = ReturnType<typeof useRotationSearch>

const hook = vi.hoisted(() => ({ search: {} as unknown }))
vi.mock('./useRotationSearch', () => ({
  BUDGETS: [30, 120, 300, 900],
  useRotationSearch: () => hook.search,
}))
vi.mock('./MemberAvatar', () => ({ MemberAvatar: () => null }))
vi.mock('./RotationTimeline', () => ({ laneColor: () => '#ddd' }))

afterEach(cleanup)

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

/** The dialog over a search as its hook tells it */
function open(
  over: Partial<Search> = {},
  {
    tab = 'kqm',
    text = written,
    onUse = vi.fn(async (_: UsedRotation) => true),
  }: {
    tab?: 'kqm' | 'team'
    text?: string
    onUse?: (used: UsedRotation) => Promise<boolean>
  } = {}
) {
  const { database, teamId } = replayTeam(keys, '')
  const search: Search = {
    settings: {
      main: 'Neuvillette',
      scope: 'any',
      canKeep: true,
      timing: saved.timing,
      counted: false,
      budget: 120,
      kinds: allRotationEdits,
    },
    setMain: vi.fn(),
    setScope: vi.fn(),
    setTiming: vi.fn(),
    setCounted: vi.fn(),
    setBudget: vi.fn(),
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
        <RotationSearchDialog
          tab={tab}
          teamId={teamId}
          text={text}
          names={names}
          teamOpt={{} as never}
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
    onUse: () => promise,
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
    expect(spy).toHaveBeenCalledWith({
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
  it('a search from before says so, its gains against yours of then', () => {
    open({ stale: 'settings' })
    expect(screen.getByText(/before this tab’s settings changed/)).toBeTruthy()
    cleanup()
    open({ stale: 'used', inUse: (r) => r.text === best.text })
    expect(screen.getByText(/· yours before$/)).toBeTruthy()
    expect(screen.getByText('In use')).toBeTruthy()
    expect(uses()).toHaveLength(1)
  })
  it('nothing better, nothing found, no builds', () => {
    open({ view: { found: [], yours, played: 10 } })
    expect(screen.getByText('None of them beats yours.')).toBeTruthy()
    cleanup()
    open({ view: { found: [], played: 0 }, ended: 'cancelled' }, { text: '' })
    expect(screen.getByText('Stopped before it found a rotation.')).toBeTruthy()
    cleanup()
    open({ view: undefined, ended: undefined, error: 'noBuilds' })
    expect(screen.getByText(/^No KQM builds meet/)).toBeTruthy()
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
