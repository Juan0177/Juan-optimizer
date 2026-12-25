// juanlab: find the best teams, what the dialog's tests share: the search mocked, the rows, the dialog
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { createTheme, ThemeProvider } from '@mui/material'
import type { RenderResult } from '@testing-library/react'
import {
  act,
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { StrictMode } from 'react'
import { useTranslation } from 'react-i18next'
import { afterEach, beforeEach, expect, vi } from 'vitest'
import { BestTeamsButton } from './BestTeamsButton'
import { BestTeamsDialog } from './BestTeamsDialog'
import type { BestTeamsOutcome, FindBestTeamsArgs } from './search'
import type { BestTeamRow } from './searchRows'
import type { ThreeOutcome } from './stygian/types'
import { built } from './testRuns'
import { entry, libraryOf, libraryTeam, TEXT, testDatabase } from './testTeams'

const mocks = vi.hoisted(() => ({
  findBestTeams: vi.fn(),
  findThreeTeams: vi.fn(),
  searchMainRolls: vi.fn(),
  loadRotationLibrary: vi.fn(),
  language: { now: 'en' },
}))
vi.mock('./search', () => ({ findBestTeams: mocks.findBestTeams }))
vi.mock('./stygian/searchThree', () => ({
  findThreeTeams: mocks.findThreeTeams,
}))
vi.mock('./mainRolls', () => ({ searchMainRolls: mocks.searchMainRolls }))
vi.mock('./rotationLibrary', () => ({
  loadRotationLibrary: mocks.loadRotationLibrary,
}))
// (the page's real English texts)
vi.mock('react-i18next', async (importOriginal) => {
  const { readFileSync } = await import('node:fs')
  const root = `${process.cwd().split('/libs/')[0]}/libs/gi`
  const read = (path: string) =>
    JSON.parse(readFileSync(`${root}/${path}`, 'utf8'))
  const texts: Record<string, unknown> = {
    juanlab: read('localization/assets/locales/en/juanlab.json'),
    page_team: read('localization/assets/locales/en/page_team.json'),
    charNames_gen: read('dm-localization/assets/locales/en/charNames_gen.json'),
    sheet_gen: read('dm-localization/assets/locales/en/sheet_gen.json'),
    stygian: read('localization/assets/locales/en/stygian.json'),
    weaponNames_gen: read(
      'dm-localization/assets/locales/en/weaponNames_gen.json'
    ),
  }
  const at = (ns: string, key: string) =>
    key
      .split('.')
      .reduce<unknown>(
        (o, part) => (o as Record<string, unknown> | undefined)?.[part],
        texts[ns]
      )
  const make = (spaces: string[]) => {
    const t = (
      key: string,
      a?: string | Record<string, unknown>,
      b?: Record<string, unknown>
    ) => {
      const [ns, name] = key.includes(':') ? key.split(':') : [undefined, key]
      const options = typeof a === 'object' ? a : b
      const found = (ns ? [ns] : spaces)
        .map((s) => at(s, name!))
        .find((v) => typeof v === 'string')
      let text = String(
        found ??
          (typeof a === 'string' ? a : (options?.['defaultValue'] ?? key))
      )
      for (const [k, v] of Object.entries(options ?? {}))
        text = text.replaceAll(`{{${k}}}`, String(v))
      return text
    }
    return {
      t,
      i18n: {
        t,
        get language() {
          return mocks.language.now
        },
        get resolvedLanguage() {
          return mocks.language.now
        },
      },
      ready: true,
    }
  }
  const made = new Map<string, ReturnType<typeof make>>()
  return {
    ...(await importOriginal<object>()),
    useTranslation: (ns: string | string[] = []) => {
      const spaces = [ns].flat()
      const id = spaces.join()
      if (!made.has(id)) made.set(id, make(spaces))
      return made.get(id)!
    },
  }
})
vi.mock('@genshin-optimizer/gi/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  CharacterSingleSelectionModal: ({
    show,
    onSelect,
  }: {
    show: boolean
    onSelect: (key: string) => void
  }) =>
    show ? (
      <>
        <button type="button" onClick={() => onSelect('Yelan')}>
          pick Yelan
        </button>
        <button type="button" onClick={() => onSelect('Furina')}>
          pick Furina
        </button>
        <button type="button" onClick={() => onSelect('HuTao')}>
          pick Hu Tao
        </button>
      </>
    ) : null,
  WeaponName: ({ weaponKey }: { weaponKey: string }) => <>{weaponKey}</>,
  ArtifactSetName: ({ setKey }: { setKey: string }) => <>{setKey}</>,
}))

