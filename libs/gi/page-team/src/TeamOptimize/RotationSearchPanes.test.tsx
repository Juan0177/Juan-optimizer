// @vitest-environment jsdom

import { allRotationEdits } from '@genshin-optimizer/engine/optimizers/rotation'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import type { FoundRotation } from '@genshin-optimizer/gi/rotation-search'
import { firstTold } from '@genshin-optimizer/gi/rotation-search'
import { createTheme, ThemeProvider } from '@mui/material'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { createInstance } from 'i18next'
import type { ReactNode } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { EnemyScopeContext, setScopedEnemy } from '../Enemy/enemyScope'
import { formatDamage } from './format'
import { CandidateRow } from './RotationCandidateRow'
import { SearchNow } from './RotationSearchNow'
import { SearchSettingsPane, SearchSetup } from './RotationSearchPanes'
import { searchStatusText } from './RotationSearchStatus'
import { kqmRotationId } from './rotationStore'
import { readChoicesAgain } from './searchChoices'
import { replayTeam } from './tests/replayTeam'

vi.mock('./MemberAvatar', () => ({ MemberAvatar: () => null }))
vi.mock('./RotationTimeline', () => ({ laneColor: () => '#ddd' }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
  readChoicesAgain()
})

const theme = createTheme({ palette: { mode: 'dark' } })
const view = (node: ReactNode) =>
  render(<ThemeProvider theme={theme}>{node}</ThemeProvider>)
const keys: CharacterKey[] = ['Furina', 'Neuvillette']
const names = keys.map((characterKey) => ({ characterKey, name: characterKey }))
const kindList = [
  { key: 'order' as const, label: 'Order', tip: 'order tip' },
  { key: 'attacks' as const, label: 'Attack strings', tip: 'attacks tip' },
]
const isDisabled = (element: HTMLElement) =>
  (element as HTMLButtonElement).disabled

