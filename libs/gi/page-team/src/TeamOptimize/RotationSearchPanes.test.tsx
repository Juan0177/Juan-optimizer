// @vitest-environment jsdom

import type { RotationCandidate } from '@genshin-optimizer/engine/optimizers/rotation'
import { allRotationEdits } from '@genshin-optimizer/engine/optimizers/rotation'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { createTheme, ThemeProvider } from '@mui/material'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CandidateRow } from './RotationCandidateRow'
import { SearchSettingsPane, SearchSetup } from './RotationSearchPanes'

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
      mode: 'quick' as const,
      onMode: vi.fn(),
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
  it('offers the mode, the time limit and what it may change, then searches', async () => {
    const props = pane({})
    // (its translations load first)
    expect(await screen.findByRole('radio', { name: 'Quick' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: '2 min' })).toBeTruthy()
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
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(props.onStart).toHaveBeenCalled()
  })
  it('while it runs: Stop, and its settings locked', () => {
    const props = pane({ running: true, searched: true })
    expect(screen.queryByRole('button', { name: 'Search' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(props.onStop).toHaveBeenCalled()
    expect((screen.getByLabelText('Order') as HTMLInputElement).disabled).toBe(
      true
    )
  })
  it('after a search: Search again; Full has no time limit to pick', () => {
    pane({ searched: true, mode: 'full' })
    expect(screen.getByRole('button', { name: 'Search again' })).toBeTruthy()
    expect(screen.queryByText('Time limit')).toBeNull()
    expect(screen.queryByRole('radio', { name: '2 min' })).toBeNull()
  })
})

describe('the search setup', () => {
  it("shows each member's build ER, the opener and what the search does", () => {
    view(
      <SearchSetup
        names={names}
        funded={{ Furina: 180, Neuvillette: 120 }}
        opener={rotationWords('Furina E', names)}
        openerCounted={false}
        team
        runDps={31966}
        confirmed={3}
      />
    )
    expect(screen.getByText('180% Energy Recharge')).toBeTruthy()
    expect(screen.getByText('120% Energy Recharge')).toBeTruthy()
    expect(
      screen.getByText('Opener · played before the counted rotations')
    ).toBeTruthy()
    expect(
      screen.getByText(/finds builds from your inventory for the best 3/)
    ).toBeTruthy()
  })
})

describe('a better rotation’s row', () => {
  const seed: RotationCandidate = {
    text: 'Furina E Q -> Neuvillette Q E CA',
    dps: 100,
    time: 20,
    er: { Furina: 150 },
    warnings: [],
    estimate: 100,
  }
  const candidate: RotationCandidate = {
    text: 'Furina E Q -> Neuvillette Q E N1 CA',
    dps: 105,
    time: 19,
    er: { Furina: 150 },
    warnings: [],
    estimate: 105,
  }
  const row = (defaultOpen: boolean, running = false, onUse = vi.fn()) => {
    view(
      <CandidateRow
        candidate={candidate}
        seed={seed}
        names={names}
        funded={{ Furina: 160 }}
        runDps={100}
        team
        defaultOpen={defaultOpen}
        running={running}
        onUse={onUse}
      />
    )
    return onUse
  }
  it('the best opens on its own: the rotation, its change and gain; Use takes it', () => {
    const onUse = row(true)
    const toggle = screen.getAllByRole('button', { expanded: true })[0]
    expect(toggle).toBeTruthy()
    expect(screen.getByText('+5.0%')).toBeTruthy()
    expect(screen.getByText('1.0 s shorter')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Use Neuvillette/ }))
    expect(onUse).toHaveBeenCalledWith(candidate.text, undefined)
    // (Use doesn't fold the row)
    expect(screen.getAllByRole('button', { expanded: true }).length).toBe(1)
  })
  it("leads with a member's own change, the order after it", () => {
    view(
      <CandidateRow
        candidate={{
          ...candidate,
          text: 'Neuvillette Q E -> Furina E Q',
        }}
        seed={seed}
        names={names}
        funded={{ Furina: 160 }}
        runDps={100}
        team
        defaultOpen={false}
        running={false}
        onUse={vi.fn()}
      />
    )
    expect(screen.getByText('Drops CA · Another order')).toBeTruthy()
  })
  it('the rotation in use has no Use', () => {
    view(
      <CandidateRow
        candidate={candidate}
        seed={seed}
        names={names}
        funded={{ Furina: 160 }}
        runDps={100}
        team
        defaultOpen={false}
        running={false}
        inUse
        onUse={vi.fn()}
      />
    )
    expect(screen.getByText('In use')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Use / })).toBeNull()
  })
  it('the others are one line until opened, and Use works folded, mid-search too', () => {
    const onUse = row(false, true)
    expect(screen.queryByText('1.0 s shorter')).toBeNull()
    expect(screen.getByText('+5.0%')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Use Neuvillette/ }))
    expect(onUse).toHaveBeenCalledWith(candidate.text, undefined)
    // (Use doesn't open the row either)
    expect(screen.queryByText('1.0 s shorter')).toBeNull()
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    expect(screen.getByText('1.0 s shorter')).toBeTruthy()
  })
})