// (finding a button among hundreds by its role is slow in jsdom)
vi.setConfig({ testTimeout: 30_000 })
configure({ asyncUtilTimeout: 10_000 })

// (from here: a test file's own import would come before the mock)
export const TheButton = BestTeamsButton
export const useTexts = (ns: string) => useTranslation(ns)
export const {
  findBestTeams,
  findThreeTeams,
  searchMainRolls,
  loadRotationLibrary,
} = mocks
/** (the texts stay English) */
export const setLanguage = (language: string) => {
  mocks.language.now = language
}
export const MAIN_ROLLS = {
  rolls: 28,
  raw: 27.6,
  clamped: false,
  useful: ['hp_'],
}

export let database: ArtCharDatabase
export let teamId: string
export let onClose: ReturnType<typeof vi.fn>

beforeEach(() => {
  localStorage.clear()
  setLanguage('en')
  const made = testDatabase()
  database = made.database
  teamId = made.team(libraryTeam, TEXT)
  // (Layla is not owned; Zhongli is, without gear)
  for (const key of ['HuTao', 'Yelan', 'Xingqiu'] as const) built(database, key)
  database.chars.getWithInitWeapon('Zhongli')
  onClose = vi.fn()
  searchMainRolls.mockResolvedValue(MAIN_ROLLS)
  loadRotationLibrary.mockResolvedValue(libraryOf(entry(libraryTeam, TEXT)))
  findBestTeams.mockResolvedValue(outcome())
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

export const row = (over: Partial<BestTeamRow> = {}): BestTeamRow =>
  ({
    members: libraryTeam,
    dps: 84200,
    total: 1684000,
    seconds: 20,
    stage: 'full',
    rotation: {
      text: TEXT,
      opener: '',
      kind: 'library',
      source: {
        name: 'KQM database',
        url: 'https://db.kqm.gg/db/abcdef',
        author: 'someone',
      },
    },
    timing: '',
    sources: {
      HuTao: { kind: 'own', from: 'equipped' },
      Yelan: { kind: 'own', from: 'equipped' },
      Xingqiu: { kind: 'own', from: 'equipped' },
      Zhongli: { kind: 'tc', rolls: 14, asked: 28 },
    },
    erShort: [],
    gear: {},
    overCap: [],
    current: false,
    standard: { rolls: 28 },
    result: {
      constellations: { HuTao: 1, Yelan: 0, Xingqiu: 6, Zhongli: 2 },
      builds: {
        // (an own member's: its weapon and sets, a placeholder main stat, no rolls)
        HuTao: {
          weapon: { key: 'BlackTassel', refinement: 1 },
          sets: {},
          mains: { sands: 'def_', goblet: 'def_', circlet: 'def_' },
          rolls: {},
        },
        Zhongli: {
          weapon: { key: 'FavoniusLance', refinement: 3 },
          sets: { TenacityOfTheMillelith: 4 },
          mains: { sands: 'hp_', goblet: 'hp_', circlet: 'critRate_' },
          rolls: { hp_: 14 },
        },
      },
      energyRecharge: {
        HuTao: { target: 100, minimum: 100, value: 100 },
        Yelan: { target: 100, minimum: 180, value: 164 },
        Xingqiu: { target: 100, minimum: 180, value: 201.4 },
        Zhongli: { target: 100, minimum: 130, value: 131 },
      },
    },
    ...over,
  }) as unknown as BestTeamRow
export const second = () =>
  row({
    dps: 81927,
    current: true,
    members: ['HuTao', 'Yelan', 'Furina', 'Zhongli'],
  })
export const third = () =>
  row({
    dps: 79400,
    members: ['HuTao', 'Yelan', 'Xingqiu', 'Layla'],
    rotation: {
      text: TEXT,
      opener: '',
      kind: 'adapted',
      source: { name: 'Hu Tao | Yelan | Xingqiu | Zhongli' },
      adaptedFrom: libraryTeam,
    },
  })
/** The open team has other members */
export const openTeamIs = (members: BestTeamRow['members']) =>
  database.teams.set(teamId, (team) => {
    team.loadoutData = members.map((key, i) => ({
      ...team.loadoutData[i]!,
      teamCharId: database.teamChars.new(key),
    }))
  })

export function outcome(
  over: Partial<BestTeamsOutcome> = {}
): BestTeamsOutcome {
  return {
    rows: [row(), second(), third()],
    tried: 37,
    left: {
      noRotation: 0,
      conflicts: 0,
      failed: 0,
      noWeapon: 0,
      notTried: 0,
      outOfTime: 0,
    },
    interrupted: false,
    budgetCut: false,
    close: 0,
    rollKey: 'main:custom:28',
    ...over,
  }
}

export const theme = createTheme({
  palette: {
    mode: 'dark',
    ...Object.fromEntries(
      [
        'contentLight',
        'contentNormal',
        'contentDark',
        'anemo',
        'geo',
        'electro',
        'hydro',
        'pyro',
        'cryo',
        'dendro',
      ].map((k) => [k, { main: '#888888' }])
    ),
  },
})
export function Dialog({
  open = true,
  onSave,
  team = teamId,
  kqm = true,
  onSaveThree,
  onOpenTeam,
}: {
  open?: boolean
  team?: string
  kqm?: boolean
  onSave?: (row: BestTeamRow) => void | Promise<void>
  onSaveThree?: (outcome: ThreeOutcome) => Promise<string[]>
  onOpenTeam?: (teamId: string) => void
}) {
  return (
    <StrictMode>
      <ThemeProvider theme={theme}>
        <DatabaseContext.Provider
          value={{ databases: [database], setDatabase: () => {}, database }}
        >
          <BestTeamsDialog
            open={open}
            onClose={onClose}
            teamId={team}
            kqm={kqm}
            onSave={onSave}
            onSaveThree={onSaveThree}
            onOpenTeam={onOpenTeam}
          />
        </DatabaseContext.Provider>
      </ThemeProvider>
    </StrictMode>
  )
}
/** Opens it and waits for the main's rolls */
export async function open(
  props: Parameters<typeof Dialog>[0] = {}
): Promise<RenderResult> {
  const view = render(<Dialog {...props} />)
  await waitFor(() => expect(button('Search').disabled).toBe(false))
  return view
}
export const button = (name: string | RegExp) =>
  screen.getByRole('button', { name }) as HTMLButtonElement
export const rollSelect = () => screen.getByLabelText('TC build rolls')
export async function choose(name: string) {
  fireEvent.mouseDown(rollSelect())
  const option = screen
    .getAllByRole('option')
    .find((o) => o.textContent!.startsWith(name))!
  fireEvent.click(option)
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())
}
export const results = () => screen.getByRole('region', { name: 'Top 5' })
export const rows = () => within(results()).getAllByRole('listitem')
export async function search() {
  fireEvent.click(button('Search'))
  await waitFor(() => expect(rows().length).toBeGreaterThan(0))
}
/** A search that ends when told to */
export function heldSearch() {
  let args!: FindBestTeamsArgs
  let end!: (o: BestTeamsOutcome) => void
  let fail!: (e: Error) => void
  findBestTeams.mockImplementation((a: FindBestTeamsArgs) => {
    args = a
    return new Promise<BestTeamsOutcome>((resolve, reject) => {
      end = resolve
      fail = reject
    })
  })
  return {
    args: () => args,
    end: (o: BestTeamsOutcome) => act(async () => end(o)),
    fail: (e: Error) => act(async () => fail(e)),
  }
}