describe('the search settings column', () => {
  const pane = (
    over: Partial<Parameters<typeof SearchSettingsPane>[0]>,
    scope: 'kqm' | 'team' = 'team'
  ) => {
    const { database, teamId } = replayTeam(keys, '')
    const props = {
      teamId,
      names,
      main: 'Neuvillette' as const,
      onMain: vi.fn(),
      timing: { edits: {} },
      onTiming: vi.fn(),
      counted: false,
      onCounted: vi.fn(),
      scope: 'any' as const,
      canKeep: false,
      onScope: vi.fn(),
      mode: 'abyss' as const,
      isFull: true,
      budget: 120,
      budgets: [30, 120, 300] as const,
      length: 25,
      lengths: [20, 25, 30, 0] as const,
      onLength: vi.fn(),
      bursts: {},
      onBursts: vi.fn(),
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
    view(
      <DatabaseContext.Provider value={{ database } as never}>
        <EnemyScopeContext.Provider value={scope}>
          <SearchSettingsPane {...props} />
        </EnemyScopeContext.Provider>
      </DatabaseContext.Provider>
    )
    return { ...props, database, team: () => database.teams.get(teamId)! }
  }
  // (its translations load first)
  beforeAll(async () => {
    pane({})
    await screen.findByRole('radio', { name: 'Neuvillette' })
    cleanup()
  })

  it('with nothing written: the main DPS and the time limit, then it searches', () => {
    const props = pane({})
    const main = screen.getByRole('radio', { name: 'Neuvillette' })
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
  it('the longest rotation: not where only yours is changed, which keeps its own length', () => {
    const lengths = () =>
      within(
        screen.getByRole('radiogroup', { name: 'Longest rotation' })
      ).getAllByRole<HTMLButtonElement>('radio')
    const props = pane({ canKeep: true })
    expect(lengths()[1].getAttribute('aria-checked')).toBe('true')
    fireEvent.click(lengths()[0])
    expect(props.onLength).toHaveBeenCalledWith(20)
    cleanup()
    pane({ canKeep: true, scope: 'yours' })
    expect(lengths().map((own) => own.disabled)).toEqual([
      true,
      true,
      true,
      true,
    ])
  })
  describe('how often members use their Bursts', () => {
    const field = () => screen.getByRole('button', { name: /^Bursts: / })
    const choices = (name: string) =>
      within(screen.getByRole('radiogroup', { name })).getAllByRole('radio')
    const chosen = (name: string) =>
      choices(name).find((r) => r.getAttribute('aria-checked') === 'true')
        ?.textContent

    it('is left to the search, or set for each', () => {
      const props = pane({})
      expect(field().textContent).toBe('Auto')
      fireEvent.click(field())
      expect(choices('Furina').map((r) => r.textContent)).toEqual([
        'Auto',
        'Every rotation',
        'Every other',
      ])
      expect(chosen('Furina')).toBe('Auto')
      fireEvent.click(choices('Furina')[2])
      expect(props.onBursts).toHaveBeenCalledWith({ Furina: 'other' })
    })
    it('says what is set, and puts one back', () => {
      const props = pane({ bursts: { Furina: 'other', Neuvillette: 'every' } })
      expect(field().getAttribute('aria-label')).toBe(
        'Bursts: Every rotation: Neuvillette, Every other: Furina'
      )
      fireEvent.click(field())
      expect(chosen('Furina')).toBe('Every other')
      fireEvent.click(choices('Furina')[0])
      expect(props.onBursts).toHaveBeenCalledWith({ Neuvillette: 'every' })
    })
    it('is as the ER calculator has it where it is set there by hand', () => {
      pane({ fixedBursts: { Furina: 2, Neuvillette: 3 } })
      expect(field().textContent).toBe('Auto')
      fireEvent.click(field())
      expect(chosen('Furina')).toBe('Every other')
      expect(chosen('Neuvillette')).toBeUndefined()
      expect(
        [...choices('Furina'), ...choices('Neuvillette')].every(isDisabled)
      ).toBe(true)
    })
    it('can’t be set where only yours is changed, or while it runs', () => {
      pane({ canKeep: true, scope: 'yours' })
      expect(isDisabled(field())).toBe(true)
      cleanup()
      pane({ running: true })
      expect(isDisabled(field())).toBe(true)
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
    expect(isDisabled(screen.getByRole('button', { name: 'Search' }))).toBe(
      true
    )
  })
  it("the KQM tab's own game mode and starting Energy, changed there too", () => {
    const { team } = pane({}, 'kqm')
    const radio = (name: string) => screen.getByRole('radio', { name })
    expect(radio('Abyss').getAttribute('aria-checked')).toBe('true')
    expect(radio('Full').getAttribute('aria-checked')).toBe('true')
    fireEvent.click(radio('Stygian'))
    const { kqm, energyCalculator } = team().teamOpt!
    expect(kqm?.energyCalculator?.enemyParticles).toBe(0)
    // (a Stygian fight starts with none)
    expect(kqm?.enemy?.fightSettings?.fullEnergy).toBe(false)
    // (Team optimize's are its own)
    expect(energyCalculator?.enemyParticles).not.toBe(0)
    expect(team().fightSettings?.fullEnergy).toBeUndefined()
    fireEvent.click(radio('Full'))
    expect(team().teamOpt?.kqm?.enemy?.fightSettings?.fullEnergy).toBe(true)
  })
  it('what is picked there is kept for the next team, and is this one’s own', () => {
    const { teamId } = pane({}, 'kqm')
    const kept = () =>
      JSON.parse(localStorage.getItem('teamOpt.searchChoices')!)
    fireEvent.click(screen.getByRole('radio', { name: 'Stygian' }))
    expect(kept()).toEqual({
      last: { mode: 'stygian', isFull: false },
      own: { [kqmRotationId(teamId)]: ['mode', 'isFull'] },
    })
    fireEvent.click(screen.getByRole('radio', { name: 'Empty' }))
    expect(kept().last).toEqual({ mode: 'stygian', isFull: false })
  })
  it('shows the ones it is given, though its team has others', () => {
    pane({ mode: 'stygian', isFull: false })
    for (const name of ['Stygian', 'Empty'])
      expect(
        screen.getByRole('radio', { name }).getAttribute('aria-checked')
      ).toBe('true')
  })
  it("Team optimize's are the team's", () => {
    const { team } = pane({})
    fireEvent.click(screen.getByRole('radio', { name: 'Stygian' }))
    expect(team().teamOpt?.energyCalculator?.enemyParticles).toBe(0)
    expect(team().fightSettings?.fullEnergy).toBe(false)
  })
  it.each([
    'team',
    'kqm',
  ] as const)('the enemy is at the mode’s level; one typed in stays while the mode does (%s)', (tab) => {
    const { team, teamId, database } = pane({}, tab)
    const enemy = () => (tab === 'kqm' ? team().teamOpt?.kqm?.enemy : team())
    const level = () => enemy()?.enemyOverride.enemyLevel
    const click = (name: string) =>
      fireEvent.click(screen.getByRole('radio', { name }))
    click('Stygian')
    expect(level()).toBe(110)
    if (tab === 'kqm') expect(team().enemyOverride.enemyLevel).toBe(100)
    act(() => {
      setScopedEnemy(database, teamId, tab, (enemy) => {
        enemy.enemyOverride.enemyLevel = 103
      })
    })
    click('Stygian')
    expect(level()).toBe(103)
    click('Abyss')
    expect(level()).toBe(100)
  })
  it('the rotations counted, whether the first one is, and the player’s skill', async () => {
    const timing = { edits: {}, rotations: 6 }
    const props = pane({ timing, counted: true })
    const counted = () =>
      screen.getByRole('button', { name: /^Rotations counted: / })
    expect(counted().textContent).toBe('First 6 rotationsopener counted')
    const choose = (name: RegExp) => {
      fireEvent.click(counted())
      fireEvent.click(screen.getByRole('menuitemradio', { name }))
    }
    choose(/^Not counted/)
    await waitFor(() => expect(props.onCounted).toHaveBeenCalledWith(false))
    choose(/Steady DPS/)
    await waitFor(() =>
      expect(props.onTiming).toHaveBeenLastCalledWith({ edits: {} })
    )
    fireEvent.click(screen.getByRole('radio', { name: 'Casual' }))
    await waitFor(() =>
      expect(props.onTiming).toHaveBeenLastCalledWith({
        ...timing,
        playerSkill: 'casual',
      })
    )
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
    expect(isDisabled(screen.getByLabelText('Order'))).toBe(true)
    for (const name of ['Abyss', 'Stygian', 'Empty', 'Full', 'Pro', '2 min'])
      expect(isDisabled(screen.getByRole('radio', { name }))).toBe(true)
    expect(
      isDisabled(screen.getByRole('button', { name: /^Rotations counted/ }))
    ).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: 'Furina' }))
    expect(props.onMain).not.toHaveBeenCalled()
  })
  it("while it waits for the best one's builds: Stop now", () => {
    const props = pane({ running: true, finishing: true })
    fireEvent.click(screen.getByRole('button', { name: 'Stop now' }))
    expect(props.onStop).toHaveBeenCalled()
  })
  it('after a search: Search again, but not while a rotation is being used', () => {
    pane({ searched: true })
    const again = () => screen.getByRole('button', { name: 'Search again' })
    expect(isDisabled(again())).toBe(false)
    cleanup()
    pane({ searched: true, disabled: true })
    expect(isDisabled(again())).toBe(true)
    expect(isDisabled(screen.getByRole('radio', { name: 'Stygian' }))).toBe(
      true
    )
  })
  it('nor while the tab still looks for the builds of one used, which the button says', () => {
    pane({ searched: true, waits: true })
    expect(
      isDisabled(screen.getByRole('button', { name: 'Finishing builds…' }))
    ).toBe(true)
    expect(isDisabled(screen.getByRole('radio', { name: 'Stygian' }))).toBe(
      true
    )
  })
  it('on a phone: folded under a line with the game mode and time limit', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    pane({ searched: true })
    const line = screen.getByRole('button', { name: /^Settings/ })
    expect(line.getAttribute('aria-expanded')).toBe('false')
    expect(line.textContent).toContain('Neuvillette')
    expect(line.textContent).toContain('Abyss · 2 min')
  })
})

describe('the search setup', () => {
  const setup = (over: Partial<Parameters<typeof SearchSetup>[0]>) =>
    view(
      <SearchSetup
        names={names}
        main="Neuvillette"
        written={false}
        team
        zeroEnergy={false}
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
      screen.getByText(/first rotation: a Skill used before it/)
    ).toBeTruthy()
    expect(
      screen.getByText(
        /^Meanwhile finds builds from your inventory .* exact DPS$/
      )
    ).toBeTruthy()
    expect(screen.queryByText('Starting builds')).toBeNull()
  })
  it('with no Energy at the start: a first rotation without the Bursts not ready', () => {
    setup({ zeroEnergy: true, team: false, written: true })
    expect(screen.getByText('Finds KQM builds for your rotation')).toBeTruthy()
    expect(
      screen.getByText(
        /starts with no Energy, so it leaves out the Bursts that can’t be ready/
      )
    ).toBeTruthy()
  })
  it("after a run: each member's build ER and its DPS", () => {
    setup({
      written: true,
      funded: { Furina: 180, Neuvillette: 120 },
      runDps: 31966,
    })
    expect(screen.getByText('180% Energy Recharge')).toBeTruthy()
    expect(screen.getByText('120% Energy Recharge')).toBeTruthy()
    expect(screen.getByText(/^Last run · /)).toBeTruthy()
    expect(screen.queryByText(/to start with/)).toBeNull()
  })
})

