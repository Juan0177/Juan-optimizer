// @vitest-environment jsdom

import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { theme } from '@genshin-optimizer/gi/theme'
import { ThemeProvider } from '@mui/material'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import i18next from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { EnkaImportDialog } from './EnkaImportDialog'

const i18n = i18next.createInstance()
void i18n.use(initReactI18next).init({
  lng: 'en',
  resources: {},
  react: { useSuspense: false },
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const BENNETT = 10000032
const showcase = {
  avatarInfoList: [
    {
      avatarId: BENNETT,
      propMap: { 1002: { val: '6' }, 4001: { val: '90' } },
      equipList: [],
    },
  ],
}

const databaseWith = (...characters: ('HuTao' | 'Sucrose')[]) => {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of characters) database.chars.getWithInitWeapon(key)
  database.teams.new({ name: characters.join() })
  return database
}

it('imports into the player’s own database from a shared team, and into that team', async () => {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(showcase)))
  const own = databaseWith('HuTao')
  const shared = databaseWith('Sucrose')
  const { storage } = own
  const setDatabase = vi.fn()
  const refuse = vi.fn()
  const context = { databases: [own], database: own, setDatabase }
  render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <DatabaseContext.Provider
            value={{
              ...context,
              database: shared,
              setDatabase: refuse,
              own: context,
            }}
          >
            <EnkaImportDialog onClose={() => {}} />
          </DatabaseContext.Provider>
        </MemoryRouter>
      </I18nextProvider>
    </ThemeProvider>
  )
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: '700000001' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Fetch' }))
  fireEvent.click(await screen.findByRole('button', { name: /^Import / }))
  await waitFor(() => expect(setDatabase).toHaveBeenCalled())
  expect(refuse).not.toHaveBeenCalled()

  const [slot, imported] = setDatabase.mock.calls[0] as [
    number,
    ArtCharDatabase,
  ]
  expect(slot).toBe(0)
  expect(imported.storage).toBe(storage)
  expect(imported.teams.values.map(({ name }) => name)).toEqual(['HuTao'])
  expect([...imported.chars.keys].sort()).toEqual(['Bennett', 'HuTao'])
  await waitFor(() =>
    expect([...shared.chars.keys].sort()).toEqual(['Bennett', 'Sucrose'])
  )
  expect(shared.teams.values.map(({ name }) => name)).toEqual(['Sucrose'])
})
