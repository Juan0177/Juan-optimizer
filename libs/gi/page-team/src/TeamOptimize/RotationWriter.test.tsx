// @vitest-environment jsdom
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { createTheme, ThemeProvider } from '@mui/material'
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { afterEach, expect, it, vi } from 'vitest'
import { changeBurstCadence, useDraftEnergy } from './draftEnergy'
import * as kqmEnergy from './kqmEnergy'
import { useRotationWriter } from './RotationWriter'
import { applySavedRotation, simTeamFor } from './rotationReplay'
import {
  manualAttacksKey,
  openerKey,
  rotationIdOf,
  setWrittenRotation,
  storageKey,
  writeStored,
  writtenRotationOf,
} from './rotationStore'
import { TeamEnergySync } from './TeamEnergy'
import { replayTeam } from './tests/replayTeam'
import type { TimelineEnergy } from './useEnergyTimeline'
import { kqmRotationSetUp, useTeamOpt } from './useTeamOpt'

vi.mock('./MemberAvatar', () => ({ MemberAvatar: () => null }))
vi.mock('./TimelineFigures', () => ({
  useMomentFigures: () => ({}),
  useTimelineFigures: () => ({}),
}))
vi.mock('./RotationTimeline', async () => ({
  ...(await vi.importActual<object>('./laneColors')),
  SHORT_SCREEN: '(max-height: 520px)',
  RotationTimeline: ({ energy }: { energy?: TimelineEnergy }) => (
    <span data-testid="er-target">{energy?.need.Columbina}</span>
  ),
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const keys: CharacterKey[] = ['Columbina', 'Linnea', 'Zibai', 'Illuga']
const text =
  'Linnea E -> Columbina E Q? -> Illuga Q E -> Zibai E N1 Q N4 E N4 E N4 E'
const opener =
  'Linnea E -> Columbina E -> Illuga E -> Zibai E N1 Q N4 E N4 E N4 E'
// (each ER measurement is several full plays: on a loaded machine, beside other test files, it can
// take seconds)
const SETTLED = { timeout: 20_000 }

it('keeps the draft and remeasures its Burst frequency independently of the saved Q?', async () => {
  const i18n = createInstance()
  await i18n.init({
    lng: 'en',
    resources: {
      en: { charNames_gen: Object.fromEntries(keys.map((k) => [k, k])) },
    },
  })
  const { members, teamId, database } = replayTeam(keys, text)
  database.teams.set(teamId, { fightSettings: { fullEnergy: false } })
  setWrittenRotation(database, teamId, {
    text,
    opener,
    timing: JSON.stringify({ edits: {}, rotations: 6, countOpener: true }),
  })
  expect(applySavedRotation(database, teamId, { i18n, gender: 'F' })).toBe(true)
  function Editor() {
    const [teamOpt, setTeamOpt] = useTeamOpt(teamId)
    const writer = useRotationWriter({ teamId, members, setTeamOpt })
    return (
      <>
        <TeamEnergySync {...{ teamId, members, teamOpt, setTeamOpt }} />
        <button type="button" onClick={writer.openWriter}>
          Open writer
        </button>
        {writer.element}
      </>
    )
  }
  render(
    <DatabaseContext.Provider
      value={{ database, databases: [database], setDatabase: vi.fn() }}
    >
      <I18nextProvider i18n={i18n}>
        <ThemeProvider theme={createTheme({ palette: { mode: 'dark' } })}>
          <Editor />
        </ThemeProvider>
      </I18nextProvider>
    </DatabaseContext.Provider>
  )
  fireEvent.click(screen.getByText('Open writer'))
  const chip = (value: string) =>
    screen.findByRole(
      'button',
      {
        name: new RegExp('Columbina Burst.*' + value),
      },
      SETTLED
    )
  const choose = async (button: HTMLElement, name: RegExp) => {
    fireEvent.click(button)
    expect(screen.getByRole('menuitemradio', { checked: true })).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitemradio', { name }))
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  }
  await chip('Auto · Every 2nd')
  const input = screen.getByRole('textbox', {
    name: 'Rotation',
  }) as HTMLTextAreaElement
  const draft = text.replace('Q?', 'Q')
  fireEvent.change(input, { target: { value: draft } })
  await choose(await chip('Auto · Every$'), /^Every rotation$/)
  await chip('Fixed · Every$')
  const checkDraft = async (every: number) => {
    await waitFor(() => {
      expect(screen.queryByText('Updating ER…')).toBeNull()
      expect(database.teams.get(teamId)?.teamOpt?.energyRotation).toBeTruthy()
      const target = Number(screen.getByTestId('er-target').textContent)
      if (every === 1) expect(target).toBeGreaterThan(250)
      else {
        expect(target).toBeGreaterThan(100)
        expect(target).toBeLessThan(200)
      }
    }, SETTLED)
    expect(input.value).toBe(draft)
    expect(screen.getByRole('button', { name: 'Discard draft' })).toBeTruthy()
    expect(writtenRotationOf(database, teamId)).toMatchObject({ text, opener })
  }
  await checkDraft(1)
  await choose(await chip('Fixed · Every$'), /Every 2nd/)
  await chip('Fixed · Every 2nd')
  await checkDraft(2)
  await choose(await chip('Fixed · Every 2nd'), /Auto/)
  await chip('Auto · Every$')
  await checkDraft(1)
  fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }))
  await chip('Auto · Every 2nd')
  expect(input.value).toBe(text)
}, 120_000)