describe('what a search says it is doing', () => {
  const i18n = createInstance()
  void i18n.init({ lng: 'en', resources: {}, initImmediate: false })
  const says = (over: Partial<Parameters<typeof searchStatusText>[1]>) =>
    searchStatusText(i18n.t, {
      played: 1234,
      built: 0,
      written: false,
      ...over,
    })
  it('each thing in turn, while it runs', () => {
    expect(says({ stage: { phase: 'firstBuilds' }, played: 0 })).toBe(
      'Finding builds to start with'
    )
    expect(
      says({ stage: { phase: 'firstBuilds' }, played: 0, written: true })
    ).toBe('Finding builds for your rotation')
    expect(says({ stage: { phase: 'starting' }, played: 0 })).toBe('Starting…')
    expect(says({ stage: { phase: 'search' } })).toBe('1,234 rotations tried')
    expect(says({ stage: { phase: 'search' }, built: 1 })).toBe(
      '1,234 rotations tried · 1 with builds of its own'
    )
    expect(says({ stage: { phase: 'search' }, built: 6 })).toBe(
      '1,234 rotations tried · 6 with builds of their own'
    )
    expect(says({ stage: { phase: 'finishing' }, built: 6 })).toBe(
      'Finishing the best one’s builds…'
    )
  })
  it('why it ended', () => {
    expect(says({ ended: 'time', built: 6 })).toBe(
      '1,234 rotations tried · 6 with builds of their own · time up'
    )
    expect(says({ ended: 'converged' })).toBe(
      '1,234 rotations tried · nothing more to gain'
    )
    expect(says({ ended: 'cancelled', played: 1 })).toBe(
      '1 rotation tried · stopped'
    )
  })
})

