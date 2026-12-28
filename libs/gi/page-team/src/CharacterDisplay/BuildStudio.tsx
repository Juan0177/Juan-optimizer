import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { ImgIcon, InfoTooltipInline } from '@genshin-optimizer/common/ui'
import {
  CharacterContext,
  TeamCharacterContext,
  useDatabase,
  useDBMeta,
} from '@genshin-optimizer/gi/db-ui'
import { CharacterName, CharIconSide } from '@genshin-optimizer/gi/ui'
import { countUse } from '@genshin-optimizer/gi/usage'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import NoteAddOutlinedIcon from '@mui/icons-material/NoteAddOutlined'
import ScienceIcon from '@mui/icons-material/Science'
import SearchRoundedIcon from '@mui/icons-material/SearchRounded'
import {
  Box,
  Button,
  Dialog,
  DialogContent,
  IconButton,
  InputAdornment,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'
import {
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'
import {
  type BuildOption,
  buildKindLabel,
  filterOptions,
  isTcKind,
  memberBuildOptions,
} from '../BuildSwitcher'
import { uniqueName } from '../buildNames'
import { GcsimDialog } from '../gcsim/GcsimDialog'
import { MemberContexts } from '../Members/MemberContexts'
import { hairline, tokens, type, useBatches } from '../TeamOptimize/ui'
import { EquippedRow } from './Build/EquippedRow'
import { SavedRow } from './Build/SavedRow'
import { TcRow } from './Build/TcRow'
import gcsimIcon from './Tabs/TabTheorycraft/gcsim.png'
import { useTheorycraftThisBuild } from './Tabs/TabUpgradeOpt/ImproveSections'

/** The member whose builds the team page's studio shows (none: closed) */
let studioTarget: { teamId: string; teamCharId: string } | undefined
const studioListeners = new Set<() => void>()
function setStudioTarget(target: typeof studioTarget) {
  studioTarget = target
  for (const listener of studioListeners) listener()
}
const subscribeStudio = (listener: () => void) => {
  studioListeners.add(listener)
  return () => {
    studioListeners.delete(listener)
  }
}

/** Opens a member's builds in the team page's studio */
export const openBuildStudio = (teamId: string, teamCharId: string) => {
  countUse('build-studio')
  setStudioTarget({ teamId, teamCharId })
}

/**
 * The team page's studio, once, above its content: it stays open while the member's page draws
 * again (a member whose build in use is deleted, or put back)
 */
export function BuildStudioHost({ teamId }: { teamId: string }) {
  const target = useSyncExternalStore(
    subscribeStudio,
    () => studioTarget,
    () => undefined
  )
  const { pathname } = useLocation()
  // (another page, another team, or Back: closed, never shown again later)
  useEffect(() => () => setStudioTarget(undefined), [pathname, teamId])
  if (!target || target.teamId !== teamId) return null
  return (
    <BuildStudio
      teamId={target.teamId}
      teamCharId={target.teamCharId}
      open
      onClose={() => setStudioTarget(undefined)}
    />
  )
}

/**
 * A member's builds, to switch, edit, copy or delete: Equipped, then the saved builds in one list
 * (of the character's own gear, then theorycraft ones: rolls, Direct stats, imported, KQM). A
 * full-screen sheet on phones.
 */
export function BuildStudio({
  teamId,
  teamCharId,
  open,
  onClose,
}: {
  teamId: string
  teamCharId: string
  open: boolean
  onClose: () => void
}) {
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down('sm'), { noSsr: true })
  const titleId = useId()
  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={phone}
      fullWidth
      maxWidth="lg"
      aria-labelledby={titleId}
      PaperProps={{
        sx: {
          bgcolor: tokens.panel,
          backgroundImage: 'none',
          border: { sm: hairline },
          borderRadius: { xs: 0, sm: 2 },
        },
      }}
    >
      {open && (
        <MemberContexts
          teamId={teamId}
          teamCharId={teamCharId}
          missing={<StudioMissing titleId={titleId} onClose={onClose} />}
        >
          <StudioContent titleId={titleId} onClose={onClose} />
        </MemberContexts>
      )}
    </Dialog>
  )
}

function StudioMissing({
  titleId,
  onClose,
}: {
  titleId: string
  onClose: () => void
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 2 }}>
      <Typography id={titleId} component="h2" sx={{ ...type.title, flex: 1 }}>
        {t(
          'buildStudio.missing',
          'This member is no longer in the team, or its character was removed.'
        )}
      </Typography>
      <IconButton
        onClick={onClose}
        aria-label={t('buildStudio.close', 'Close')}
      >
        <CloseRoundedIcon />
      </IconButton>
    </Box>
  )
}

