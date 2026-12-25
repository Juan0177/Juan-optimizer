import {
  NavigationProgress,
  ScrollTop,
  useTitle,
} from '@genshin-optimizer/common/ui'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import {
  preloadNamespaces,
  teamPageNamespaces,
} from '@genshin-optimizer/gi/i18n' // also initializes translations
import PageHome from '@genshin-optimizer/gi/page-home'
import { theme } from '@genshin-optimizer/gi/theme'
import {
  BusySignal,
  ConfirmHost,
  SIDEBAR_WIDTH,
  SnowContext,
  UndoToastHost,
  useNavLayout,
  useSnow,
} from '@genshin-optimizer/gi/ui'
import {
  Box,
  Container,
  CssBaseline,
  Skeleton,
  StyledEngineProvider,
  ThemeProvider,
} from '@mui/material'
import type { ComponentType, ReactNode } from 'react'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
} from 'react'
import { useTranslation } from 'react-i18next'
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom'
import './App.scss'
import {
  DBCachedStorage,
  flushAppStorage,
  getAppStorage,
} from '@genshin-optimizer/common/database'
import { useDatabases } from '@genshin-optimizer/common/database-ui'
import ErrorBoundary from './ErrorBoundary'
import { FeedbackButton } from './Feedback'
import Footer from './Footer'
import Header from './Header'
import { SaveErrorNotice } from './SaveErrorNotice'
import Snow from './Snow'
import { UpdateBanner } from './UpdateBanner'
import { useRemoteSaves } from './useRemoteSaves'

type PageModule = { default: ComponentType<any> }
/**
 * `lazy()` for a route page, plus `preload()` to fetch it before it is navigated to.
 * Once loaded, the page renders without suspending (no skeleton flash when switching tabs).
 */
function lazyPage(load: () => Promise<unknown>) {
  let loaded: PageModule | undefined
  let loading: Promise<PageModule> | undefined
  const preload = () =>
    (loading ??= (load() as Promise<PageModule>).then(
      (mod) => (loaded = mod),
      (error) => {
        loading = undefined // allow a retry, e.g. after a network hiccup
        throw error
      }
    ))
  const Page = lazy(() => {
    const mod = loaded
    if (!mod) return preload()
    // A thenable that resolves synchronously: React renders the page without suspending.
    return {
      // biome-ignore lint/suspicious/noThenProperty: a sync thenable is the point here (see above)
      then: (resolve: (m: PageModule) => void) => resolve(mod),
    } as unknown as Promise<PageModule>
  })
  return Object.assign(Page, { preload })
}

const PageArtifacts = lazyPage(
  () => import('@genshin-optimizer/gi/page-artifacts')
)
const PageTools = lazyPage(() => import('@genshin-optimizer/gi/page-tools'))
const PageSettings = lazyPage(
  () => import('@genshin-optimizer/gi/page-settings')
)
const PageWeapons = lazyPage(() => import('@genshin-optimizer/gi/page-weapons'))
const PageArchive = lazyPage(() => import('@genshin-optimizer/gi/page-archive'))
const PageDocumentation = lazyPage(
  () => import('@genshin-optimizer/gi/page-doc')
)
const PageScanner = lazyPage(() => import('@genshin-optimizer/gi/page-scanner'))
const PageCharacters = lazyPage(
  () => import('@genshin-optimizer/gi/page-characters')
)
const PageTeams = lazyPage(() => import('@genshin-optimizer/gi/page-teams'))
const PageTeam = lazyPage(() => import('@genshin-optimizer/gi/page-team'))
// juanlab: i tre team del Regno oscuro
const PageStygian = lazyPage(
  () => import('@genshin-optimizer/gi/page-team/stygian')
)
const PageTeamImport = lazyPage(
  () => import('@genshin-optimizer/gi/page-team/import')
)

/**
 * Start loading the current hash route's chunk and translations right away (in parallel with
 * opening IndexedDB), so deep links like `#/teams/...` or `#/characters` don't wait for React to
 * mount before beginning their download.
 */