it('cancels outdated KQM previews and ignores a late Auto response after a fixed choice', async () => {
  vi.useFakeTimers()
  const { members, teamId, database, setTeamOpt } = replayTeam(keys, text)
  setTeamOpt(kqmRotationSetUp)
  setTeamOpt((o) => {
    o.kqm!.energySource = 'calculator'
    o.kqm!.energyCalculator = defaultEnergyCalculator(keys)
  })
  const applied = { text, opener, timing: { edits: {} }, frameData: {} }
  const draft = { ...applied, text: text.replace('Q?', 'Q') }
  const ownTeam = simTeamFor(
    members,
    database,
    database.teams.get(teamId)?.teamOpt?.kqm
  )
  const names = keys.map((characterKey) => ({
    characterKey,
    name: characterKey,
  }))
  const cancel = vi.fn()
  type Result = Awaited<
    ReturnType<typeof kqmEnergy.kqmRotationEnergyInBackground>['result']
  >
  let finishAuto!: (value: Result) => void
  const job = vi
    .spyOn(kqmEnergy, 'kqmRotationEnergyInBackground')
    .mockReturnValueOnce({
      cancel,
      result: new Promise<Result>((resolve) => {
        finishAuto = resolve
      }),
    })
    .mockReturnValueOnce({
      cancel: vi.fn(),
      result: Promise.resolve({ energy: { members: {} } }),
    })
  const { result } = renderHook(
    () => {
      const [teamOpt] = useTeamOpt(teamId)
      return useDraftEnergy({
        teamId,
        members,
        names,
        ownTeam,
        kqm: teamOpt.kqm,
        draft,
        applied,
      })
    },
    {
      wrapper: ({ children }) => (
        <DatabaseContext.Provider
          value={{ database, databases: [database], setDatabase: vi.fn() }}
        >
          {children}
        </DatabaseContext.Provider>
      ),
    }
  )
  await act(() => vi.advanceTimersByTimeAsync(300))
  expect(job).toHaveBeenCalledTimes(1)
  act(() => setTeamOpt(changeBurstCadence(true, 'Columbina', 1)))
  act(() => setTeamOpt(changeBurstCadence(true, 'Columbina', 2)))
  expect(cancel).toHaveBeenCalledOnce()
  expect(result.current.burstEvery?.Columbina).toBe(2)
  expect(result.current.energy).toBe('stale')
  await act(() => vi.advanceTimersByTimeAsync(300))
  expect(job).toHaveBeenCalledTimes(2)
  expect(job.mock.calls[1]?.at(-1)).toEqual({ Columbina: 2 })
  expect(result.current.energy).toMatchObject({ burstEvery: { Columbina: 2 } })
  await act(async () =>
    finishAuto({ energy: { members: { Columbina: { burstEvery: 1 } } } })
  )
  expect(result.current.energy).toMatchObject({ burstEvery: { Columbina: 2 } })
  expect(database.teams.get(teamId)?.teamOpt?.energyCalculator).toBeUndefined()
})