function StudioContent({
  titleId,
  onClose,
}: {
  titleId: string
  onClose: () => void
}) {
  const { t } = useTranslation(['page_team', 'build'])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const builds = useDataManagerValues(database.builds)
  const buildTcs = useDataManagerValues(database.buildTcs)
  const { teamId, team, teamCharId, teamChar } =
    useContext(TeamCharacterContext)
  const {
    character: { equippedArtifacts, equippedWeapon },
  } = useContext(CharacterContext)
  const characterKey = teamChar.key
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<string>()
  const [newAnchor, setNewAnchor] = useState<HTMLElement | null>(null)
  const [gcsim, setGcsim] = useState(false)
  const theorycraft = useTheorycraftThisBuild()
  // (recomputed when the team or any build changes)
  const options = useMemo(
    () =>
      team && builds && buildTcs
        ? memberBuildOptions(database, teamId, teamCharId)
        : undefined,
    [database, teamId, teamCharId, team, builds, buildTcs]
  )
  if (!options) return null
  const kindLabel = (kind: BuildOption['kind']) => buildKindLabel(t, kind)
  // (one list: the theorycraft ones after the ones of the character's own gear)
  const saved = filterOptions(
    [...options.saved, ...options.tc],
    query,
    kindLabel
  )
  const total = options.saved.length + options.tc.length
  const use = ({ datum }: BuildOption) => {
    database.teams.setLoadoutDatum(teamId, teamCharId, datum)
    onClose()
  }

  const newBuild = (fromEquipped: boolean) => {
    setNewAnchor(null)
    const id = database.builds.new({
      characterKey,
      name: uniqueName(
        database.builds.forCharacter(characterKey).map((b) => b.name),
        fromEquipped
          ? t('build:buildEqCard.copy.nameReal', 'Equipped (copy)')
          : t('buildStudio.newName', 'New build')
      ),
      ...(fromEquipped && {
        artifactIds: { ...equippedArtifacts },
        weaponId: equippedWeapon,
      }),
      srcTeamCharId: teamCharId,
      srcTeamId: teamId,
    })
    if (!id) return
    countUse('save-build')
    setQuery('')
    setEditing(id)
  }

  return (
    <>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: 1.25,
          rowGap: 1,
          px: { xs: 1.5, sm: 2.5 },
          py: 1.25,
          borderBottom: hairline,
        }}
      >
        <CharIconSide characterKey={characterKey} />
        <Typography
          noWrap
          id={titleId}
          component="h2"
          sx={{ ...type.title, flex: '1 1 0', minWidth: 0 }}
        >
          <CharacterName characterKey={characterKey} gender={gender} />
          {' · '}
          {t('buildStudio.title', 'Builds')}
        </Typography>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 1,
            order: { xs: 1, sm: 0 },
            flex: { xs: '1 1 100%', sm: '0 0 auto' },
          }}
        >
          {total > 6 && (
            <TextField
              size="small"
              placeholder={t('buildSwitch.search', 'Search builds')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              inputProps={{
                'aria-label': t('buildSwitch.search', 'Search builds'),
              }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon sx={{ fontSize: 18 }} />
                  </InputAdornment>
                ),
              }}
              sx={{
                flex: { xs: 1, sm: 'none' },
                width: { sm: 220 },
                '& .MuiOutlinedInput-root': {
                  height: 34,
                  bgcolor: tokens.inset,
                  borderRadius: tokens.radius.control,
                  fontSize: 13.5,
                },
              }}
            />
          )}
          <Button
            color="inherit"
            size="small"
            startIcon={<ImgIcon src={gcsimIcon} />}
            onClick={() => setGcsim(true)}
          >
            {t('buildStudio.gcsim', 'gcsim')}
          </Button>
          <GcsimDialog
            open={gcsim}
            onClose={() => setGcsim(false)}
            teamId={teamId}
            teamCharIds={[teamCharId]}
          />
          <Button
            variant="contained"
            color="secondary"
            size="small"
            startIcon={<AddRoundedIcon />}
            endIcon={<ExpandMoreRoundedIcon />}
            aria-haspopup="menu"
            aria-expanded={!!newAnchor}
            onClick={(e) => setNewAnchor(e.currentTarget)}
          >
            {t('buildStudio.new', 'New build')}
          </Button>
          <Menu
            anchorEl={newAnchor}
            open={!!newAnchor}
            onClose={() => {
              setNewAnchor(null)
              newAnchor?.focus()
            }}
            // (a new build's name gets the focus, not the button)
            disableRestoreFocus
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          >
            <MenuItem onClick={() => newBuild(true)}>
              <ListItemIcon>
                <ContentCopyRoundedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={t('buildStudio.fromEquipped', 'Copy of equipped gear')}
              />
            </MenuItem>
            <MenuItem onClick={() => newBuild(false)}>
              <ListItemIcon>
                <NoteAddOutlinedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={t('buildStudio.empty', 'Empty saved build')}
              />
            </MenuItem>
            <MenuItem
              onClick={() => {
                setNewAnchor(null)
                theorycraft()
                onClose()
              }}
            >
              <ListItemIcon>
                <ScienceIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={t(
                  'loadoutSettings.theorycraftBtn',
                  'Theorycraft this build'
                )}
              />
            </MenuItem>
          </Menu>
        </Box>
        <IconButton
          onClick={onClose}
          aria-label={t('buildStudio.close', 'Close')}
        >
          <CloseRoundedIcon />
        </IconButton>
      </Box>
      <DialogContent
        sx={{
          display: 'grid',
          gap: 2.5,
          gridTemplateColumns: 'minmax(0, 1fr)',
          px: { xs: 1.5, sm: 2.5 },
          py: 2,
        }}
      >
        {!query && (
          <EquippedRow
            active={options.equipped.active}
            onUse={() => use(options.equipped)}
            onOpened={onClose}
          />
        )}
        <Section
          label={t('buildSwitch.saved', 'Saved builds')}
          tip={t(
            'buildSwitch.savedTip',
            'Builds you saved: from your own artifacts and weapon, or from rolls and typed-in stats. Using one doesn’t change what any character has equipped.'
          )}
        >
          <Rows
            listKey={query}
            options={saved}
            empty={
              query
                ? t('buildSwitch.noMatch', 'No build matches')
                : t('buildStudio.noSaved', 'No saved builds yet')
            }
            render={(option) =>
              option.kind === 'saved' ? (
                <SavedRow
                  key={option.key}
                  buildId={option.datum.buildId!}
                  facts={buildFacts(t, option)}
                  active={option.active}
                  onUse={() => use(option)}
                  onOpened={onClose}
                  editing={editing === option.datum.buildId}
                  setEditing={(on) =>
                    setEditing(on ? option.datum.buildId : undefined)
                  }
                />
              ) : (
                <TcRow
                  key={option.key}
                  buildTcId={option.datum.buildTcId!}
                  kind={option.kind}
                  facts={buildFacts(t, option)}
                  active={option.active}
                  onUse={() => use(option)}
                />
              )
            }
          />
        </Section>
      </DialogContent>
    </>
  )
}