export function preloadInitialRoute() {
  if (typeof location === 'undefined') return
  const path = location.hash.replace(/^#/, '').replace(/\?.*$/, '') || '/'
  if (path.startsWith('/teams/import')) {
    void PageTeamImport.preload()
    preloadNamespaces(['page_team', 'charNames_gen', 'keymap'])
  } else if (/^\/teams\/[^/]+/.test(path)) {
    void PageTeam.preload()
    preloadNamespaces(teamPageNamespaces)
  } else if (path.startsWith('/teams')) {
    void PageTeams.preload()
    preloadNamespaces([
      'page_teams',
      'page_team',
      'charNames_gen',
      'statKey_gen',
      'elementalResonance_gen',
      'keymap',
    ])
  } else if (path.startsWith('/stygian')) {
    void PageStygian.preload()
    preloadNamespaces([
      'juanlab',
      'page_team',
      'charNames_gen',
      'stygian',
      'keymap',
    ])
  } else if (path.startsWith('/characters')) {
    void PageCharacters.preload()
    preloadNamespaces([
      'page_character',
      'page_weapon',
      'charNames_gen',
      'artifactNames_gen',
      'sheet_gen',
      'keymap',
    ])
  } else if (path.startsWith('/artifacts')) {
    void PageArtifacts.preload()
    preloadNamespaces([
      'artifact',
      'page_team',
      'artifactNames_gen',
      'charNames_gen',
      'statKey_gen',
      'keymap',
    ])
  } else if (path.startsWith('/weapons')) {
    void PageWeapons.preload()
    preloadNamespaces([
      'page_weapon',
      'page_team',
      'weaponNames_gen',
      'charNames_gen',
      'keymap',
    ])
  } else if (path.startsWith('/archive')) {
    void PageArchive.preload()
    preloadNamespaces(['charNames_gen', 'keymap'])
  } else if (path.startsWith('/setting')) {
    void PageSettings.preload()
    preloadNamespaces(['settings', 'languages', 'common'])
  } else if (path.startsWith('/tools')) {
    void PageTools.preload()
  } else if (path.startsWith('/doc')) {
    void PageDocumentation.preload()
    preloadNamespaces(['charNames_gen'])
  } else if (path.startsWith('/scanner')) {
    void PageScanner.preload()
  }
}

// Most visited first. Prefetched one at a time while the browser is idle (see usePrefetchPages).
const prefetchOrder = [
  PageCharacters,
  PageTeams,
  PageTeam,
  PageStygian,
  PageArtifacts,
  PageWeapons,
  PageSettings,
  PageTools,
  PageArchive,
  PageDocumentation,
  PageScanner,
]
// Static namespaces of the main pages and their dialogs, so nothing opened waits on translations.
const prefetchNamespaces = [
  'charNames_gen',
  'keymap',
  'page_character',
  'page_character_optimize',
  'page_team',
  'page_teams',
  'page_weapon',
  'page_home',
  'artifact',
  'artifactNames_gen',
  'weaponNames_gen',
  'statKey_gen',
  'sheet',
  'sheet_gen',
  'tooltips_gen',
  'build',
  'loadout',
  'common',
  'elementalResonance_gen',
  'teams_gen',
  'stygian',
  'settings',
  'languages',
  'page_error',
]

/** After the first page has loaded, fetch the other pages in the background so tab switches are instant. */
function usePrefetchPages() {
  useEffect(() => {
    const connection = (
      navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string }
      }
    ).connection
    if (connection?.saveData || connection?.effectiveType?.includes('2g'))
      return
    let cancelled = false
    let cancelIdle = () => {}
    const queue = [...prefetchOrder]
    const next = () => {
      // Offline: a failed import would trigger the reload-on-preload-error handler (main.tsx).
      if (cancelled || !navigator.onLine) return
      const page = queue.shift()
      if (!page) return
      page
        .preload()
        .catch(() => undefined)
        .finally(() => {
          cancelIdle = whenIdle(next)
        })
    }
    // (the texts first: they are small, and the page on screen may open a part that needs them)
    const start = () => {
      if (!cancelled && navigator.onLine) preloadNamespaces(prefetchNamespaces)
      next()
    }
    // Give the current page a head start (and wait for the initial load event) before using
    // network/CPU for the other pages.
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      timer = setTimeout(() => {
        cancelIdle = whenIdle(start)
      }, 1500)
    }
    const onLoad = () => schedule()
    if (document.readyState === 'complete') schedule()
    else window.addEventListener('load', onLoad, { once: true })
    return () => {
      cancelled = true
      window.removeEventListener('load', onLoad)
      if (timer !== undefined) clearTimeout(timer)
      cancelIdle()
    }
  }, [])
}

