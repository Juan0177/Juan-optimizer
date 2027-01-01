import { useDataManagerKeys } from '@genshin-optimizer/common/database-ui'
import { AnvilIcon } from '@genshin-optimizer/common/svgicons'
import {
  isPlainLeftClick,
  LeftToRight,
  useOptimisticValue,
} from '@genshin-optimizer/common/ui'
import { shouldShowDevComponents } from '@genshin-optimizer/common/util'
import {
  useDatabase,
  useDBMeta,
  useTeamCounts,
} from '@genshin-optimizer/gi/db-ui'
import { DriveSyncIcon } from '@genshin-optimizer/gi/drive-sync'
import { htmlLang } from '@genshin-optimizer/gi/i18n'
import { FlowerIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens, isHolidaySeason } from '@genshin-optimizer/gi/theme'
import { countUse } from '@genshin-optimizer/gi/usage'
import ArticleIcon from '@mui/icons-material/Article'
import BookIcon from '@mui/icons-material/Book'
import ConstructionIcon from '@mui/icons-material/Construction'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import FeedbackOutlinedIcon from '@mui/icons-material/FeedbackOutlined'
import GroupsIcon from '@mui/icons-material/Groups'
import MenuIcon from '@mui/icons-material/Menu'
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded'
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded'
import PeopleIcon from '@mui/icons-material/People'
import ScannerIcon from '@mui/icons-material/Scanner'
import SettingsIcon from '@mui/icons-material/Settings'
import SmartToyRoundedIcon from '@mui/icons-material/SmartToyRounded'
import StorageIcon from '@mui/icons-material/Storage'
import {
  AppBar,
  alpha,
  Box,
  Button,
  ButtonBase,
  Divider,
  Drawer,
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
import { folderOf, GUIDES_PATH } from '../../seo/paths'
import { BETA, BetaBadge } from './BetaSiteLink'
import { openFeedback } from './Feedback'
import goLogo from './go_logo.svg'
import { HolidayCap } from './HolidayCap'
import { LogoOrbit } from './LogoOrbit'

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
]
const mcpNav: NavEntry = {
  i18Key: 'mcp',
  icon: <SmartToyRoundedIcon />,
  to: '/mcp',
  value: 'mcp',
}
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
/** In the mobile drawer, after the guides */
const drawerNav = [mcpNav, ...secondaryNav, settingsNav]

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
        borderRadius: 999,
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
        borderRadius: 999,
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
    borderRadius: 999,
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
  const { t, i18n } = useTranslation('ui')
  const label = t('tabs.guides')
  const link = (
    <Button
      variant="text"
      color="inherit"
      href={folderOf(htmlLang(i18n.resolvedLanguage ?? 'en')) + GUIDES_PATH}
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
  const [holiday] = useState(isHolidaySeason)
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
      {/* the logo: gold orbit + polestar mark with the serif wordmark (outlined, no font file);
          in the winter holidays, a cap on the orbit */}
      <Box sx={{ position: 'relative', display: 'flex', minWidth: 0 }}>
        <Box
          component="img"
          src={goLogo}
          alt={t('pageTitle')}
          sx={{
            height: 22,
            width: 'auto',
            // (its own: the tabs beside it keep their place while it loads)
            aspectRatio: '667.5 / 78',
            maxWidth: '100%',
            objectFit: 'contain',
            objectPosition: 'left',
            display: 'block',
            minWidth: 0,
          }}
        />
        <LeftToRight>
          <LogoOrbit />
          {holiday && <HolidayCap />}
        </LeftToRight>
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

const barSx = {
  top: 0,
  // translucent, so the page reads as continuing under the bar while scrolling
  bgcolor: alpha(giTokens.inkDeep, 0.78),
  backdropFilter: 'saturate(140%) blur(14px)',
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
  return (
    <SelectNavContext.Provider value={select}>
      <CurrentTabContext.Provider value={currentTab}>
        {isMobile ? (
          <MobileHeader anchor={anchor} />
        ) : (
          <DesktopHeader anchor={anchor} />
        )}
      </CurrentTabContext.Provider>
    </SelectNavContext.Provider>
  )
}

/**
 * From which width the entries' names fit beside their icons, in every language and with a big
 * account's counts (narrower, a tooltip has the name); the beta has a tag more
 */
const LABELS_FROM = BETA ? 1280 : 1200
/** As above, with the name of the Settings and the arrow of the guides */
const ALL_FROM = BETA ? 1380 : 1304

const DesktopHeader = memo(function DesktopHeader({
  anchor,
}: {
  anchor: string
}) {
  const { t } = useTranslation('ui')
  const showLabels = useMediaQuery(`(min-width: ${LABELS_FROM}px)`)
  const showAll = useMediaQuery(`(min-width: ${ALL_FROM}px)`)
  return (
    <AppBar position="sticky" elevation={0} sx={barSx} id={anchor}>
      <Toolbar
        component="nav"
        aria-label={t('mainNav')}
        sx={{ minHeight: '56px !important', gap: 0.5, px: { md: 2 } }}
      >
        <Brand />
        <BetaBadge />
        <Divider
          orientation="vertical"
          flexItem
          sx={{ mx: 1.5, my: 1.5, borderColor: hairline }}
        />
        {primaryNav.map((entry) => (
          <NavItem key={entry.value} entry={entry} showLabel={showLabels} />
        ))}
        <GuidesLink showLabel={showLabels} showArrow={showAll} />
        <Box sx={{ flexGrow: 1 }} />
        <DriveSyncIcon />
        <NavItem entry={mcpNav} showLabel={showLabels} />
        <SettingsMenu showLabel={showAll} />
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
            {drawerNav.map((entry) => (
              <NavItem
                key={entry.value}
                entry={entry}
                showLabel
                block
                onClick={toggle}
                suffix={entry === settingsNav ? dbChip : undefined}
              />
            ))}
            {/* (phones: no floating Feedback button; it is here and in the footer) */}
            <Divider sx={{ my: 1 }} />
            <ButtonBase
              onClick={() => {
                toggle()
                openFeedback()
              }}
              sx={{
                justifyContent: 'flex-start',
                gap: 1.5,
                px: 1.5,
                py: 1.25,
                borderRadius: 1,
                color: 'text.secondary',
                fontSize: 15,
                fontWeight: 600,
                '&:hover': { color: 'text.primary' },
              }}
            >
              <FeedbackOutlinedIcon />
              {t('feedback.button', 'Feedback')}
            </ButtonBase>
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
          <Brand compact />
          <BetaBadge />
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
