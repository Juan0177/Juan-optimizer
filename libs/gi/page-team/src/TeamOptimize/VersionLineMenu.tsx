import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import DriveFileRenameOutlineRoundedIcon from '@mui/icons-material/DriveFileRenameOutlineRounded'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded'
import StarOutlineRoundedIcon from '@mui/icons-material/StarOutlineRounded'
import TuneRoundedIcon from '@mui/icons-material/TuneRounded'
import UndoRoundedIcon from '@mui/icons-material/UndoRounded'
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import { Divider, ListItemIcon, Menu, MenuItem } from '@mui/material'
import type { ReactNode } from 'react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

/** What can be done with a team of the family; an action left out is not offered */
export interface VersionActions {
  onRename: () => void
  onRunAgain?: () => void
  onSearch?: () => void
  onEditRotation?: () => void
  /** Puts back the rotation it had before the last search */
  onUndoFound?: () => void
  onToggleTeams?: () => void
  onEditVariant?: () => void
  onDuplicate: () => void
  onMakeOriginal?: () => void
  onDelete?: () => void
}

/** The menu of a team's row in the variants panel */
export function VersionLineMenu({
  anchor,
  onClose,
  isEditing,
  isInTeams,
  actions,
}: {
  anchor: HTMLElement | null
  onClose: () => void
  /** Its rotation is open to edit */
  isEditing: boolean
  isInTeams: boolean
  actions: VersionActions
}) {
  const { t } = useTranslation('page_team')
  // (the menu gives the focus back to its button as it closes: a field or a popover opens after)
  const next = useRef<() => void>()
  const item = (
    action: (() => void) | undefined,
    icon: ReactNode,
    label: string,
    {
      isAfter,
      ...props
    }: { isAfter?: boolean; selected?: boolean; color?: string } = {}
  ) =>
    action && (
      <MenuItem
        selected={props.selected}
        onClick={() => {
          onClose()
          if (isAfter) next.current = action
          else action()
        }}
        sx={props.color ? { color: props.color } : undefined}
      >
        <ListItemIcon sx={props.color ? { color: 'inherit' } : undefined}>
          {icon}
        </ListItemIcon>
        {label}
      </MenuItem>
    )
  return (
    <Menu
      anchorEl={anchor}
      open={!!anchor}
      onClose={onClose}
      TransitionProps={{
        onExited: () => {
          next.current?.()
          next.current = undefined
        },
      }}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: 'right' }}
    >
      {item(
        actions.onSearch,
        <AutoFixHighIcon fontSize="small" />,
        t('teamOpt.versions.findRotation', 'Find its best rotation'),
        { isAfter: true }
      )}
      {item(
        actions.onEditRotation,
        <EditOutlinedIcon fontSize="small" />,
        t('teamOpt.versions.editRotation', 'Edit its rotation'),
        { selected: isEditing }
      )}
      {item(
        actions.onUndoFound,
        <UndoRoundedIcon fontSize="small" />,
        t('teamOpt.versions.undoFound', 'Restore its previous rotation')
      )}
      {item(
        actions.onRunAgain,
        <ReplayRoundedIcon fontSize="small" />,
        t('teamOpt.versions.runAgain', 'Run again')
      )}
      {(actions.onSearch || actions.onUndoFound || actions.onRunAgain) && (
        <Divider />
      )}
      {item(
        actions.onRename,
        <DriveFileRenameOutlineRoundedIcon fontSize="small" />,
        t('teamOpt.versions.rename', 'Rename'),
        { isAfter: true }
      )}
      {item(
        actions.onEditVariant,
        <TuneRoundedIcon fontSize="small" />,
        t('teamOpt.versions.editVariant', 'Edit variant')
      )}
      {item(
        actions.onDuplicate,
        <ContentCopyRoundedIcon fontSize="small" />,
        t('teamOpt.versions.duplicate', 'Duplicate')
      )}
      {item(
        actions.onToggleTeams,
        isInTeams ? (
          <VisibilityOffOutlinedIcon fontSize="small" />
        ) : (
          <VisibilityOutlinedIcon fontSize="small" />
        ),
        isInTeams
          ? t('teamOpt.versions.hideFromTeams', 'Hide from Teams tab')
          : t('teamOpt.versions.showInTeams', 'Show in Teams tab')
      )}
      {item(
        actions.onMakeOriginal,
        <StarOutlineRoundedIcon fontSize="small" />,
        t('teamOpt.versions.makeOriginal', 'Make it the original')
      )}
      {item(
        actions.onDelete,
        <DeleteOutlineIcon fontSize="small" />,
        t('teamOpt.versions.deleteConfirm', 'Delete'),
        { color: 'error.main' }
      )}
    </Menu>
  )
}
