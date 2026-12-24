// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createTestDBStorage } from '@genshin-optimizer/common/database'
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
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import PageArchive from '.'

vi.mock('@genshin-optimizer/gi/char-cards', () => ({ splash: () => '' }))

const texts = (lib: string, ...namespaces: string[]) =>
  namespaces.map((ns) => [
    ns,
    JSON.parse(
      readFileSync(
        join(__dirname, '../..', lib, `assets/locales/en/${ns}.json`),
        'utf8'
      )
    ),
  ])
const i18n = i18next.createInstance()
void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  resources: {
    en: Object.fromEntries([
      ...texts('localization', 'ui', 'page_weapon', 'sheet'),
      ...texts(
        'dm-localization',
        'weaponNames_gen',
        'artifactNames_gen',
        'statKey_gen',
        'weapon_AquaSimulacra_gen',
        'artifact_GoldenTroupe_gen'
      ),
    ]),
  },
  initImmediate: false,
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
})

beforeAll(() => {
  // juanlab: il sito parte in italiano (gi/i18n lo salva in localStorage), questi test leggono l'inglese
  localStorage.setItem('i18nextLng', 'en')
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})
afterEach(cleanup)

function open(tab: string) {
  const database = new ArtCharDatabase(1, createTestDBStorage('go'))
  render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <DatabaseContext.Provider
          value={{
            databases: [database],
            database,
            setDatabase: () => {},
          }}
        >
          <MemoryRouter initialEntries={[`/archive/${tab}`]}>
            <Routes>
              <Route path="/archive/*" element={<PageArchive />} />
            </Routes>
          </MemoryRouter>
        </DatabaseContext.Provider>
      </I18nextProvider>
    </ThemeProvider>
  )
  return database
}
const tiles = () =>
  [...document.querySelectorAll<HTMLElement>('[data-weapon-tile]')].map(
    (tile) => tile.textContent ?? ''
  )
const search = (text: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: /^Search/ }), {
    target: { value: text },
  })

describe('the Archive', () => {
  it('sorts weapons by their numbers', () => {
    const database = open('weapons')
    const atk = () => Number(/ATK (\d+)/.exec(tiles()[0])?.[1])
    const by = (sortOrder: 'asc' | 'desc') =>
      act(() =>
        database.displayArchive.set({
          weapon: {
            ...database.displayArchive.get().weapon,
            sortOrderBy: 'main',
            sortOrder,
          },
        })
      )
    by('desc')
    expect(atk()).toBe(741)
    by('asc')
    expect(atk()).toBe(185)
  })

  it('finds a weapon by name, and clears the search', async () => {
    open('weapons')
    const all = tiles().length
    search('aqua sim')
    await waitFor(() => expect(tiles()).toHaveLength(1))
    expect(tiles()[0]).toContain('Aqua Simulacra')
    search('no such weapon')
    await screen.findByText('No matching weapons')
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(tiles()).toHaveLength(all))
  })

  it('shows a weapon’s passive at the refinement picked', async () => {
    open('weapons')
    search('aqua sim')
    await waitFor(() => expect(tiles()).toHaveLength(1))
    fireEvent.click(document.querySelector('[data-weapon-tile]') as Element)
    const window = within(await screen.findByRole('dialog'))
    expect(window.getByText('16%')).toBeTruthy()
    fireEvent.click(window.getByRole('button', { name: 'R5' }))
    expect(window.getByText('32%')).toBeTruthy()
  })

  it('finds a set by what it does', async () => {
    open('artifacts')
    search('cleared 2s after taking')
    await waitFor(() =>
      expect(
        screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
      ).toEqual(['Golden Troupe'])
    )
  })
})
