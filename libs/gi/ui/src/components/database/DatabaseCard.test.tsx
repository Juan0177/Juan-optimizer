// @vitest-environment jsdom

import { DB_SLOTS, SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { theme } from '@genshin-optimizer/gi/theme'
import { ThemeProvider } from '@mui/material'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import i18next from 'i18next'
import { StrictMode, useState } from 'react'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import settings from '../../../../localization/assets/locales/en/settings.json'
import { DatabaseCard } from './DatabaseCard'

const i18n = i18next.createInstance()
void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  ns: ['settings'],
  defaultNS: 'settings',
  resources: { en: { settings } },
  initImmediate: false,
})

function Page({
  all,
  readOnly,
  used: usedFirst = 0,
}: {
  all: ArtCharDatabase[]
  readOnly: boolean
  used?: number
}) {
  const [databases, setDatabases] = useState(all)
  const [used, setUsed] = useState(usedFirst)
  return (
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <DatabaseContext.Provider
          value={{
            databases,
            database: databases[used],
            setDatabase: (index, database) => {
              setDatabases((old) =>
                old.map((db, i) => (i === index ? database : db))
              )
              setUsed(index)
            },
          }}
        >
          <DatabaseCard readOnly={readOnly} />
        </DatabaseContext.Provider>
      </I18nextProvider>
    </ThemeProvider>
  )
}
function renderCard(
  database: ArtCharDatabase,
  readOnly = false,
  wrapper?: typeof StrictMode
) {
  const all = DB_SLOTS.map((slot) =>
    slot === database.dbIndex
      ? database
      : new ArtCharDatabase(slot, new SandboxStorage())
  )
  render(<Page all={all} readOnly={readOnly} />, { wrapper })
}
/** The card of each database, by its name field */
const names = () =>
  screen.getAllByRole<HTMLInputElement>('textbox', { name: 'Database name' })
const card = (i: number) => names()[i].closest<HTMLElement>('.MuiCard-root')!
const button = (i: number, name: string) =>
  within(card(i)).getByRole<HTMLButtonElement>('button', { name })
const teamsCount = () =>
  [
    ...screen.getAllByText('Teams')[0].parentElement!.querySelectorAll('dd'),
  ].map((x) => x.textContent)

afterEach(cleanup)

describe('DatabaseCard team count', () => {
  it('counts the teams the Teams tab lists and the hidden variants apart', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const original = database.teams.new({ name: 'Original' })
    database.teams.new({ name: 'Version', versionOf: original })
    database.teams.new({
      name: 'Pinned',
      versionOf: original,
      showInTeams: true,
    })
    database.teams.new({ name: 'Other' })
    renderCard(database)
    expect(teamsCount()).toEqual(['3', '+ 1 variant'])
  })

  it('shows no variants part when none are hidden, and follows a variant pinned to Teams', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const original = database.teams.new({ name: 'Original' })
    const version = database.teams.new({ name: 'Version', versionOf: original })
    renderCard(database)
    expect(teamsCount()).toEqual(['1', '+ 1 variant'])
    act(() => {
      database.teams.set(version, { showInTeams: true })
    })
    expect(teamsCount()).toEqual(['2'])
  })
})

describe('an action that fails', () => {
  it('says so on the card, until it is tried again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const writeText = vi
      .fn<(text: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error('not allowed'))
      .mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    const database = new ArtCharDatabase(1, new SandboxStorage())
    database.chars.set('Amber', { key: 'Amber', level: 20 })
    renderCard(database)
    fireEvent.click(button(0, 'Clipboard'))
    expect((await within(card(0)).findByRole('alert')).textContent).toContain(
      'couldn’t be copied'
    )
    fireEvent.click(button(0, 'Clipboard'))
    await waitFor(() => expect(button(0, 'Copied')).toBeTruthy())
    expect(within(card(0)).queryByRole('alert')).toBeNull()
    vi.restoreAllMocks()
  })

  it('keeps the database in use when the swap can’t be saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const database = new ArtCharDatabase(1, new SandboxStorage())
    vi.spyOn(database, 'toExtraLocalDBAsync').mockRejectedValue(
      new Error('no space')
    )
    renderCard(database)
    fireEvent.click(button(2, 'Swap'))
    expect((await within(card(2)).findByRole('alert')).textContent).toContain(
      'couldn’t be saved'
    )
    expect(within(card(0)).getByText('Current database')).toBeTruthy()
    vi.restoreAllMocks()
  })
})

