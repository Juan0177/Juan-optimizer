import { useDataManagerKeys } from '@genshin-optimizer/common/database-ui'
import { AnvilIcon } from '@genshin-optimizer/common/svgicons'
import {
  isPlainLeftClick,
  useOptimisticValue,
} from '@genshin-optimizer/common/ui'
import { shouldShowDevComponents } from '@genshin-optimizer/common/util'
import {
  useDatabase,
  useDBMeta,
  useTeamCounts,
} from '@genshin-optimizer/gi/db-ui'
import { DriveSyncIcon } from '@genshin-optimizer/gi/drive-sync'
import { useThreeRunning } from '@genshin-optimizer/gi/page-team/stygian-run' // juanlab
import { FlowerIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { SIDEBAR_WIDTH, useNavLayout } from '@genshin-optimizer/gi/ui' // juanlab
import { countUse } from '@genshin-optimizer/gi/usage'
import ArticleIcon from '@mui/icons-material/Article'
import BookIcon from '@mui/icons-material/Book'
import ConstructionIcon from '@mui/icons-material/Construction'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import Filter3Icon from '@mui/icons-material/Filter3'
import GroupsIcon from '@mui/icons-material/Groups'
import MenuIcon from '@mui/icons-material/Menu'
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded'
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded'
import PeopleIcon from '@mui/icons-material/People'
import ScannerIcon from '@mui/icons-material/Scanner'
import SettingsIcon from '@mui/icons-material/Settings'
import StorageIcon from '@mui/icons-material/Storage'
import {
  AppBar,
  alpha,
  Box,
  Button,
  Divider,
  Drawer,
  GlobalStyles,
  IconButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
  Skeleton,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import type { ReactNode } from 'react'
import {
  createContext,
  memo,
  Suspense,
  useCallback,
  useContext,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink, useMatch } from 'react-router-dom'
import { GUIDES_PATH } from '../../seo/paths'
import juanLogo from './juan_logo.png' // juanlab: il logo di JuanLab

type NavEntry = {
  i18Key: string
  icon: ReactNode
  to: string
  value: string
  count?: ReactNode
}
// who you play → what they wield and wear → how they team up
const primaryNav: NavEntry[] = [
  {
    i18Key: 'tabs.characters',
    icon: <PeopleIcon />,
    to: '/characters',
    value: 'characters',
    count: <CharacterCount />,
  },
  {
    i18Key: 'tabs.weapons',
    icon: <AnvilIcon />,
    to: '/weapons',
    value: 'weapons',
    count: <WeaponCount />,
  },
  {
    i18Key: 'tabs.artifacts',
    icon: <FlowerIcon />,
    to: '/artifacts',
    value: 'artifacts',
    count: <ArtifactCount />,
  },
  {
    i18Key: 'tabs.teams',
    icon: <GroupsIcon />,
    to: '/teams',
    value: 'teams',
    count: <TeamCount />,
  },
  // juanlab: i tre team del Regno oscuro
  {
    i18Key: 'tabs.stygian',
    icon: <Filter3Icon />,
    to: '/stygian',
    value: 'stygian',
    count: <StygianSearch />,
  },
]
// reference pages: in the Settings menu on desktop, after the inventory in the mobile drawer
const secondaryNav: NavEntry[] = [
  {
    i18Key: 'tabs.archive',
    icon: <BookIcon />,
    to: '/archive',
    value: 'archive',
  },
  {
    i18Key: 'tabs.tools',
    icon: <ConstructionIcon />,
    to: '/tools',
    value: 'tools',
  },
  {
    i18Key: 'tabs.scanner',
    icon: <ScannerIcon />,
    to: '/scanner',
    value: 'scanner',
  },
  { i18Key: 'tabs.doc', icon: <ArticleIcon />, to: '/doc', value: 'doc' },
]
const settingsNav: NavEntry = {
  i18Key: 'tabs.setting',
  icon: <SettingsIcon />,
  to: '/setting',
  value: 'setting',
}
/** The desktop bar's Settings menu: Settings first, then the reference pages. */
const menuNav: NavEntry[] = [settingsNav, ...secondaryNav]

const { gold, goldLight, parchment, hairline, hairlineStrong } = giTokens

/**
 * Marks a clicked nav entry as the current page at once (see HeaderContent): the page itself renders
 * in the navigation's transition.
 */
const SelectNavContext = createContext<(value: string) => void>(() => {})
/** The current page's nav entry: only the entries it changes are drawn again */
const CurrentTabContext = createContext('')

/** Inventory size next to a nav item: a quiet pill, so the labels stay the first thing you read. */
function NavCount({ count }: { count: number }) {
  return (
    <Box
      component="span"
      className="nav-count"
      sx={{
        minWidth: 20,
        px: 0.75,
        borderRadius: 1, // juanlab: angoli contenuti (era una pillola)
        bgcolor: alpha(parchment, 0.08),
        fontSize: '0.75rem',
        fontWeight: 600,
        lineHeight: '18px',
        textAlign: 'center',
      }}
    >
      {count.toLocaleString()}
    </Box>
  )
}
function ArtifactCount() {
  const database = useDatabase()
  return <NavCount count={useDataManagerKeys(database.arts).length} />
}
function CharacterCount() {
  const database = useDatabase()
  return <NavCount count={useDataManagerKeys(database.chars).length} />
}
function TeamCount() {
  const { teams } = useTeamCounts(useDatabase())
  return <NavCount count={teams} />
}
function WeaponCount() {
  const database = useDatabase()
  return <NavCount count={useDataManagerKeys(database.weapons).length} />
}

/** juanlab: un punto finché cerca i tre team, da qualunque pagina */
function StygianSearch() {
  // (i testi di juanlab si caricano solo allora: la barra non li aspetta)
  return useThreeRunning() ? (
    <Suspense fallback={null}>
      <SearchDot />
    </Suspense>
  ) : null
}
function SearchDot() {
  const { t } = useTranslation('juanlab')
  return (
    <Box
      component="span"
      role="img"
      aria-label={t('bestTeams.stygian.searching')}
      sx={{
        width: 8,
        height: 8,
        flexShrink: 0,
        borderRadius: '50%',
        bgcolor: gold,
      }}
    />
  )
}

function DBChip() {
  const { name } = useDBMeta()
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        px: 1,
        height: 24,
        borderRadius: 1,
        border: `1px solid ${hairlineStrong}`,
        color: 'text.secondary',
        fontSize: '0.75rem',
        fontWeight: 600,
        '& .MuiSvgIcon-root': { fontSize: 14 },
      }}
    >
      <StorageIcon />
      {name}
    </Box>
  )
}