const written = 'Furina E Q -> Neuvillette Q E CA'
const told = (opener: string | undefined, rotation: string) =>
  firstTold(opener, rotationWords(rotation, names), names)

describe('a first rotation as it is told', () => {
  it('only the setup, before the rotation or in front of its first round', () => {
    for (const opener of ['Neuvillette E', `Neuvillette E -> ${written}`]) {
      const first = told(opener, written)
      expect(first?.kind).toBe('setup')
      expect(first?.steps.map((s) => [s.name, ...s.words])).toEqual([
        ['Neuvillette', 'E'],
      ])
    }
  })
  it('all of it, with Bursts left out or of its own', () => {
    const without = told('Furina E -> Neuvillette E CA', written)
    expect(without?.kind).toBe('first')
    expect(without?.steps).toHaveLength(2)
    expect(
      told('Neuvillette E CA CA CA -> Furina E Q -> Neuvillette Q CA', written)
        ?.kind
    ).toBe('first')
  })
  it('nothing where it is the rotation itself', () => {
    expect(told(undefined, written)).toBeUndefined()
    expect(told(' ', written)).toBeUndefined()
    expect(told(written, written)).toBeUndefined()
  })
  it('the same for two that begin alike, each with its own words', () => {
    const other = 'Furina E Q -> Neuvillette Q E N1 CA'
    expect(told('Furina E -> Neuvillette E CA', written)?.key).toBe(
      told('Furina E -> Neuvillette E N1 CA', other)?.key
    )
    expect(told('Neuvillette E', written)?.key).not.toBe(
      told('Neuvillette E CA', written)?.key
    )
  })
})