function whenIdle(fn: () => void): () => void {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(fn, { timeout: 3000 })
    return () => cancelIdleCallback(id)
  }
  const id = setTimeout(fn, 50)
  return () => clearTimeout(id)
}

function App() {
  // (the active database's slot, kept with its data)
  const dbIndex = getAppStorage().getDBIndex()
  const [databases, setDatabases] = useDatabases(ArtCharDatabase, dbIndex)
  // (another tab's saves: the databases are built again from them, no reload)
  useRemoteSaves(dbIndex, databases, setDatabases)
  const setDatabase = useCallback(
    (index: number, db: ArtCharDatabase) => {
      const dbs = [...databases]
      dbs[index] = db
      setDatabases(dbs)
    },
    [databases, setDatabases]
  )

  const database = databases[dbIndex - 1]
  useLayoutEffect(() => {
    const storage = getAppStorage()
    const { migrated, destinations } = database.teams.migrateLocalRotations(
      localStorage,
      databases
        .filter((candidate) => candidate !== database)
        .map((candidate) => candidate.teams)
    )
    if (!migrated.length) return
    const commit = async () => {
      // Inactive slots live in memory until their compressed backup is written.
      for (const destination of destinations)
        if (destination !== database.teams)
          destination.database.toExtraLocalDB()
      // These removals share the destination write's IndexedDB transaction.
      for (const { key, raw, local } of migrated)
        if (!local && storage.getString(key) === raw) storage.remove(key)
      await flushAppStorage()
      if (
        storage instanceof DBCachedStorage &&
        (storage.error || storage.stopped)
      )
        return
      for (const { key, raw, local } of migrated)
        if (local && localStorage.getItem(key) === raw)
          localStorage.removeItem(key)
    }
    void commit().catch((error: unknown) => {
      // Keep the legacy keys available if the backup could not be written.
      console.error('Could not save migrated rotations', error)
    })
  }, [database, databases])
  const dbContextObj = useMemo(
    () => ({ databases, setDatabases, database, setDatabase }),
    [databases, setDatabases, database, setDatabase]
  )
  const SnowContextObj = useSnow()
  usePrefetchPages()
  return (
    <StyledEngineProvider injectFirst>
      {/* https://mui.com/guides/interoperability/#css-injection-order-2 */}
      <ThemeProvider theme={theme}>
        <CssBaseline enableColorScheme />
        <SnowContext.Provider value={SnowContextObj}>
          <DatabaseContext.Provider value={dbContextObj}>
            <ErrorBoundary>
              {/* navigation renders in a transition: the page stays responsive while the next one
                  renders (clicked tabs and nav items show at once, see useOptimisticValue) */}
              <HashRouter basename="/" future={{ v7_startTransition: true }}>
                <NavigationProgress />
                <Content />
                <ScrollTop />
                {/* juanlab: il Feedback va al Worker di JuanLab (issue su GitHub e messaggio su Discord) */}
                <FeedbackButton />
              </HashRouter>
              <SaveErrorNotice />
              <UndoToastHost />
              <ConfirmHost />
            </ErrorBoundary>
          </DatabaseContext.Provider>
        </SnowContext.Provider>
      </ThemeProvider>
    </StyledEngineProvider>
  )
}
/**
 * Width of the main column (all keep a margin from the window edges that grows with the screen):
 * - a team page (`/teams/<id>`: four members side by side, the build tabs) is the densest, so it
 *   gets the most room;
 * - the card-grid list pages come next (the original layout kept side gutters for ads, which this
 *   site doesn't have), so wide screens show more cards per row;
 * - the other pages (home, archive, settings, docs…) would only stretch, so they keep a readable
 *   width.
 */