/** One nav link: a pill that turns gold when it is the current page. */
function navItemSx(active: boolean) {
  return {
    height: 36,
    minWidth: 0,
    px: 1.25,
    gap: 0.75,
    borderRadius: 1, // juanlab: angoli contenuti (era una pillola)
    flexShrink: 0,
    whiteSpace: 'nowrap',
    fontSize: '0.9rem',
    fontWeight: 600,
    color: active ? goldLight : 'text.secondary',
    bgcolor: active ? alpha(gold, 0.14) : 'transparent',
    '& .MuiSvgIcon-root': { fontSize: 20 },
    '& .nav-count': active
      ? { bgcolor: alpha(gold, 0.2), color: goldLight }
      : { color: 'text.secondary' },
    '&:hover': {
      color: active ? goldLight : 'text.primary',
      bgcolor: active ? alpha(gold, 0.2) : alpha(parchment, 0.06),
    },
  } as const
}

/** As wide as the mobile drawer */
const drawerItemSx = {
  justifyContent: 'flex-start',
  width: '100%',
  height: 44,
} as const

type NavItemProps = {
  entry: NavEntry
  showLabel: boolean
  onClick?: () => void
  suffix?: ReactNode
  /** full-width, left-aligned (the mobile drawer) */
  block?: boolean
}
function NavItem(props: NavItemProps) {
  const active = useContext(CurrentTabContext) === props.entry.value
  return <NavLink {...props} active={active} />
}
const NavLink = memo(function NavLink({
  entry,
  active,
  showLabel,
  onClick,
  suffix,
  block = false,
}: NavItemProps & { active: boolean }) {
  const { t } = useTranslation('ui')
  const select = useContext(SelectNavContext)
  const label = t(entry.i18Key)
  const link = (
    <Button
      variant="text"
      color="inherit"
      component={RouterLink}
      to={entry.to}
      onClick={(e) => {
        if (isPlainLeftClick(e)) select(entry.value)
        onClick?.()
      }}
      aria-current={active ? 'page' : undefined}
      aria-label={showLabel ? undefined : label}
      sx={[navItemSx(active), block && drawerItemSx]}
    >
      {entry.icon}
      {showLabel && <span>{label}</span>}
      {entry.count}
      {suffix}
    </Button>
  )
  return showLabel ? link : <Tooltip title={label}>{link}</Tooltip>
})

