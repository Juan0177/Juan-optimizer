import { fetchNextAhead, lazyPart } from '@genshin-optimizer/common/react-util'
import {
  NavigationProgress,
  PageWidth,
  ScrollTop,
  useTitle,
} from '@genshin-optimizer/common/ui'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { DRIVE_SYNC, DriveSync } from '@genshin-optimizer/gi/drive-sync'
import {
  preloadNamespaces,
  teamPageNamespaces,
} from '@genshin-optimizer/gi/i18n' // also initializes translations
import PageHome, { homePartsAhead } from '@genshin-optimizer/gi/page-home'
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
import { countPage, countStart, pageName } from '@genshin-optimizer/gi/usage'
import {
  Box,
  Container,
  CssBaseline,
  Skeleton,
  StyledEngineProvider,
  ThemeProvider,
} from '@mui/material'
import type { ReactNode } from 'react'
import {
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom'
import './App.scss'
import {
  DBCachedStorage,
  flushAppStorage,
  getAppStorage,
} from '@genshin-optimizer/common/database'
import { useDatabases, withSlot } from '@genshin-optimizer/common/database-ui'
import { AgentAccess } from './agent/AgentAccess'
import ErrorBoundary from './ErrorBoundary'
import { FeedbackButton } from './Feedback'
import Footer from './Footer'
import Header from './Header'
import type { AheadPage } from './PagesAhead'
import { PagesAhead } from './PagesAhead'
import { isMetered, useRunFiles } from './runFiles'
import { SaveErrorNotice, StorageBlockedNotice } from './SaveErrorNotice'
import Snow from './Snow'
import { UpdateBanner } from './UpdateBanner'
import { useMainPhaseEnemies } from './useMainPhaseEnemies'
import { useRemoteSaves } from './useRemoteSaves'
import { whenIdle } from './whenIdle'

const PageArtifacts = lazyPart(
  () => import('@genshin-optimizer/gi/page-artifacts')
)
const PageTools = lazyPart(() => import('@genshin-optimizer/gi/page-tools'))
const PageSettings = lazyPart(
  () => import('@genshin-optimizer/gi/page-settings')
)
const PageWeapons = lazyPart(() => import('@genshin-optimizer/gi/page-weapons'))
const PageArchive = lazyPart(() => import('@genshin-optimizer/gi/page-archive'))
const PageDocumentation = lazyPart(
  () => import('@genshin-optimizer/gi/page-doc')
)
const PageScanner = lazyPart(() => import('@genshin-optimizer/gi/page-scanner'))
const PageCharacters = lazyPart(
  () => import('@genshin-optimizer/gi/page-characters')
)
const PageTeams = lazyPart(() => import('@genshin-optimizer/gi/page-teams'))
const PageTeam = lazyPart(() => import('@genshin-optimizer/gi/page-team'))
// juanlab: i tre team del Regno oscuro
const PageStygian = lazyPart(
  () => import('@genshin-optimizer/gi/page-team/stygian')
)
const PageTeamImport = lazyPart(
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
  } else if (/^\/(teams|t)\/[^/]+/.test(path)) {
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
  // juanlab: la nostra home non ha i team recenti di Stellar, niente da caricare prima; niente pagina /mcp
}

// Most visited first. Prefetched one at a time while the browser is idle, then what else the pages
// may show (see usePrefetchPages).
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

/** The menu's pages: a copy of each is drawn ahead too, the most visited first (see PagesAhead) */
const menuPages: readonly AheadPage[] = [
  {
    path: '/characters',
    pattern: '/characters/*',
    load: PageCharacters.ahead,
  },
  { path: '/teams', load: PageTeams.ahead },
  { path: '/artifacts', load: PageArtifacts.ahead },
  { path: '/weapons', load: PageWeapons.ahead },
  { path: '/', load: homePartsAhead },
]
/** With little memory (GB), only the page on screen is kept */
const LITTLE_MEMORY = 2

/**
 * After the first page has loaded, fetch the other pages and their dialogs in the background, so
 * tab switches are instant. Returns whether pages may be drawn ahead by now.
 */
function usePrefetchPages() {
  const [started, setStarted] = useState(false)
  useEffect(() => {
    if (isMetered()) return
    let cancelled = false
    let cancelIdle = () => {}
    const queue = [...prefetchOrder]
    const next = () => {
      // Offline: a failed import would trigger the reload-on-preload-error handler (main.tsx).
      if (cancelled || !navigator.onLine) return
      const load = queue.shift()?.ahead() ?? fetchNextAhead()
      if (!load) return
      load
        .catch(() => undefined)
        .finally(() => {
          cancelIdle = whenIdle(next)
        })
    }
    // (the texts first: they are small, and the page on screen may open a part that needs them)
    const start = () => {
      if (!cancelled && navigator.onLine) preloadNamespaces(prefetchNamespaces)
      next()
      const { deviceMemory = 8 } = navigator as { deviceMemory?: number }
      if (!cancelled) setStarted(deviceMemory > LITTLE_MEMORY)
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
  return started
}

function App() {
  // (the active database's slot, kept with its data)
  const dbIndex = getAppStorage().getDBIndex()
  const [databases, setDatabases] = useDatabases(ArtCharDatabase, dbIndex)
  // (another tab's saves: the databases are built again from them, no reload)
  useRemoteSaves(dbIndex, databases, setDatabases)
  const setDatabase = useCallback(
    (index: number, db: ArtCharDatabase) =>
      setDatabases((databases) => withSlot(databases, index, () => db)),
    [setDatabases]
  )

  const database = databases[dbIndex - 1]
  useLayoutEffect(() => {
    const storage = getAppStorage()
    const { migrated, destinations } = database.teams.migrateLocalRotations(
      localStorage,
      () =>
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
  useMainPhaseEnemies(database)
  const [hadData] = useState(() => databases.some(hasEntries))
  useEffect(() => countStart(() => hadData), [hadData])
  const dbContextObj = useMemo(
    () => ({ databases, setDatabases, database, setDatabase }),
    [databases, setDatabases, database, setDatabase]
  )
  const SnowContextObj = useSnow()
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
                <PageCount />
                <Content />
                <ScrollTop />
                {/* juanlab: il Feedback va al Worker di JuanLab (issue su GitHub e messaggio su Discord) */}
                <FeedbackButton />
                {/* juanlab: spento finché il nostro Worker non è attivo */}
                {DRIVE_SYNC && <DriveSync />}
              </HashRouter>
              <SaveErrorNotice />
              <StorageBlockedNotice />
              <AgentAccess />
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
function columnMaxWidth(pathname: string) {
  if (teamPage.test(pathname)) return 2240
  // `/teams` is the team list; `/characters/<key>` is the list + editor
  return listPage.test(pathname) ? 1920 : 1600
}
/** Keeps the column off the window's edges: 8px on phones up to 48px on large screens */
const columnGutter = { xs: 1, sm: 2, md: 3, lg: 4, xl: 6 }

/**
 * Ensures namespaces used by imperative helpers (`statName` → `keymap`, `CharacterSort` →
 * `charNames_gen`) are loaded before non-home game pages render, without blocking the home page.
 */
const GAME_PAGE_NS = ['keymap', 'charNames_gen'] as const
function WithGameNamespaces({ children }: { children: ReactNode }) {
  useTranslation(GAME_PAGE_NS)
  return children
}

const routes = (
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
      path="/t/:shareId"
      element={
        <WithGameNamespaces>
          <PageTeam />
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
)
const waiting = (
  <>
    <BusySignal />
    <Skeleton variant="rectangular" sx={{ width: '100%', height: 1000 }} />
  </>
)

function Column({
  pathname,
  children,
}: {
  pathname: string
  children: ReactNode
}) {
  const maxWidth = columnMaxWidth(pathname)
  const navLayout = useNavLayout() // juanlab
  const width = useMemo(
    () => columnWidth(maxWidth, navLayout === 'side'),
    [maxWidth, navLayout]
  )
  return (
    <PageWidth.Provider value={width}>
      <Container
        maxWidth={false}
        sx={{ px: columnGutter, flexGrow: 1, mx: 0, maxWidth }}
      >
        {children}
      </Container>
    </PageWidth.Provider>
  )
}
/** What the column leaves for the page, as laid out in this window */
function columnWidth(maxWidth: number, sidebar: boolean) {
  const { keys, values } = theme.breakpoints
  // juanlab: la barra laterale (solo su schermi larghi) toglie la sua larghezza alla colonna
  const clientWidth =
    document.documentElement.clientWidth -
    (sidebar && window.innerWidth >= values.md ? SIDEBAR_WIDTH : 0)
  const size = [...keys]
    .reverse()
    .find((key) => window.innerWidth >= values[key])
  const gutter = Number.parseFloat(theme.spacing(columnGutter[size ?? 'xs']))
  return Math.min(clientWidth, maxWidth) - 2 * gutter
}
const inColumn = (
  pathname: string,
  content: (page: ReactNode) => ReactNode
) => <Column pathname={pathname}>{content(routes)}</Column>

/** The page of the address, and the copies of the menu's pages drawn ahead */
function Pages() {
  const { pathname } = useLocation()
  const { database } = useContext(DatabaseContext)
  const on = usePrefetchPages()
  return (
    <Suspense fallback={<Column pathname={pathname}>{waiting}</Column>}>
      <PagesAhead pages={menuPages} on={on} data={database} waiting={waiting}>
        {inColumn}
      </PagesAhead>
    </Suspense>
  )
}

const hasEntries = ({ chars, arts, weapons, teams }: ArtCharDatabase) =>
  [chars, arts, weapons, teams].some(({ keys }) => keys.length)

/** Counts the page opened (by the address: its copies drawn ahead are no visits) */
function PageCount() {
  const { pathname } = useLocation()
  useEffect(() => countPage(pageName(pathname)), [pathname])
  useRunFiles(pageName(pathname))
  return null
}

function PageTitle() {
  useTitle()
  return null
}

function Content() {
  const navLayout = useNavLayout() // juanlab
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
      <PageTitle />
      <Header anchor="back-to-top-anchor" />
      <UpdateBanner />
      {/* Main content */}
      <Box
        component="main"
        display="flex"
        justifyContent="center"
        alignItems="flex-start"
      >
        <Pages />
      </Box>

      {/* make sure footer is always at bottom */}
      <Box flexGrow={1} />
      <Snow />
      <Footer />
    </Box>
  )
}
export default App
