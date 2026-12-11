import { useBoolState } from '@genshin-optimizer/common/react-util'
import { downloadJson, ImgIcon } from '@genshin-optimizer/common/ui'
import type {
  ArtCharDatabase,
  LoadoutDataExportSetting,
} from '@genshin-optimizer/gi/db'
import { defLoadoutExportSetting } from '@genshin-optimizer/gi/db'
import { useDatabase, useTeam } from '@genshin-optimizer/gi/db-ui'
import { TeamDelModal } from '@genshin-optimizer/gi/ui'
import CheckBoxIcon from '@mui/icons-material/CheckBox'
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import DeleteForeverIcon from '@mui/icons-material/DeleteForever'
import FileDownloadIcon from '@mui/icons-material/FileDownload'
import FileUploadIcon from '@mui/icons-material/FileUpload'
import type { ButtonProps } from '@mui/material'
import {
  Box,
  Button,
  Divider,
  ListItemIcon,
  ListItemText,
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

/** Export / duplicate / delete, next to the team's name on every tab of the team page. */
export function TeamActions({ teamId }: { teamId: string }) {
  const { t } = useTranslation('page_team')
  const navigate = useNavigate()
  const database = useDatabase()
  const team = useTeam(teamId)!
  const noChars = team.loadoutData.every((id) => !id)
  const [showDel, onShowDel, onHideDel] = useBoolState()
  const [showGcsim, onShowGcsim, onHideGcsim] = useBoolState()
  const [exportAnchor, setExportAnchor] = useState<HTMLElement>()
  // (each member's build in use, or every build of the characters)
  const [allBuilds, setAllBuilds] = useState(false)
  // the export button's short-lived note: copied, or saved as a file instead
  const [note, setNote] = useState<string>()
  useEffect(() => {
    if (!note) return
    const timer = setTimeout(() => setNote(undefined), 2200)
    return () => clearTimeout(timer)
  }, [note])
  const theme = useTheme()
  const compact = !useMediaQuery(theme.breakpoints.up('sm'))

  const exported = () =>
    JSON.stringify(
      database.teams.export(
        teamId,
        allBuilds
          ? everythingExported(database, teamId)
          : activeExported(database, teamId)
      )
    )
  const saveFile = (json = exported()) =>
    downloadJson(`stellar-team-${fileSlug(team.name)}.json`, json)
  const copy = async () => {
    setExportAnchor(undefined)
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
  const onDup = () =>
    navigate(
      `/teams/${database.teams.duplicate(teamId, { isolateLoadouts: true })}`
    )
  const onDel = () => {
    // an empty team has nothing to lose: no confirmation needed
    if (!noChars) return onShowDel()
    database.teams.remove(teamId)
    navigate('/teams')
  }
  return (
    <Box sx={{ display: 'flex', gap: 1, flexShrink: 0 }}>
      <TeamDelModal
        teamId={teamId}
        show={showDel}
        onHide={onHideDel}
        onDel={() => navigate('/teams')}
      />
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
            compact={compact}
            icon={<FileUploadIcon />}
            label={t('teamSettings.exportBtn')}
            disabled={noChars}
            aria-haspopup="menu"
            aria-expanded={exportAnchor ? 'true' : undefined}
            onClick={(e) => setExportAnchor(e.currentTarget)}
          />
        </span>
      </Tooltip>
      <Menu
        anchorEl={exportAnchor}
        open={!!exportAnchor}
        onClose={() => setExportAnchor(undefined)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem onClick={copy}>
          <ListItemIcon>
            <ContentCopyIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>
            {t('teamSettings.exportCopy', 'Copy to clipboard')}
          </ListItemText>
        </MenuItem>
        <MenuItem
          onClick={() => {
            setExportAnchor(undefined)
            saveFile()
          }}
        >
          <ListItemIcon>
            <FileDownloadIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>
            {t('teamSettings.exportFile', 'Save as file')}
          </ListItemText>
        </MenuItem>
        <MenuItem
          onClick={() => {
            setExportAnchor(undefined)
            onShowGcsim()
          }}
        >
          <ListItemIcon>
            <ImgIcon src={gcsimIcon} />
          </ListItemIcon>
          <ListItemText>
            {t('teamSettings.exportGcsim', 'gcsim config…')}
          </ListItemText>
        </MenuItem>
        <Divider />
        <MenuItem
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
            primary={t(
              'teamSettings.exportAllBuilds',
              'Include every saved build'
            )}
            secondary={
              allBuilds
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
        </MenuItem>
      </Menu>
      <GcsimDialog open={showGcsim} onClose={onHideGcsim} teamId={teamId} />
      <ActionButton
        compact={compact}
        icon={<ContentCopyIcon />}
        label={t('teamSettings.dupBtn')}
        disabled={noChars}
        onClick={onDup}
      />
      <ActionButton
        compact={compact}
        icon={<DeleteForeverIcon />}
        label={t('teamSettings.deleteBtn')}
        color="error"
        onClick={onDel}
      />
    </Box>
  )
}

/** The team for an export: the build each member uses (as a TC build), and its multi-targets */
function activeExported(
  database: ArtCharDatabase,
  teamId: string
): LoadoutDataExportSetting {
  return (database.teams.get(teamId)?.loadoutData ?? []).map((datum) => {
    const loadout = datum && database.teamChars.get(datum.teamCharId)
    if (!datum || !loadout) return defLoadoutExportSetting()
    return {
      convertEquipped: datum.buildType === 'equipped',
      convertbuilds:
        datum.buildType === 'real' && datum.buildId ? [datum.buildId] : [],
      convertTcBuilds:
        datum.buildType === 'tc' && datum.buildTcId ? [datum.buildTcId] : [],
      exportCustomMultiTarget:
        loadout.customMultiTargets?.map((_, i) => i) ?? [],
    }
  })
}

/**
 * The whole team for an export: each loadout's equipped and saved builds (as TC builds), its TC
 * builds and its multi-targets
 */
function everythingExported(
  database: ArtCharDatabase,
  teamId: string
): LoadoutDataExportSetting {
  return (database.teams.get(teamId)?.loadoutData ?? []).map((datum) => {
    const loadout = datum && database.teamChars.get(datum.teamCharId)
    if (!datum || !loadout) return defLoadoutExportSetting()
    const { key, customMultiTargets } = loadout
    return {
      convertEquipped: true,
      convertbuilds: database.builds
        .entriesForCharacter(key, datum.teamCharId)
        .map(([id]) => id),
      convertTcBuilds: database.buildTcs
        .entriesForCharacter(key, datum.teamCharId)
        .map(([id]) => id),
      exportCustomMultiTarget: customMultiTargets?.map((_, i) => i) ?? [],
    }
  })
}

const fileSlug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'team'

/** The theme's tonal buttons: neutral for export/duplicate, red-tinted for delete. */
function ActionButton({
  compact,
  icon,
  label,
  color = 'secondary',
  ...props
}: {
  compact: boolean
  icon: ReactNode
  label: string
} & Pick<
  ButtonProps,
  'disabled' | 'onClick' | 'color' | 'aria-haspopup' | 'aria-expanded'
>) {
  const button = (
    <Button
      size="small"
      variant="contained"
      color={color}
      startIcon={compact ? undefined : icon}
      aria-label={compact ? label : undefined}
      sx={compact ? { minWidth: 0, px: 1 } : undefined}
      {...props}
    >
      {compact ? icon : label}
    </Button>
  )
  // a disabled button gets no pointer events: wrap it so the tooltip still shows
  return compact ? (
    <Tooltip title={label}>
      <span>{button}</span>
    </Tooltip>
  ) : (
    button
  )
}