/** The characters' guides: static pages with a header of their own, so they open beside the app */
const GuidesLink = memo(function GuidesLink({
  showLabel,
  showArrow,
  onClick,
  block = false,
}: {
  showLabel: boolean
  showArrow: boolean
  onClick?: () => void
  block?: boolean
}) {
  const { t } = useTranslation('ui')
  const label = t('tabs.guides')
  const link = (
    <Button
      variant="text"
      color="inherit"
      // juanlab: no pages in other languages (languagePages: false), the guides are in English
      href={GUIDES_PATH}
      target="_blank"
      rel="noopener"
      onClick={() => {
        countUse('guides')
        onClick?.()
      }}
      aria-label={showLabel ? undefined : label}
      sx={[navItemSx(false), block && drawerItemSx]}
    >
      <MenuBookRoundedIcon />
      {showLabel && <span>{label}</span>}
      {showArrow && (
        <OpenInNewRoundedIcon
          sx={{ fontSize: '14px !important', opacity: 0.6, ml: -0.25 }}
        />
      )}
    </Button>
  )
  return showLabel ? link : <Tooltip title={label}>{link}</Tooltip>
})

/**
 * The end of the desktop bar: one Settings pill that opens a menu with the active database, Settings
 * and the reference pages. Gold while any of those pages is open.
 */
function SettingsMenu({ showLabel }: { showLabel: boolean }) {
  const currentTab = useContext(CurrentTabContext)
  const own = menuNav.some(({ value }) => value === currentTab)
  return (
    <SettingsPill currentTab={own ? currentTab : ''} showLabel={showLabel} />
  )
}
const SettingsPill = memo(function SettingsPill({
  currentTab,
  showLabel,
}: {
  /** One of the menu's pages, if it is the current one */
  currentTab: string
  showLabel: boolean
}) {
  const { t } = useTranslation('ui')
  const select = useContext(SelectNavContext)
  const { name: dbName } = useDBMeta()
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null)
  // the tooltip would otherwise stay over the open menu until the pointer moves
  const [hintOpen, setHintOpen] = useState(false)
  const open = !!anchorEl
  const close = () => setAnchorEl(null)
  const active = !!currentTab
  const label = t(settingsNav.i18Key)
  const item = (entry: NavEntry) => {
    const current = currentTab === entry.value
    return (
      <MenuItem
        key={entry.value}
        component={RouterLink}
        to={entry.to}
        onClick={(e) => {
          if (isPlainLeftClick(e)) select(entry.value)
          close()
        }}
        selected={current}
        aria-current={current ? 'page' : undefined}
      >
        <ListItemIcon>{entry.icon}</ListItemIcon>
        <ListItemText>{t(entry.i18Key)}</ListItemText>
      </MenuItem>
    )
  }
  return (
    <>
      <Tooltip
        // only needed when the pill is just the icon
        title={showLabel ? '' : label}
        open={hintOpen && !open}
        onOpen={() => setHintOpen(true)}
        onClose={() => setHintOpen(false)}
      >
        <Button
          variant="text"
          color="inherit"
          id="settings-menu-button"
          aria-haspopup="menu"
          aria-controls={open ? 'settings-menu' : undefined}
          aria-expanded={open ? 'true' : undefined}
          aria-label={showLabel ? undefined : label}
          onClick={(e) => setAnchorEl(e.currentTarget)}
          sx={[
            navItemSx(active),
            open &&
              !active && {
                color: 'text.primary',
                bgcolor: alpha(parchment, 0.06),
              },
          ]}
        >
          {settingsNav.icon}
          {showLabel && <span>{label}</span>}
          <ExpandMoreIcon
            sx={{
              fontSize: '18px !important',
              ml: -0.25,
              transition: 'transform 150ms',
              transform: open ? 'rotate(180deg)' : 'none',
            }}
          />
        </Button>
      </Tooltip>
      <Menu
        id="settings-menu"
        anchorEl={anchorEl}
        open={open}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { mt: 1, minWidth: 200 } } }}
        MenuListProps={{
          'aria-labelledby': 'settings-menu-button',
          sx: {
            '& .MuiMenuItem-root': { gap: 0.25, minHeight: 40 },
            '& .MuiListItemIcon-root': { color: 'text.secondary' },
            '& .Mui-selected, & .Mui-selected .MuiListItemIcon-root': {
              color: goldLight,
            },
          },
        }}
      >
        <ListSubheader
          role="presentation"
          sx={{
            position: 'static',
            bgcolor: 'transparent',
            display: 'flex',
            alignItems: 'center',
            // lined up with the items' icon and label below
            px: 2.5,
            pt: 0.75,
            pb: 1,
            lineHeight: 1.4,
          }}
        >
          <ListItemIcon sx={{ minWidth: 38 }}>
            <StorageIcon />
          </ListItemIcon>
          <Box sx={{ minWidth: 0 }}>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: 'block' }}
            >
              {t('activeDatabase')}
            </Typography>
            <Typography
              variant="body2"
              noWrap
              sx={{ fontWeight: 600, color: 'text.primary' }}
            >
              {dbName}
            </Typography>
          </Box>
        </ListSubheader>
        <Divider sx={{ my: 0.5 }} />
        {menuNav.map(item)}
      </Menu>
    </>
  )
})

