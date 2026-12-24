import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { theme } from '@genshin-optimizer/gi/theme'
import { ConfirmHost, UndoToastHost } from '@genshin-optimizer/gi/ui'
import { ThemeProvider } from '@mui/material'
import { act, render, waitFor } from '@testing-library/react'
import i18next from 'i18next'
import type { ReactNode } from 'react'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect } from 'vitest'
import PageTeam from '..'

const FOLDERS = ['gi/localization', 'gi/dm-localization', 'common/localization']
  .map((lib) => join(__dirname, '../../../..', lib, 'assets/locales/en'))
  .map((folder) => ({ folder, files: readdirSync(folder) }))
/** The site's English texts whose names pass */
const texts = (wanted: (namespace: string) => boolean) =>
  FOLDERS.flatMap(({ folder, files }) =>
    files
      .filter((file) => file.endsWith('.json'))
      .map((file) => [file.replace('.json', ''), join(folder, file)])
      .filter(([namespace]) => wanted(namespace))
      .map(([namespace, path]) => [
        namespace,
        JSON.parse(readFileSync(path, 'utf8')),
      ])
  )
const en = Object.fromEntries(
  texts((namespace) => !/^(char|weapon|artifact)_/.test(namespace))
)
const i18n = i18next.createInstance()
void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  ns: Object.keys(en),
  resources: { en },
  initImmediate: false,
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
})

/** What a browser has and jsdom does not */
export function standInForBrowser() {
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  /** Never answers, but when it is told to stop: what a closed page asked would hold up the next */
  class SilentWorker extends EventTarget {
    onmessage?: (message: { data: undefined }) => void
    postMessage(message: unknown) {
      if (message && typeof message === 'object' && 'cancel' in message)
        this.onmessage?.({ data: undefined })
    }
    terminate() {}
  }
  Object.assign(globalThis, {
    Worker: SilentWorker,
    ResizeObserver: Observer,
    IntersectionObserver: Observer,
    scrollTo: () => {},
  })
  // (a wide screen)
  window.matchMedia = ((query: string) => {
    const min = Number(/min-width:\s*([\d.]+)px/.exec(query)?.[1] ?? 0)
    const max = Number(
      /max-width:\s*([\d.]+)px/.exec(query)?.[1] ?? Number.POSITIVE_INFINITY
    )
    return {
      matches: 1440 >= min && 1440 <= max,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    }
  }) as unknown as typeof window.matchMedia
}

/** What the app has around its pages */
export function InApp({
  database,
  children,
}: {
  database: ArtCharDatabase
  children: ReactNode
}) {
  const databases = [database, database, database, database]
  return (
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <DatabaseContext.Provider
          value={{ databases, database, setDatabase: () => {} }}
        >
          {children}
          <UndoToastHost />
          <ConfirmHost />
        </DatabaseContext.Provider>
      </I18nextProvider>
    </ThemeProvider>
  )
}

/** Opens a team's page as the app does; `path` is what follows the team in its address */
export async function openTeam(
  { database, teamId }: { database: ArtCharDatabase; teamId: string },
  path = ''
) {
  // (the texts of its members, their weapons and sets)
  const own = teamOptMembers(database, teamId).flatMap(
    ({ characterKey, loadoutDatum }) => [
      `char_${characterKey}`,
      `weapon_${database.teams.getLoadoutWeapon(loadoutDatum).key}`,
      ...Object.values(database.teams.getLoadoutArtifacts(loadoutDatum)).map(
        (art) => `artifact_${art?.setKey}`
      ),
    ]
  )
  for (const [namespace, text] of texts((namespace) =>
    own.includes(namespace.replace('_gen', ''))
  ))
    i18n.addResourceBundle('en', namespace, text)
  const { unmount } = render(
    <InApp database={database}>
      <MemoryRouter initialEntries={[`/teams/${teamId}/${path}`]}>
        <Routes>
          <Route path="/teams/:teamId/*" element={<PageTeam />} />
        </Routes>
      </MemoryRouter>
    </InApp>
  )
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
  // (a member's page of a team without a rotation: once the one it is taken to play has)
  await waitFor(
    () => expect(document.querySelector('[style*="1000px"]')).toBeNull(),
    { timeout: 30_000 }
  )
  return { unmount }
}