describe('what a running search is at', () => {
  const now = (over: Partial<Parameters<typeof SearchNow>[0]>) =>
    view(
      <SearchNow
        phase="search"
        recent={[]}
        names={names}
        team={false}
        {...over}
      />
    )
  it('the rotation being checked, and its first rotation as they are tried', () => {
    now({
      checking: {
        text: written,
        opener: { text: `Neuvillette hE -> ${written}`, counted: true },
        step: 'first',
      },
    })
    expect(screen.getByText('Trying first rotations')).toBeTruthy()
    expect(screen.getByText('Setup')).toBeTruthy()
    expect(screen.getAllByText('hE')).toHaveLength(1)
    // (the rotation itself, once)
    expect(screen.getAllByText('CA')).toHaveLength(1)
  })
  it('then its builds', () => {
    now({ checking: { text: written, step: 'builds' } })
    expect(screen.getByText('Finding its KQM builds')).toBeTruthy()
    expect(screen.getByText('the same as the rotation')).toBeTruthy()
    cleanup()
    now({ checking: { text: written, step: 'builds' }, team: true })
    expect(
      screen.getByText('Finding its builds from your inventory')
    ).toBeTruthy()
  })
  it('with none being checked: a quiet line in its place', () => {
    now({})
    expect(screen.getByText('Looking for the next good rotation')).toBeTruthy()
    expect(screen.queryByText('First rotation')).toBeNull()
    cleanup()
    now({ phase: 'firstBuilds' })
    expect(screen.getByText('Picking a rotation to start with')).toBeTruthy()
    expect(screen.queryByText('Last tried')).toBeNull()
  })
  it('the last ones tried: which look better, which do not fit, and no figures', () => {
    now({
      recent: [
        {
          text: written,
          opener: { text: `Neuvillette hE -> ${written}`, counted: true },
          as: 'better',
        },
        { text: 'Furina Q -> Neuvillette E', as: 'behind' },
        { text: 'Furina E -> Neuvillette Q', as: 'low' },
        { text: 'Furina E -> Neuvillette N3', as: 'out' },
      ],
    })
    expect(screen.getAllByText('looks better')).toHaveLength(1)
    expect(screen.getAllByText("doesn't fit")).toHaveLength(1)
    // (what is set up first, in front of the rotation)
    const setup = screen.getByTitle('Setup')
    expect(within(setup).getByText('hE')).toBeTruthy()
    expect(screen.queryByText(/%|DPS|\d\.\d/)).toBeNull()
  })
})

