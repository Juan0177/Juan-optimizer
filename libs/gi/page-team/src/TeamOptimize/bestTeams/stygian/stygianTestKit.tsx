// juanlab: three teams for Stygian Onslaught, what the tests of the mode share: the season's day, the teams, the page
import { stygianBosses } from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { ThemeProvider } from '@mui/material'
import type { RenderResult } from '@testing-library/react'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, expect, vi } from 'vitest'
import {
  button,
  database,
  findThreeTeams,
  loadRotationLibrary,
  row,
  theme,
} from '../dialogTestKit'
import { markAdded } from '../ownedCharacters'
import type { BestTeamRow } from '../searchRows'
import { entry, libraryOf, libraryTeam, TEXT } from '../testTeams'
import { StygianContent } from './StygianPage'
import type { FindThreeTeamsArgs } from './searchThree'
import type { ThreeOutcome, TrioRow } from './types'

/** Modelled, modelled, only HP ÷ DPS: the season of `TODAY` */
export const SHELL = 1014061
export const BLADE = 1012063
export const WOLF = 1009061
export const TAG = 'HP ÷ DPS'
export const TODAY = '2026-12-24'
export const KEY = 'juanlabBestTeams'
export const MAINS: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu']

export const onDay = (day: string) =>
  vi.setSystemTime(new Date(`${day}T12:00:00`))
beforeEach(() => {
  // (jsdom has none: the page's bottom bar is measured)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  )
  vi.useFakeTimers({ toFake: ['Date'] })
  onDay(TODAY)
  // (each of the built ones has a team as main, Hu Tao the best)
  loadRotationLibrary.mockResolvedValue(
    libraryOf(
      entry(libraryTeam, TEXT),
      entry(libraryTeam, TEXT, { main: 'Yelan', dps: 60000 }),
      entry(libraryTeam, TEXT, { main: 'Xingqiu', dps: 50000 })
    )
  )
  findThreeTeams.mockResolvedValue(three())
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

export const bossOf = (id: number) => stygianBosses.find((b) => b.id === id)!
export const TEAMS: Record<number, CharacterKey[]> = {
  [SHELL]: libraryTeam,
  [BLADE]: ['Chasca', 'Bennett', 'Furina', 'Ororon'],
  [WOLF]: ['Wanderer', 'Faruzan', 'Layla', 'Mona'],
}
export const trioRow = (
  id: number,
  seconds: number,
  over: Partial<TrioRow> = {},
  rowOver: Partial<BestTeamRow> = {}
): TrioRow => ({
  boss: bossOf(id),
  row: row({ members: TEAMS[id]!, ...rowOver }),
  seconds,
  settled: true,
  copies: [],
  unowned: [],
  alternatives: [],
  ...over,
})
export const noTeam = (id: number): TrioRow => ({
  boss: bossOf(id),
  settled: false,
  copies: [],
  unowned: [],
  alternatives: [],
})
export const threeRows = () => [
  trioRow(SHELL, 92),
  trioRow(BLADE, 108),
  trioRow(WOLF, 135),
]
export function three(over: Partial<ThreeOutcome> = {}): ThreeOutcome {
  return {
    rows: threeRows(),
    beaten: 2,
    // (not the sum of the times shown: it must never be read)
    total: 999,
    difficulty: 'fearless',
    worn: [],
    tried: 40,
    interrupted: false,
    budgetCut: false,
    without: [],
    ...over,
  }
}

export const mode = (name: string) =>
  screen.getByRole('radio', { name }) as HTMLButtonElement
export const ready = () =>
  waitFor(() => expect(button('Search').disabled).toBe(false))
/** The page, on the tests' database */
export const Page = (props: Parameters<typeof StygianContent>[0]) => (
  <StrictMode>
    <ThemeProvider theme={theme}>
      <DatabaseContext.Provider
        value={{ databases: [database], setDatabase: () => {}, database }}
      >
        <StygianContent {...props} />
      </DatabaseContext.Provider>
    </ThemeProvider>
  </StrictMode>
)
/** Opens it, its data read */
export async function openStygian(
  props: Parameters<typeof Page>[0] = {}
): Promise<RenderResult> {
  const view = render(<Page {...props} />)
  await ready()
  return view
}
export const results = () =>
  screen.getByRole('region', { name: 'The three teams' })
export const noResults = () =>
  expect(screen.queryByRole('region', { name: 'The three teams' })).toBeNull()
export const rows = () =>
  within(results())
    .getAllByRole('listitem')
    .filter((li) => within(li).queryByRole('heading', { level: 4 }))
export const rowAt = (i: number) => within(rows()[i]!)
export async function searchThree() {
  fireEvent.click(button('Search'))
  await waitFor(() =>
    expect(within(results()).getByText(/^Teams for /)).toBeTruthy()
  )
}
/** A search that ends when told to */
export function held() {
  let args!: FindThreeTeamsArgs
  let end!: (o: ThreeOutcome) => void
  let fail!: (e: Error) => void
  findThreeTeams.mockImplementation((a: FindThreeTeamsArgs) => {
    args = a
    return new Promise<ThreeOutcome>((resolve, reject) => {
      end = resolve
      fail = reject
    })
  })
  return {
    args: () => args,
    started: () => waitFor(() => expect(args).toBeTruthy()),
    end: (o: ThreeOutcome) => act(async () => end(o)),
    fail: (e: Error) => act(async () => fail(e)),
  }
}
export const saveButton = (name = 'Save the 3 teams') => button(name)
export const off = (el: HTMLElement) =>
  el.getAttribute('aria-disabled') === 'true'
export const described = (el: HTMLElement) =>
  document.getElementById(el.getAttribute('aria-describedby') ?? '')
    ?.textContent
/** Said by the results; near Save too, in the foot */
export const stale = () => screen.queryAllByText('Recalculate')[0] ?? null
export const bosses = () => screen.getByRole('list', { name: 'Bosses' })
/** Teams as a save makes them, each with a character that was not there */
export const makesTeams = (added: CharacterKey[] = []) =>
  vi.fn(async () => {
    for (const key of added) database.chars.getWithInitWeapon(key)
    markAdded(database, added)
    return [0, 1, 2].map(() =>
      database.teams.new({
        name: 'saved',
        loadoutData: libraryTeam.map((key) => ({
          teamCharId: database.teamChars.new(key),
        })),
      } as never)
    )
  })