it.each([
  false,
  true,
])('never waits for an ER update its tab will not make: attacks edited by hand (KQM %s)', (kqm) => {
  const { members, teamId, database, setTeamOpt } = replayTeam(keys, text)
  if (kqm) setTeamOpt(kqmRotationSetUp)
  setTeamOpt((o) => {
    const tab = kqm ? o.kqm! : o
    tab.energySource = 'calculator'
    tab.energyCalculator = defaultEnergyCalculator(keys)
    delete tab.energyRotation
  })
  // (the tab plays its attacks as they are: Automatic ER works out nothing, `energyRotation` stays unset)
  writeStored(database, manualAttacksKey(rotationIdOf(teamId, kqm)), '1')
  const applied = { text, opener: '', timing: { edits: {} }, frameData: {} }
  const ownTeam = simTeamFor(members, database)
  const names = keys.map((characterKey) => ({
    characterKey,
    name: characterKey,
  }))
  const { result } = renderHook(
    () => {
      const [teamOpt] = useTeamOpt(teamId)
      return useDraftEnergy({
        teamId,
        members,
        names,
        ownTeam,
        kqm: kqm ? teamOpt.kqm : undefined,
        draft: applied,
        applied,
      })
    },
    {
      wrapper: ({ children }) => (
        <DatabaseContext.Provider
          value={{ database, databases: [database], setDatabase: vi.fn() }}
        >
          {children}
        </DatabaseContext.Provider>
      ),
    }
  )
  expect(result.current.pending).toBe(false)
  expect(result.current.energy).toBeUndefined()
})

it("offers the other tab's rotation while nothing is written, and copies it in", async () => {
  const i18n = createInstance()
  await i18n.init({
    lng: 'en',
    resources: {
      en: { charNames_gen: Object.fromEntries(keys.map((k) => [k, k])) },
    },
  })
  const { members, teamId, database } = replayTeam(keys, text)
  const kqmRid = rotationIdOf(teamId, true)
  writeStored(database, storageKey(kqmRid), text)
  writeStored(database, openerKey(kqmRid), opener)
  function Editor() {
    const [, setTeamOpt] = useTeamOpt(teamId)
    const writer = useRotationWriter({ teamId, members, setTeamOpt })
    return (
      <>
        <button type="button" onClick={writer.openWriter}>
          Open writer
        </button>
        {writer.element}
      </>
    )
  }
  render(
    <DatabaseContext.Provider
      value={{ database, databases: [database], setDatabase: vi.fn() }}
    >
      <I18nextProvider i18n={i18n}>
        <ThemeProvider theme={createTheme({ palette: { mode: 'dark' } })}>
          <Editor />
        </ThemeProvider>
      </I18nextProvider>
    </DatabaseContext.Provider>
  )
  fireEvent.click(screen.getByText('Open writer'))
  const copy = await screen.findByRole('button', {
    name: 'Copy from KQM Theorycrafting',
  })
  fireEvent.click(copy)
  const input = screen.getByRole('textbox', {
    name: 'Rotation',
  }) as HTMLTextAreaElement
  await waitFor(() => expect(input.value).toBe(text))
  expect(
    screen.queryByRole('button', { name: 'Copy from KQM Theorycrafting' })
  ).toBeNull()
}, 60_000)

it('names Stamina, not a cooldown, as what a rotation of Charged Attacks waits for', async () => {
  const pair: CharacterKey[] = ['Barbara', 'Bennett']
  const i18n = createInstance()
  await i18n.init({
    lng: 'en',
    resources: {
      en: { charNames_gen: Object.fromEntries(pair.map((k) => [k, k])) },
    },
  })
  const rotation = 'Barbara 6[N1 CA] -> Bennett N1'
  const { members, teamId, database } = replayTeam(pair, rotation)
  function Editor() {
    const [, setTeamOpt] = useTeamOpt(teamId)
    const writer = useRotationWriter({ teamId, members, setTeamOpt })
    return (
      <>
        <button type="button" onClick={writer.openWriter}>
          Open writer
        </button>
        {writer.element}
      </>
    )
  }
  render(
    <DatabaseContext.Provider
      value={{ database, databases: [database], setDatabase: vi.fn() }}
    >
      <I18nextProvider i18n={i18n}>
        <ThemeProvider theme={createTheme({ palette: { mode: 'dark' } })}>
          <Editor />
        </ThemeProvider>
      </I18nextProvider>
    </DatabaseContext.Provider>
  )
  fireEvent.click(screen.getByText('Open writer'))
  fireEvent.change(screen.getByRole('textbox', { name: 'Rotation' }), {
    target: { value: rotation },
  })
  await screen.findByText(/^Waits \d+\.\d s per rotation$/, {}, SETTLED)
  expect(screen.getByText('Not enough Stamina')).toBeTruthy()
  expect(screen.queryByText('Not ready in time')).toBeNull()
  expect(screen.getByLabelText(/^The party has 240 Stamina/)).toBeTruthy()
}, 60_000)