const listPage = /^\/(characters|artifacts|weapons|teams)(\/|$)/
const teamPage = /^\/teams\/[^/]+/
function useContentMaxWidth() {
  const { pathname } = useLocation()
  if (teamPage.test(pathname)) return 2240
  // `/teams` is the team list; `/characters/<key>` is the list + editor
  return listPage.test(pathname) ? 1920 : 1600
}

/**
 * Ensures namespaces used by imperative helpers (`statName` → `keymap`, `CharacterSort` →
 * `charNames_gen`) are loaded before non-home game pages render, without blocking the home page.
 */
const GAME_PAGE_NS = ['keymap', 'charNames_gen'] as const
function WithGameNamespaces({ children }: { children: ReactNode }) {
  useTranslation(GAME_PAGE_NS)
  return children
}

function Content() {
  useTitle()
  const navLayout = useNavLayout() // juanlab
  const contentMaxWidth = useContentMaxWidth()
  return (
    <Box
      display="flex"
      flexDirection="column"
      minHeight="100vh"
      position="relative"
      sx={(theme) => ({
        // juanlab: sfondo piatto, niente gradienti
        background: theme.palette.neutral800.main,
        // juanlab: con la barra laterale il contenuto parte dopo il menu (solo su schermi larghi)
        [theme.breakpoints.up('md')]: {
          pl: navLayout === 'side' ? `${SIDEBAR_WIDTH}px` : 0,
        },
      })}
    >
      <Header anchor="back-to-top-anchor" />
      <UpdateBanner />
      {/* Main content */}
      <Box display="flex" justifyContent="center" alignItems="flex-start">
        {/* Content: see useContentMaxWidth for the width; the side padding keeps it off the
            window edges (8px on phones up to 48px on large screens) */}
        <Container
          maxWidth={false}
          sx={{
            px: { xs: 1, sm: 2, md: 3, lg: 4, xl: 6 },
            flexGrow: 1,
            mx: 0,
            maxWidth: contentMaxWidth,
          }}
        >
          <Suspense
            fallback={
              <>
                <BusySignal />
                <Skeleton
                  variant="rectangular"
                  sx={{ width: '100%', height: 1000 }}
                />
              </>
            }
          >
            <Routes>
              <Route index element={<PageHome />} />
              <Route
                path="/artifacts"
                element={
                  <WithGameNamespaces>
                    <PageArtifacts />
                  </WithGameNamespaces>
                }
              />
              <Route
                path="/weapons"
                element={
                  <WithGameNamespaces>
                    <PageWeapons />
                  </WithGameNamespaces>
                }
              />
              <Route
                path="/characters/*"
                element={
                  <WithGameNamespaces>
                    <PageCharacters />
                  </WithGameNamespaces>
                }
              />
              <Route path="/teams/*">
                <Route
                  index
                  element={
                    <WithGameNamespaces>
                      <PageTeams />
                    </WithGameNamespaces>
                  }
                />
                <Route
                  path="import"
                  element={
                    <WithGameNamespaces>
                      <PageTeamImport />
                    </WithGameNamespaces>
                  }
                />
                <Route
                  path=":teamId/*"
                  element={
                    <WithGameNamespaces>
                      <PageTeam />
                    </WithGameNamespaces>
                  }
                />
              </Route>
              <Route
                path="/stygian"
                element={
                  <WithGameNamespaces>
                    <PageStygian />
                  </WithGameNamespaces>
                }
              />
              <Route
                path="/archive/*"
                element={
                  <WithGameNamespaces>
                    <PageArchive />
                  </WithGameNamespaces>
                }
              />
              <Route path="/tools" element={<PageTools />} />
              <Route path="/setting" element={<PageSettings />} />
              <Route path="/doc/*" element={<PageDocumentation />} />
              <Route path="/scanner" element={<PageScanner />} />
            </Routes>
          </Suspense>
        </Container>
      </Box>

      {/* make sure footer is always at bottom */}
      <Box flexGrow={1} />
      <Snow />
      <Footer />
    </Box>
  )
}
export default App