function Section({
  label,
  tip,
  children,
}: {
  label: string
  tip: string
  children: ReactNode
}) {
  return (
    <Box
      component="section"
      sx={{ display: 'grid', gap: 1, gridTemplateColumns: 'minmax(0, 1fr)' }}
    >
      <Typography
        component="h3"
        sx={{
          ...type.label,
          fontSize: 13,
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
        }}
      >
        {label}
        <InfoTooltipInline title={tip} />
      </Typography>
      {children}
    </Box>
  )
}

/** The builds, a screenful at once (the rest after the first paint) */
function Rows({
  listKey,
  options,
  empty,
  render,
}: {
  listKey: string
  options: BuildOption[]
  empty: string
  render: (option: BuildOption) => ReactNode
}) {
  const shown = useBatches(options.length, 6, 6, listKey)
  if (!options.length)
    return <Typography sx={{ ...type.label, py: 0.5 }}>{empty}</Typography>
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 1.25,
        gridTemplateColumns: 'minmax(0, 1fr)',
      }}
    >
      {options.slice(0, shown).map(render)}
    </Box>
  )
}

/** What kind of build it is, and the teams on it, a few words each */
const buildFacts = (
  t: TFunction,
  { kind, own, otherTeams }: BuildOption
): string[] =>
  [
    isTcKind(kind) && buildKindLabel(t, kind),
    own && t('buildSwitch.ownBuild', 'This team’s'),
    otherTeams > 0 &&
      t('buildSwitch.otherTeams', {
        defaultValue_one: 'Also on {{count}} team',
        defaultValue_other: 'Also on {{count}} teams',
        count: otherTeams,
      }),
  ].filter((fact) => fact !== false)
