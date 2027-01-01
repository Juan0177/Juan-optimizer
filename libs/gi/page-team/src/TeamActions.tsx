import { useBoolState } from '@genshin-optimizer/common/react-util'
import { downloadJson, ImgIcon } from '@genshin-optimizer/common/ui'
import { useDatabase, useTeam } from '@genshin-optimizer/gi/db-ui'
import { TeamDelModal } from '@genshin-optimizer/gi/ui'
import { countUse } from '@genshin-optimizer/gi/usage'
import CheckBoxIcon from '@mui/icons-material/CheckBox'
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank'
import CollectionsOutlinedIcon from '@mui/icons-material/CollectionsOutlined'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import DeleteForeverIcon from '@mui/icons-material/DeleteForever'
import FileDownloadIcon from '@mui/icons-material/FileDownload'
import FileUploadIcon from '@mui/icons-material/FileUpload'
import LinkRoundedIcon from '@mui/icons-material/LinkRounded'
import MoreHorizRoundedIcon from '@mui/icons-material/MoreHorizRounded'
import type { ButtonProps } from '@mui/material'
import {
  Box,
  Button,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
  Tooltip,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import gcsimIcon from './CharacterDisplay/Tabs/TabTheorycraft/gcsim.png'
import { GcsimDialog } from './gcsim/GcsimDialog'
import { shareIdOfTeam } from './share/guest'
import { ShareLinkPopover, useShareLink } from './share/ShareLink'
import { TeamBuildsDialog } from './TeamBuildsDialog'
import { hasKqmBuilds, kqmTcBuilds } from './TeamOptimize/kqmShownBuilds'
import { versionsOf } from './TeamOptimize/kqmVersions'
import { teamExportSettings } from './teamExport'

/**
 * juanlab: niente link brevi per ora. Il Worker di Stellar li dà con l'indirizzo di stellaroptimizer.com
 * (da un altro sito apre il team sul loro sito, non sul nostro): da decidere nella issue "Decisione richiesta"
 */
export const TEAM_SHARE = false

/**
 * Export / duplicate / delete, next to the team's name on every tab of the team page: buttons, or
 * one menu on a phone or a tablet (the name keeps its room)
 */
export function TeamActions({
  teamId,
  builds = false,
  kqm = false,
}: {
  teamId: string
  /** The picture of the members' builds too */
  builds?: boolean
  /** On the KQM tab: its builds are exported, once it has some */
  kqm?: boolean
}) {
  const { t } = useTranslation('page_team')
  const navigate = useNavigate()
  const database = useDatabase()
  const name = useTeam(teamId, (team) => team?.name) ?? ''
  const noChars = useTeam(
    teamId,
    (team) => !team?.loadoutData.some((datum) => datum)
  )
  const [showDel, onShowDel, onHideDel] = useBoolState()
  const [showGcsim, onShowGcsim, onHideGcsim] = useBoolState()
  const [showBuilds, onShowBuilds, onHideBuilds] = useBoolState()
  const [exportAnchor, setExportAnchor] = useState<HTMLElement>()
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement>()
  const closeMenus = () => {
    setExportAnchor(undefined)
    setMenuAnchor(undefined)
  }
  const link = useShareLink(teamId, kqm)
  // (a team opened by a link: there is no list it could be copied or deleted in)
  const isGuest = !!shareIdOfTeam(teamId)
  const [withKqm, setWithKqm] = useState(false)
  const openMenu = (set: (anchor: HTMLElement) => void, at: HTMLElement) => {
    setWithKqm(kqm && hasKqmBuilds(database, teamId))
    setVersionCount(versionsOf(database, teamId).length)
    set(at)
  }
  // (each member's build in use, or every build of the characters)
  const [allBuilds, setAllBuilds] = useState(false)
  const [versionCount, setVersionCount] = useState(0)
  const [withVersions, setWithVersions] = useState(true)
  // the export button's short-lived note: copied, or saved as a file instead
  const [note, setNote] = useState<string>()
  useEffect(() => {
    if (!note) return
    const timer = setTimeout(() => setNote(undefined), 2200)
    return () => clearTimeout(timer)
  }, [note])
  const theme = useTheme()
  const compact = !useMediaQuery(theme.breakpoints.up('md'))

  const exported = () => {
    countUse('team-export')
    const settingsOf = (id: string) =>
      teamExportSettings(database, id, {
        everyBuild: allBuilds,
        buildsInUse: withKqm
          ? kqmTcBuilds(
              database,
              id,
              t('kqmSave.name', {
                defaultValue: 'KQM · {{team}}',
                team: database.teams.get(id)?.name ?? '',
              })
            )
          : undefined,
      })
    const versions = withVersions ? versionsOf(database, teamId) : []
    return JSON.stringify(
      database.teams.export(
        teamId,
        settingsOf(teamId),
        versions.map((id) => ({ teamId: id, settings: settingsOf(id) }))
      )
    )
  }
  const saveFile = (json = exported()) =>
    downloadJson(`stellar-team-${fileSlug(name)}.json`, json)
  const copy = async () => {
    closeMenus()
    const json = exported()
    try {
      await navigator.clipboard.writeText(json)
      setNote(t('teamSettings.exportCopied', 'Team copied to the clipboard'))
    } catch {
      saveFile(json)
      setNote(
        t(
          'teamSettings.exportCopyFailed',
          'Could not copy to the clipboard: saved as a file instead'
        )
      )
    }
  }
  // (the copy's members get their own loadouts: editing one team leaves the other as it is)
  const onDup = () => {
    countUse('team-copy')
    navigate(
      `/teams/${database.teams.duplicate(teamId, { isolateLoadouts: true })}`
    )
  }
  const onDel = () => {
    // an empty team has nothing to lose: no confirmation needed
    if (!noChars) return onShowDel()
    database.teams.remove(teamId)
    navigate('/teams')
  }
  const exportItems = [
    <MenuItem key="copy" onClick={copy}>
      <ListItemIcon>
        <ContentCopyIcon fontSize="small" />
      </ListItemIcon>
      <ListItemText>
        {t('teamSettings.exportCopy', 'Copy to clipboard')}
      </ListItemText>
    </MenuItem>,
    <MenuItem
      key="file"
      onClick={() => {
        closeMenus()
        saveFile()
      }}
    >
      <ListItemIcon>
        <FileDownloadIcon fontSize="small" />
      </ListItemIcon>
      <ListItemText>
        {t('teamSettings.exportFile', 'Save as file')}
      </ListItemText>
    </MenuItem>,
    <MenuItem
      key="gcsim"
      onClick={() => {
        closeMenus()
        onShowGcsim()
      }}
    >
      <ListItemIcon>
        <ImgIcon src={gcsimIcon} />
      </ListItemIcon>
      <ListItemText>
        {t('teamSettings.exportGcsim', 'gcsim config…')}
      </ListItemText>
    </MenuItem>,
    <Divider key="divider" />,
    <MenuItem
      key="all"
      role="menuitemcheckbox"
      aria-checked={allBuilds}
      onClick={() => setAllBuilds((all) => !all)}
    >
      <ListItemIcon>
        {allBuilds ? (
          <CheckBoxIcon fontSize="small" color="primary" />
        ) : (
          <CheckBoxOutlineBlankIcon fontSize="small" />
        )}
      </ListItemIcon>
      <ListItemText
        primary={t('teamSettings.exportAllBuilds', 'Include every saved build')}
        secondary={
          withKqm
            ? allBuilds
              ? t(
                  'teamSettings.exportKqmAllBuilds',
                  'The KQM builds, and all builds of these characters'
                )
              : t(
                  'teamSettings.exportKqmBuilds',
                  'Only the KQM builds shown here'
                )
            : allBuilds
              ? t(
                  'teamSettings.exportAllBuildsOn',
                  'All builds of these characters'
                )
              : t(
                  'teamSettings.exportAllBuildsOff',
                  'Only the build each member uses'
                )
        }
        secondaryTypographyProps={{ fontSize: 12 }}
      />
    </MenuItem>,
    versionCount > 0 && (
      <MenuItem
        key="versions"
        role="menuitemcheckbox"
        aria-checked={withVersions}
        onClick={() => setWithVersions((on) => !on)}
      >
        <ListItemIcon>
          {withVersions ? (
            <CheckBoxIcon fontSize="small" color="primary" />
          ) : (
            <CheckBoxOutlineBlankIcon fontSize="small" />
          )}
        </ListItemIcon>
        <ListItemText>
          {t('teamOpt.versions.teamVariantsCount', {
            defaultValue: 'Team variants ({{count}})',
            count: versionCount,
          })}
        </ListItemText>
      </MenuItem>
    ),
  ]
  const dialogs = (
    <>
      <TeamDelModal
        teamId={teamId}
        show={showDel}
        onHide={onHideDel}
        onDel={() => navigate('/teams')}
      />
      <GcsimDialog
        open={showGcsim}
        onClose={onHideGcsim}
        teamId={teamId}
        fromKqm={kqm}
      />
      {showBuilds && (
        <TeamBuildsDialog teamId={teamId} onClose={onHideBuilds} />
      )}
      <ShareLinkPopover {...link} />
    </>
  )
  const linkLabel = t('teamShare.button', 'Share link')
  const buildsLabel = t('teamBuilds.button', 'Team builds')
  if (compact)
    return (
      <Box sx={{ flexShrink: 0 }}>
        {dialogs}
        <Tooltip
          open={!!note}
          title={note ?? ''}
          placement="bottom-end"
          disableHoverListener
          disableFocusListener
          disableTouchListener
        >
          <IconButton
            aria-label={t('teamSettings.actions', 'Team actions')}
            aria-haspopup="menu"
            aria-expanded={menuAnchor ? 'true' : undefined}
            onClick={(e) => openMenu(setMenuAnchor, e.currentTarget)}
          >
            <MoreHorizRoundedIcon />
          </IconButton>
        </Tooltip>
        <Menu
          anchorEl={menuAnchor}
          open={!!menuAnchor}
          onClose={closeMenus}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        >
          {TEAM_SHARE && !noChars && (
            <MenuItem
              onClick={() => {
                link.share(menuAnchor)
                closeMenus()
              }}
            >
              <ListItemIcon>
                <LinkRoundedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText>{linkLabel}</ListItemText>
            </MenuItem>
          )}
          {builds && !noChars && (
            <MenuItem
              onClick={() => {
                closeMenus()
                onShowBuilds()
              }}
            >
              <ListItemIcon>
                <CollectionsOutlinedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText>{buildsLabel}</ListItemText>
            </MenuItem>
          )}
          {!noChars && !isGuest && (
            <MenuItem onClick={onDup}>
              <ListItemIcon>
                <ContentCopyIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText>{t('teamSettings.dupBtn')}</ListItemText>
            </MenuItem>
          )}
          {!noChars && (
            <ListSubheader
              role="presentation"
              sx={{ bgcolor: 'transparent', lineHeight: '32px' }}
            >
              {t('teamSettings.exportBtn')}
            </ListSubheader>
          )}
          {!noChars && exportItems}
          {!noChars && !isGuest && <Divider />}
          {!isGuest && (
            <MenuItem
              onClick={() => {
                closeMenus()
                onDel()
              }}
              sx={{ color: 'error.main' }}
            >
              <ListItemIcon sx={{ color: 'inherit' }}>
                <DeleteForeverIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText>{t('teamSettings.deleteBtn')}</ListItemText>
            </MenuItem>
          )}
        </Menu>
      </Box>
    )
  return (
    <Box sx={{ display: 'flex', gap: 1, flexShrink: 0 }}>
      {dialogs}
      {TEAM_SHARE && (
        <ActionButton
          icon={<LinkRoundedIcon />}
          label={linkLabel}
          disabled={noChars}
          aria-haspopup="dialog"
          aria-expanded={link.anchor ? 'true' : undefined}
          onClick={(e) => link.share(e.currentTarget)}
        />
      )}
      {builds && !noChars && (
        <ActionButton
          icon={<CollectionsOutlinedIcon />}
          label={buildsLabel}
          onClick={onShowBuilds}
        />
      )}
      <Tooltip
        open={!!note}
        title={note ?? ''}
        placement="bottom"
        disableHoverListener
        disableFocusListener
        disableTouchListener
      >
        <span style={{ display: 'inline-flex' }}>
          <ActionButton
            icon={<FileUploadIcon />}
            label={t('teamSettings.exportBtn')}
            disabled={noChars}
            aria-haspopup="menu"
            aria-expanded={exportAnchor ? 'true' : undefined}
            onClick={(e) => openMenu(setExportAnchor, e.currentTarget)}
          />
        </span>
      </Tooltip>
      <Menu
        anchorEl={exportAnchor}
        open={!!exportAnchor}
        onClose={closeMenus}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {exportItems}
      </Menu>
      {!isGuest && (
        <>
          <ActionButton
            icon={<ContentCopyIcon />}
            label={t('teamSettings.dupBtn')}
            disabled={noChars}
            onClick={onDup}
          />
          <ActionButton
            icon={<DeleteForeverIcon />}
            label={t('teamSettings.deleteBtn')}
            color="error"
            onClick={onDel}
          />
        </>
      )}
    </Box>
  )
}

const fileSlug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'team'

/** The theme's tonal buttons: neutral for export/duplicate, red-tinted for delete. */
function ActionButton({
  icon,
  label,
  color = 'secondary',
  ...props
}: {
  icon: ReactNode
  label: string
} & Pick<
  ButtonProps,
  'disabled' | 'onClick' | 'color' | 'aria-haspopup' | 'aria-expanded'
>) {
  return (
    <Button
      size="small"
      variant="contained"
      color={color}
      startIcon={icon}
      {...props}
    >
      {label}
    </Button>
  )
}