function Brand({
  onClick,
  compact,
}: {
  onClick?: () => void
  compact?: boolean
}) {
  const { t } = useTranslation('ui')
  const select = useContext(SelectNavContext)
  return (
    <Box
      component={RouterLink}
      to="/"
      onClick={(e) => {
        if (isPlainLeftClick(e)) select('')
        onClick?.()
      }}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.25,
        pr: 1,
        borderRadius: 1,
        color: 'text.primary',
        textDecoration: 'none',
        minWidth: 0,
      }}
    >
      {/* juanlab: logo e nome del fork (il logo di Stellar Optimizer resta loro) */}
      <Box
        component="img"
        src={juanLogo}
        alt=""
        sx={{ height: 28, width: 28, display: 'block', borderRadius: 1 }}
      />
      <Box
        component="span"
        sx={{ fontWeight: 700, fontSize: '1.05rem', letterSpacing: 0.2 }}
      >
        {t('pageTitle')}
      </Box>
      {shouldShowDevComponents && (
        <Box
          component="span"
          sx={{
            px: 0.75,
            borderRadius: 1,
            bgcolor: alpha(gold, 0.14),
            color: gold,
            fontSize: '0.75rem',
            fontWeight: 700,
            lineHeight: '20px',
            ...(compact && {
              '@media (max-width: 380px)': { display: 'none' },
            }),
          }}
        >
          Dev
        </Box>
      )}
    </Box>
  )
}

// juanlab: barra opaca e piatta (era traslucida con sfocatura)
const barSx = {
  top: 0,
  bgcolor: giTokens.inkDeep,
  borderBottom: `1px solid ${hairline}`,
  backgroundImage: 'none',
} as const

export default function Header({ anchor }: { anchor: string }) {
  return (
    <Suspense fallback={<Skeleton variant="rectangular" height={56} />}>
      <HeaderContent anchor={anchor} />
    </Suspense>
  )
}

function HeaderContent({ anchor }: { anchor: string }) {
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('md'))
  const {
    params: { currentTab: routeTab },
  } = useMatch({ path: '/:currentTab', end: false }) ?? {
    params: { currentTab: '' },
  }
  // a clicked entry is the current page at once; the page renders in the navigation's transition
  const [currentTab, select] = useOptimisticValue(routeTab ?? '')
  // juanlab: barra in alto o laterale, scelta nelle impostazioni (sul telefono sempre il menu a scomparsa)
  const navLayout = useNavLayout()
  return (
    <SelectNavContext.Provider value={select}>
      <CurrentTabContext.Provider value={currentTab}>
        {isMobile ? (
          <MobileHeader anchor={anchor} />
        ) : navLayout === 'side' ? (
          <SideHeader anchor={anchor} />
        ) : (
          <DesktopHeader anchor={anchor} />
        )}
      </CurrentTabContext.Provider>
    </SelectNavContext.Provider>
  )
}