describe('the databases', () => {
  it('has nothing to copy, download or delete in an empty one', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    database.chars.set('Amber', { key: 'Amber', level: 20 })
    renderCard(database)
    const off = (i: number) =>
      within(card(i))
        .getAllByRole<HTMLButtonElement>('button')
        .filter((x) => x.disabled)
        .map((x) => x.textContent)
    expect(off(0)).toEqual([])
    for (const i of [1, 2, 3])
      expect(off(i)).toEqual(['Clipboard', 'Download', 'Delete'])
    expect(within(card(0)).getByText('Current database')).toBeTruthy()
    expect(within(card(0)).queryByRole('button', { name: 'Swap' })).toBeNull()
  })

  it('swaps another in, and keeps the one that was in use', async () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    database.chars.set('Amber', { key: 'Amber', level: 20 })
    // (as on a development server: mounted twice)
    renderCard(database, false, StrictMode)
    fireEvent.click(button(2, 'Swap'))
    await waitFor(() =>
      expect(within(card(2)).getByText('Current database')).toBeTruthy()
    )
    expect(names().map((x) => x.value)).toEqual([
      'Database 1',
      'Database 2',
      'Database 3',
      'Database 4',
    ])
    const characters = within(card(0)).getByText('Characters').parentElement
    expect(characters?.querySelector('dd')?.textContent).toBe('1')
    expect(button(0, 'Swap').disabled).toBe(false)
  })

  it('renames one where its name stands, and never to nothing', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    renderCard(database)
    fireEvent.change(names()[0], { target: { value: '  Main account ' } })
    fireEvent.blur(names()[0])
    expect(database.dbMeta.get().name).toBe('Main account')
    expect(names()[0].value).toBe('Main account')
    fireEvent.change(names()[0], { target: { value: ' ' } })
    fireEvent.blur(names()[0])
    expect(database.dbMeta.get().name).toBe('Main account')
    expect(names()[0].value).toBe('Main account')
  })
})

describe('more than four databases', () => {
  const values = () => names().map((x) => x.value)
  const first = ['Database 1', 'Database 2', 'Database 3', 'Database 4']
  const addButton = () =>
    screen.queryByRole('button', { name: /^Add a database/ })

  it('can be added one by one, up to ten', () => {
    renderCard(new ArtCharDatabase(1, new SandboxStorage()))
    expect(values()).toEqual(first)
    expect(addButton()?.textContent).toContain('4/10')
    fireEvent.click(addButton()!)
    expect(values()).toEqual([...first, 'Database 5'])
    expect(button(4, 'Upload').disabled).toBe(false)
    for (let i = 0; i < 5; i++) fireEvent.click(addButton()!)
    expect(values().slice(4)).toEqual(
      [5, 6, 7, 8, 9, 10].map((slot) => `Database ${slot}`)
    )
    expect(addButton()).toBeNull()
  })

  it('are there when they have data, a name or are in use, and one emptied stays till the page is left', async () => {
    const all = DB_SLOTS.map(
      (slot) => new ArtCharDatabase(slot, new SandboxStorage())
    )
    all[6].chars.set('Amber', { key: 'Amber', level: 20 })
    all[7].dbMeta.set({ name: 'Second account' })
    render(<Page all={all} readOnly={false} used={9} />)
    const shown = [...first, 'Database 7', 'Second account', 'Database 10']
    expect(values()).toEqual(shown)
    act(() => all[6].clear())
    fireEvent.click(addButton()!)
    expect(values()).toEqual([
      ...first,
      'Database 5',
      'Database 7',
      'Second account',
      'Database 10',
    ])
    cleanup()
    render(<Page all={all} readOnly={false} used={9} />)
    expect(values()).toEqual([...first, 'Second account', 'Database 10'])
  })
})

describe('the crash screen’s databases', () => {
  it('offers the ones with data to download or copy, and nothing else', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    database.teams.new({ name: 'Mine' })
    renderCard(database, true)
    expect(
      screen.getAllByRole('button').map((x) => x.textContent?.trim())
    ).toEqual(['Clipboard', 'Download'])
    cleanup()
    renderCard(database)
    expect(screen.getAllByRole('button', { name: 'Upload' })).toHaveLength(4)
  })
})