describe('a found rotation’s row', () => {
  const found = (
    text: string,
    dps: number,
    { time = 20, opener }: { time?: number; opener?: string } = {}
  ): FoundRotation => ({
    text,
    ...(opener && { opener: { text: opener, counted: true } }),
    dps,
    time,
    play: {
      text,
      dps,
      estimate: dps,
      time,
      er: { Furina: 150 },
      warnings: [],
    },
  })
  const yours = found(written, 100)
  const better = found('Furina E Q -> Neuvillette Q E N1 CA', 105, { time: 19 })
  const row = (over: Partial<Parameters<typeof CandidateRow>[0]> = {}) => {
    const props = {
      rotation: better,
      yours,
      tweaks: true,
      against: yours,
      names,
      team: true,
      defaultOpen: false,
      running: false,
      inUse: false,
      withBuilds: true,
      onUse: vi.fn(),
      onWrite: vi.fn(),
      ...over,
    }
    view(<CandidateRow {...props} />)
    return props
  }
  const unfold = () =>
    fireEvent.click(screen.getByRole('button', { expanded: false }))
  const use = () => screen.getByRole('button', { name: /^Use / })

  it('the best opens on its own: the rotation, its change and gain; Use takes it', () => {
    const { onUse } = row({ defaultOpen: true })
    expect(screen.getAllByRole('button', { expanded: true })[0]).toBeTruthy()
    expect(screen.getByText('+5.0%')).toBeTruthy()
    expect(screen.getByText('1.0 s shorter')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Use Neuvillette/ }))
    expect(onUse).toHaveBeenCalledWith(better)
    // (Use doesn't fold the row)
    expect(screen.getAllByRole('button', { expanded: true }).length).toBe(1)
  })
  it("leads with a member's own change, the order after it", () => {
    row({ rotation: found('Neuvillette Q E -> Furina E Q', 105) })
    expect(screen.getByText('Drops CA · Another order')).toBeTruthy()
  })
  it('of a search for any rotation: the whole rotation, and what it changes of yours once opened', () => {
    const { onUse } = row({ tweaks: false })
    expect(screen.getAllByText('N1')).toHaveLength(1)
    expect(screen.queryByText(/Adds/)).toBeNull()
    unfold()
    expect(screen.getAllByText('N1')).toHaveLength(1)
    expect(screen.getByText(/^Neuvillette: Adds N1/)).toBeTruthy()
    fireEvent.click(use())
    expect(onUse).toHaveBeenCalledWith(better)
  })
  it('the rotation in use has no Use', () => {
    row({ inUse: true })
    expect(screen.getByText('In use')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Use / })).toBeNull()
  })
  it('the others are one line until opened, and Use works folded, mid-search too', () => {
    const { onUse } = row({ running: true })
    expect(screen.queryByText('1.0 s shorter')).toBeNull()
    expect(screen.getByText('+5.0%')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Use Neuvillette/ }))
    expect(onUse).toHaveBeenCalledWith(better)
    // (Use doesn't open the row either)
    expect(screen.queryByText('1.0 s shorter')).toBeNull()
    unfold()
    expect(screen.getByText('1.0 s shorter')).toBeTruthy()
  })
  it('with nothing written: the rotation itself, and how far it is behind the best', () => {
    row({ yours: undefined, against: better })
    // (the best says nothing of a gain)
    expect(screen.queryByText(/%$/)).toBeNull()
    expect(screen.getAllByText('N1').length).toBeGreaterThan(0)
    cleanup()
    row({
      yours: undefined,
      rotation: found(better.text, 100),
      against: better,
    })
    expect(screen.getByText('−4.8%')).toBeTruthy()
  })
  it('its DPS and length as they are, and its clear time against yours', () => {
    row({
      rotation: { ...better, clear: 71.5 },
      yours: { ...yours, clear: 75 },
      defaultOpen: true,
    })
    expect(
      screen.getByText(
        (_, node) => node?.textContent === `${formatDamage(105, true)}DPS`
      )
    ).toBeTruthy()
    expect(screen.getAllByText('19.0 s').length).toBeGreaterThan(0)
    expect(screen.getByText('71.5 s clear (−3.5 s)')).toBeTruthy()
    expect(screen.getByLabelText('Furina').textContent).toBe('150%')
  })

  it('where the clear time counts, its gain is in seconds', () => {
    const slower = { ...yours, clear: 75 }
    // (less DPS, but the enemy falls sooner)
    row({
      rotation: { ...found(better.text, 98), clear: 71.5 },
      yours: slower,
      against: slower,
    })
    expect(screen.getByText('−3.5 s')).toBeTruthy()
    expect(screen.queryByText(/%$/)).toBeNull()
  })

  it('under the rotation, only what is set up first', () => {
    row({
      yours: undefined,
      rotation: found(better.text, 105, {
        opener: `Neuvillette hE -> ${better.text}`,
      }),
    })
    expect(screen.getByText('Setup')).toBeTruthy()
    expect(screen.getAllByText('hE')).toHaveLength(1)
    expect(screen.getAllByText('N1')).toHaveLength(1)
  })
  it('or all of the first rotation where its Bursts are left out', () => {
    row({
      yours: undefined,
      rotation: found(better.text, 105, {
        opener: 'Furina E -> Neuvillette E N1 CA',
      }),
    })
    expect(screen.getByText('First rotation')).toBeTruthy()
    expect(screen.queryByText('Setup')).toBeNull()
    expect(screen.getAllByText('N1')).toHaveLength(2)
  })
  it('nothing where it begins as it is written', () => {
    row({
      yours: undefined,
      rotation: found(better.text, 105, { opener: better.text }),
    })
    expect(screen.queryByText('Setup')).toBeNull()
    expect(screen.queryByText('First rotation')).toBeNull()
  })
  it('yours with another first rotation: that is what changes', () => {
    const rotation = found(written, 103, {
      opener: `Neuvillette hE -> ${written}`,
    })
    const { onUse } = row({ tweaks: false, rotation })
    expect(screen.getByText('Your rotation').parentElement?.textContent).toBe(
      'Your rotation with a better first rotation'
    )
    expect(screen.getByText('Setup')).toBeTruthy()
    expect(screen.queryByText('CA')).toBeNull()
    unfold()
    expect(screen.getByText('CA')).toBeTruthy()
    fireEvent.click(use())
    expect(onUse).toHaveBeenCalledWith(rotation)
  })
  it('a change of yours that begins otherwise too says both', () => {
    row({
      rotation: found(better.text, 105, {
        opener: `Neuvillette hE -> ${better.text}`,
      }),
      defaultOpen: true,
    })
    expect(screen.getByText(/^Adds N1/)).toBeTruthy()
    expect(screen.getByText('Setup')).toBeTruthy()
    expect(screen.getByText('Another first rotation')).toBeTruthy()
  })

  it('Use says whether its builds come with it, and that a search ends', () => {
    row()
    expect(
      screen.getByTitle(
        'Use this rotation with its builds: the tab shows this DPS.'
      )
    ).toBeTruthy()
    cleanup()
    row({ withBuilds: false, running: true })
    expect(
      screen.getByTitle(
        'Its builds were found with other settings: only the rotation is used. The search ends.'
      )
    ).toBeTruthy()
  })
  it('while it is being used: a spinner, and no second press', () => {
    const { onUse } = row({ using: 'this', defaultOpen: true })
    expect(use().getAttribute('aria-busy')).toBe('true')
    expect(use().textContent).toBe('')
    fireEvent.click(use())
    expect(onUse).not.toHaveBeenCalled()
    expect(
      isDisabled(screen.getByRole('button', { name: 'Open in the writer' }))
    ).toBe(true)
  })
  it('while another one is: its Use is off', () => {
    row({ using: 'other' })
    expect(isDisabled(use())).toBe(true)
    expect(use().textContent).toBe('Use')
  })
  it('opened: the way to the writer', () => {
    const { onWrite, onUse } = row()
    expect(
      screen.queryByRole('button', { name: 'Open in the writer' })
    ).toBeNull()
    unfold()
    fireEvent.click(screen.getByRole('button', { name: 'Open in the writer' }))
    expect(onWrite).toHaveBeenCalledWith(better)
    expect(onUse).not.toHaveBeenCalled()
  })
})