/** juanlab: menu fisso a sinistra, con tutte le pagine e il database attivo in fondo */
const SideHeader = memo(function SideHeader({ anchor }: { anchor: string }) {
  const { t } = useTranslation('ui')
  const item = (entry: NavEntry, suffix?: ReactNode) => (
    <NavItem key={entry.value} entry={entry} showLabel block suffix={suffix} />
  )
  return (
    <>
      {/* juanlab: niente barra in alto, le parti che restano in vista (--site-header) salgono fino al bordo */}
      <GlobalStyles styles={{ 'html:root': { '--site-header': '0px' } }} />
      <Box
        component="nav"
        aria-label={t('mainNav')}
        sx={(theme) => ({
          position: 'fixed',
          top: 0,
          left: 0,
          bottom: 0,
          width: SIDEBAR_WIDTH,
          zIndex: theme.zIndex.appBar,
          bgcolor: giTokens.inkDeep,
          borderRight: `1px solid ${hairline}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 0.5,
          p: 1.5,
          overflowY: 'auto',
        })}
      >
        <Box sx={{ px: 1, py: 1.5 }}>
          <Brand />
        </Box>
        {primaryNav.map((entry) => item(entry))}
        <GuidesLink showLabel showArrow block />
        <Divider sx={{ my: 1, borderColor: hairline }} />
        {secondaryNav.map((entry) => item(entry))}
        <Box sx={{ flexGrow: 1 }} />
        <Divider sx={{ my: 1, borderColor: hairline }} />
        {item(settingsNav)}
        <Box sx={{ px: 1.25, pt: 0.5, minWidth: 0, display: 'flex' }}>
          <DBChip />
        </Box>
      </Box>
      {/* scroll anchor of "back to top" */}
      <Box id={anchor} />
    </>
  )
})

const DesktopHeader = memo(function DesktopHeader({
  anchor,
}: {
  anchor: string
}) {
  const { t } = useTranslation('ui')
  // the labels fit from ~1200px; below that the items are icons with tooltips
  const showLabels = useMediaQuery('(min-width: 1200px)')
  return (
    <AppBar position="sticky" elevation={0} sx={barSx} id={anchor}>
      <Toolbar
        component="nav"
        aria-label={t('mainNav')}
        sx={{ minHeight: '56px !important', gap: 0.5, px: { md: 2 } }}
      >
        <Brand />
        <Divider
          orientation="vertical"
          flexItem
          sx={{ mx: 1.5, my: 1.5, borderColor: hairline }}
        />
        {primaryNav.map((entry) => (
          <NavItem key={entry.value} entry={entry} showLabel={showLabels} />
        ))}
        <GuidesLink showLabel={showLabels} showArrow={showLabels} />
        <Box sx={{ flexGrow: 1 }} />
        <DriveSyncIcon />
        <SettingsMenu showLabel={showLabels} />
      </Toolbar>
    </AppBar>
  )
})

const dbChip = <DBChip />
const MobileHeader = memo(function MobileHeader({
  anchor,
}: {
  anchor: string
}) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const toggle = useCallback(() => setMobileOpen((open) => !open), [])
  const { t } = useTranslation('ui')
  return (
    <>
      <AppBar position="fixed" elevation={0} sx={barSx}>
        <Drawer
          anchor="right"
          variant="temporary"
          open={mobileOpen}
          onClose={toggle}
          ModalProps={{
            keepMounted: true, // Better open performance on mobile.
          }}
          PaperProps={{
            sx: {
              width: 280,
              bgcolor: giTokens.panel,
              borderLeft: `1px solid ${hairline}`,
            },
          }}
        >
          <Box
            component="nav"
            aria-label={t('mainNav')}
            sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, p: 1.5 }}
          >
            <Box sx={{ px: 1, py: 1.5 }}>
              <Brand onClick={toggle} />
            </Box>
            {primaryNav.map((entry) => (
              <NavItem
                key={entry.value}
                entry={entry}
                showLabel
                block
                onClick={toggle}
              />
            ))}
            <GuidesLink showLabel showArrow block onClick={toggle} />
            {[...secondaryNav, settingsNav].map((entry) => (
              <NavItem
                key={entry.value}
                entry={entry}
                showLabel
                block
                onClick={toggle}
                suffix={entry === settingsNav ? dbChip : undefined}
              />
            ))}
          </Box>
        </Drawer>
        <Toolbar
          sx={{
            minHeight: '56px !important',
            gap: 0.5,
            pl: { sm: 2 },
            pr: 'max(16px, env(safe-area-inset-right))',
          }}
        >
          {/* juanlab: our logo and name, no link to Stellar's beta site */}
          <Brand />
          <Box flexGrow={1} />
          <DriveSyncIcon />
          <IconButton
            aria-label={t('openMenu')}
            onClick={toggle}
            // (the menu's one way in on phones: as bright as the title)
            sx={{ color: 'text.primary', flexShrink: 0 }}
          >
            <MenuIcon />
          </IconButton>
        </Toolbar>
      </AppBar>
      {/* a blank toolbar keeps the space under the fixed bar and is the scroll anchor */}
      <Toolbar id={anchor} sx={{ minHeight: '56px !important' }} />
    </>
  )
})
