import { useBoolState } from '@genshin-optimizer/common/react-util'
import { Fold, TextFieldLazy } from '@genshin-optimizer/common/ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import DriveFileRenameOutlineRoundedIcon from '@mui/icons-material/DriveFileRenameOutlineRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import { Box, ButtonBase, IconButton, Tooltip, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

/** A titled part of the character's page; `folded`: its title opens it */
export function Section({
  title,
  count,
  action,
  folded = false,
  children,
}: {
  title: ReactNode
  count?: number
  action?: ReactNode
  folded?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(!folded)
  const heading = (
    <Typography
      component="h3"
      sx={{ fontSize: 15, fontWeight: 650, lineHeight: '32px' }}
    >
      {title}
      {count !== undefined && (
        <Box
          component="span"
          sx={{
            ml: 0.75,
            fontWeight: 500,
            color: 'text.secondary',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {count}
        </Box>
      )}
    </Typography>
  )
  return (
    <Box component="section">
      <Box
        sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 32 }}
      >
        {folded ? (
          <ButtonBase
            onClick={() => setOpen((open) => !open)}
            aria-expanded={open}
            sx={{
              gap: 0.5,
              pr: 0.5,
              borderRadius: 1,
              '& svg': {
                color: 'text.secondary',
                transform: open ? 'rotate(180deg)' : 'none',
                transition: 'transform .14s',
              },
              '&:hover svg': { color: 'text.primary' },
              '&.Mui-focusVisible': { outline: `2px solid ${giTokens.gold}` },
            }}
          >
            {heading}
            <ExpandMoreRoundedIcon />
          </ButtonBase>
        ) : (
          heading
        )}
        {action && <Box sx={{ ml: 'auto', display: 'flex' }}>{action}</Box>}
      </Box>
      <Fold in={open} unmountOnExit>
        <Box sx={{ pt: 1 }}>{children}</Box>
      </Fold>
    </Box>
  )
}

/** Rows on one inset */
export function Rows({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        borderRadius: 1,
        bgcolor: giTokens.panelDark,
        boxShadow: `inset 0 0 0 1px ${giTokens.hairline}`,
        '& > * + *': { borderTop: `1px solid ${giTokens.hairline}` },
      }}
    >
      {children}
    </Box>
  )
}

/** Something the player named: a click on the pen renames it in place */
export function NamedRow({
  icon,
  name,
  shownName = name,
  onRename,
  meta,
  actions,
}: {
  icon?: ReactNode
  name: string
  shownName?: ReactNode
  onRename: (name: string) => void
  meta: ReactNode
  actions: ReactNode
}) {
  const { t } = useTranslation('page_character')
  const [editing, onEdit, onEditDone] = useBoolState()
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 1,
        px: 1.25,
        py: 0.75,
        minHeight: 52,
      }}
    >
      {icon}
      <Box sx={{ flex: '1 1 160px', minWidth: 0, display: 'grid', gap: 0.25 }}>
        {editing ? (
          <TextFieldLazy
            size="small"
            autoFocus
            value={name}
            onChange={(next) => {
              if (next.trim()) onRename(next.trim())
              onEditDone()
            }}
          />
        ) : (
          <Typography noWrap sx={{ fontSize: 14, fontWeight: 600 }}>
            {shownName}
          </Typography>
        )}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 0.75,
            fontSize: 12.5,
            color: 'text.secondary',
          }}
        >
          {meta}
        </Box>
      </Box>
      <Box sx={{ display: 'flex', gap: 0.25 }}>
        <RowAction
          label={t('charContentModal.rename', 'Rename')}
          onClick={onEdit}
        >
          <DriveFileRenameOutlineRoundedIcon fontSize="small" />
        </RowAction>
        {actions}
      </Box>
    </Box>
  )
}

export function RowAction({
  label,
  onClick,
  danger = false,
  disabled = false,
  children,
}: {
  label: string
  onClick: () => void
  danger?: boolean
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <Tooltip title={label}>
      <span>
        <IconButton
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
          sx={{
            width: 34,
            height: 34,
            color: 'text.secondary',
            '&:hover': { color: danger ? 'error.main' : 'text.primary' },
          }}
        >
          {children}
        </IconButton>
      </span>
    </Tooltip>
  )
}

/** "In use by 3 teams" */
export function TeamsMeta({ teams }: { teams: number }) {
  const { t } = useTranslation('page_character')
  return (
    <span>
      {teams
        ? t('charContentModal.buildTeams', {
            defaultValue_one: 'In use by {{count}} team',
            defaultValue_other: 'In use by {{count}} teams',
            count: teams,
          })
        : t('charContentModal.buildNoTeams', 'No team uses it')}
    </span>
  )
}
