// @vitest-environment jsdom

import { allRotationEdits } from '@genshin-optimizer/engine/optimizers/rotation'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { createTheme, ThemeProvider } from '@mui/material'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createInstance } from 'i18next'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatDamage } from './format'
import { CandidateRow } from './RotationCandidateRow'
import { SearchSettingsPane, SearchSetup } from './RotationSearchPanes'
import { RecentTried } from './RotationSearchRows'
import { searchStatusText } from './RotationSearchStatus'
import type { FoundRotation } from './rotationSearchRun'

vi.mock('./MemberAvatar', () => ({ MemberAvatar: () => null }))
vi.mock('./RotationTimeline', () => ({ laneColor: () => '#ddd' }))

afterEach(cleanup)

const theme = createTheme({ palette: { mode: 'dark' } })
const view = (node: ReactNode) =>
  render(<ThemeProvider theme={theme}>{node}</ThemeProvider>)
const names = (['Furina', 'Neuvillette'] as CharacterKey[]).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
const kindList = [
  { key: 'order' as const, label: 'Order', tip: 'order tip' },
  { key: 'attacks' as const, label: 'Attack strings', tip: 'attacks tip' },
]

describe('the search settings column', () => {
  const pane = (over: Partial<Parameters<typeof SearchSettingsPane>[0]>) => {
    const props = {
      names,
      main: 'Neuvillette' as const,
      onMain: vi.fn(),
      scope: 'any' as const,
      canKeep: false,
      onScope: vi.fn(),
      budget: 120,
      budgets: [30, 120, 300] as const,
      onBudget: vi.fn(),
      kinds: allRotationEdits,
      kindList,
      onKinds: vi.fn(),
      running: false,
      searched: false,
      onStart: vi.fn(),
      onStop: vi.fn(),
      ...over,
    }
    view(<SearchSettingsPane {...props} />)
    return props
  }
  it('with nothing written: the main DPS and the time limit, then it searches', async () => {
    const props = pane({})
    // (its translations load first)
    const main = await screen.findByRole('radio', { name: 'Neuvillette' })
    expect(main.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: 'Furina' }))
    expect(props.onMain).toHaveBeenCalledWith('Furina')
    fireEvent.click(screen.getByRole('radio', { name: '5 min' }))
    expect(props.onBudget).toHaveBeenCalledWith(300)
    expect(screen.queryByText('Tweak yours')).toBeNull()
    expect(screen.queryByLabelText('Order')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(props.onStart).toHaveBeenCalled()
  })
  it('with one of yours: any rotation, or only what may change of it', () => {
    const props = pane({ canKeep: true, scope: 'yours' })
    fireEvent.click(screen.getByRole('radio', { name: 'Any rotation' }))
    expect(props.onScope).toHaveBeenCalledWith('any')
    fireEvent.click(screen.getByLabelText('Attack strings'))
    expect(props.onKinds).toHaveBeenLastCalledWith({
      ...allRotationEdits,
      attacks: false,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(props.onKinds).toHaveBeenLastCalledWith({
      order: false,
      attacks: false,
    })
  })
  it('nothing may change: no search', () => {
    pane({
      canKeep: true,
      scope: 'yours',
      kinds: {
        order: false,
        visits: false,
        attacks: false,
        actions: false,
        cadence: false,
      },
    })
    const search = screen.getByRole('button', { name: 'Search' })
    expect((search as HTMLButtonElement).disabled).toBe(true)
  })
  it('while it runs: Stop, and its settings locked', () => {
    const props = pane({
      running: true,
      searched: true,
      canKeep: true,
      scope: 'yours',
    })
    expect(screen.queryByRole('button', { name: 'Search' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(props.onStop).toHaveBeenCalled()
    expect((screen.getByLabelText('Order') as HTMLInputElement).disabled).toBe(
      true
    )
    fireEvent.click(screen.getByRole('radio', { name: 'Furina' }))
    expect(props.onMain).not.toHaveBeenCalled()
  })
  it('after a search: Search again', () => {
    pane({ searched: true })
    expect(screen.getByRole('button', { name: 'Search again' })).toBeTruthy()
  })
})

describe('the search setup', () => {
  const setup = (over: Partial<Parameters<typeof SearchSetup>[0]>) =>
    view(
      <SearchSetup
        names={names}
        main="Neuvillette"
        written={false}
        openerCounted={false}
        team
        confirmed={3}
        {...over}
      />
    )
  it('with nothing run or written: it finds builds first, then says what it does', () => {
    setup({})
    expect(
      screen.getByText('Finds builds from your inventory to start with')
    ).toBeTruthy()
    expect(screen.getByText(/with Neuvillette on the field/)).toBeTruthy()
    expect(
      screen.getByText(/Finds builds from your inventory for the best 3/)
    ).toBeTruthy()
    expect(screen.queryByText('Starting builds')).toBeNull()
  })
  it("after a run: each member's build ER, its DPS and the opener", () => {
    setup({
      written: true,
      funded: { Furina: 180, Neuvillette: 120 },
      opener: rotationWords('Furina E', names),
      runDps: 31966,
    })
    expect(screen.getByText('180% Energy Recharge')).toBeTruthy()
    expect(screen.getByText('120% Energy Recharge')).toBeTruthy()
    expect(screen.getByText(/^Last run · /)).toBeTruthy()
    expect(
      screen.getByText('Opener · played before the counted rotations')
    ).toBeTruthy()
    expect(screen.queryByText(/to start with/)).toBeNull()
  })
})

describe('what a search says it is doing', () => {
  const i18n = createInstance()
  void i18n.init({ lng: 'en', resources: {}, initImmediate: false })
  const says = (over: Partial<Parameters<typeof searchStatusText>[1]>) =>
    searchStatusText(i18n.t, {
      played: 1234,
      team: false,
      written: false,
      counted: false,
      ...over,
    })
  it('each thing in turn, while it runs', () => {
    expect(says({ stage: { phase: 'firstBuilds' }, played: 0 })).toBe(
      'Finding builds for a first rotation'
    )
    expect(
      says({ stage: { phase: 'firstBuilds' }, played: 0, written: true })
    ).toBe('Finding builds for your rotation')
    expect(says({ stage: { phase: 'starting' }, played: 0 })).toBe('Starting…')
    expect(says({ stage: { phase: 'search' } })).toBe('1,234 rotations tried')
    // (a later part's start doesn't go back to "Starting")
    expect(says({ stage: { phase: 'starting' } })).toBe('1,234 rotations tried')
    expect(says({ stage: { phase: 'check' } })).toBe(
      'Checking the best · 1,234 rotations tried'
    )
    expect(says({ stage: { phase: 'builds', done: 1, total: 3 } })).toBe(
      'Finding KQM builds for the best 3 · 2 of 3'
    )
    expect(
      says({ stage: { phase: 'builds', done: 0, total: 1 }, team: true })
    ).toBe('Finding builds from your inventory for the best one')
    expect(says({ stage: { phase: 'opener' } })).toBe('Trying other openers…')
  })
  it('why it ended', () => {
    expect(says({ ended: 'time' })).toBe('1,234 rotations tried · time up')
    expect(says({ ended: 'converged' })).toBe(
      '1,234 rotations tried · nothing more to gain'
    )
    expect(says({ ended: 'cancelled', played: 1 })).toBe(
      '1 rotation tried · stopped'
    )
  })
})

describe('the rotations just tried', () => {
  it('each with its DPS, or why it is left out', () => {
    view(
      <RecentTried
        recent={[
          { text: 'Furina E -> Neuvillette E', dps: 1000 },
          { text: 'Furina Q -> Neuvillette E', low: true },
          { text: 'Furina E -> Neuvillette Q' },
        ]}
        names={names}
      />
    )
    expect(screen.getByText(formatDamage(1000, true))).toBeTruthy()
    expect(screen.getByText('lower DPS')).toBeTruthy()
    expect(screen.getByText("doesn't fit")).toBeTruthy()
  })
  it('with one of yours: how much better or worse', () => {
    view(
      <RecentTried
        recent={[
          { text: 'Furina E -> Neuvillette E', dps: 105 },
          { text: 'Furina Q -> Neuvillette E', dps: 98 },
        ]}
        names={names}
        yours={100}
      />
    )
    expect(screen.getByText('+5.0%')).toBeTruthy()
    expect(screen.getByText('−2.0%')).toBeTruthy()
  })
})

describe('a found rotation’s row', () => {
  const found = (
    text: string,
    dps: number,
    { time = 20, checked = true } = {}
  ): FoundRotation => ({
    text,
    dps,
    checked,
    play: {
      text,
      dps,
      estimate: dps,
      time,
      er: { Furina: 150 },
      warnings: [],
    },
    funded: { Furina: 160 },
  })
  const yours = found('Furina E Q -> Neuvillette Q E CA', 100)
  const better = found('Furina E Q -> Neuvillette Q E N1 CA', 105, { time: 19 })
  const row = (over: Partial<Parameters<typeof CandidateRow>[0]> = {}) => {
    const onUse = vi.fn()
    view(
      <CandidateRow
        rotation={better}
        yours={yours}
        tweaks
        best={105}
        names={names}
        team
        defaultOpen={false}
        running={false}
        onUse={onUse}
        {...over}
      />
    )
    return onUse
  }
  it('the best opens on its own: the rotation, its change and gain; Use takes it', () => {
    const onUse = row({ defaultOpen: true })
    expect(screen.getAllByRole('button', { expanded: true })[0]).toBeTruthy()
    expect(screen.getByText('+5.0%')).toBeTruthy()
    expect(screen.getByText('1.0 s shorter')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Use Neuvillette/ }))
    expect(onUse).toHaveBeenCalledWith(better.text, undefined)
    // (Use doesn't fold the row)
    expect(screen.getAllByRole('button', { expanded: true }).length).toBe(1)
  })
  it("leads with a member's own change, the order after it", () => {
    row({ rotation: found('Neuvillette Q E -> Furina E Q', 105) })
    expect(screen.getByText('Drops CA · Another order')).toBeTruthy()
  })
  it('of a search for any rotation: the whole rotation, and what it changes of yours once opened', () => {
    const onUse = row({ tweaks: false })
    expect(screen.getAllByText('N1')).toHaveLength(1)
    expect(screen.queryByText(/Adds/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    expect(screen.getAllByText('N1')).toHaveLength(1)
    expect(screen.getByText(/^Neuvillette: Adds N1/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Use / }))
    expect(onUse).toHaveBeenCalledWith(better.text, undefined)
  })
  it('the rotation in use has no Use', () => {
    row({ inUse: true })
    expect(screen.getByText('In use')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Use / })).toBeNull()
  })
  it('the others are one line until opened, and Use works folded, mid-search too', () => {
    const onUse = row({ running: true })
    expect(screen.queryByText('1.0 s shorter')).toBeNull()
    expect(screen.getByText('+5.0%')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Use Neuvillette/ }))
    expect(onUse).toHaveBeenCalledWith(better.text, undefined)
    // (Use doesn't open the row either)
    expect(screen.queryByText('1.0 s shorter')).toBeNull()
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    expect(screen.getByText('1.0 s shorter')).toBeTruthy()
  })
  it('with nothing written: the rotation itself, and how far it is behind the best', () => {
    row({ yours: undefined })
    // (the best says nothing of a gain)
    expect(screen.queryByText(/%$/)).toBeNull()
    expect(screen.getAllByText('N1').length).toBeGreaterThan(0)
    cleanup()
    row({ yours: undefined, rotation: found(better.text, 100), best: 105 })
    expect(screen.getByText('−4.8%')).toBeTruthy()
  })
  it('an estimate says so', () => {
    row({ rotation: { ...better, checked: false } })
    expect(screen.getByText(/^≈105/)).toBeTruthy()
  })
})
