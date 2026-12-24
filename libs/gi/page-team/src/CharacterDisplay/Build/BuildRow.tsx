import { TextFieldLazy } from '@genshin-optimizer/common/ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import {
  alpha,
  Box,
  Button,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material'
import { type ReactNode, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { type BuildKind, BuildKindIcon } from '../../BuildSwitcher'
import { focusSx, insetSx, tokens, type } from '../../TeamOptimize/ui'

/** One of a member's builds: what it is, its gear, and what to do with it */
export function BuildRow({
  kind,
  name,
  description,
  facts,
  rating,
  active,
  onUse,
  actions,
  editor,
  children,
}: {
  kind: BuildKind
  name: string
  description?: string
  /** What it is and who uses it, in a few words each */
  facts: readonly string[]
  /** How good its artifacts are */
  rating?: ReactNode
  /** The one in use */
  active: boolean
  onUse: () => void
  actions: ReactNode
  /** In place of its name, to change it */
  editor?: ReactNode
  children: ReactNode
}) {
  const { t } = useTranslation('page_team')
  const about = [...facts, description].filter((text) => !!text).join(' · ')
  return (
    <Box
      sx={(theme) => ({
        ...insetSx,
        borderRadius: tokens.radius.panel,
        p: tokens.pad,
        ...(active && {
          borderColor: alpha(theme.palette.primary.main, 0.55),
        }),
      })}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: 1.25,
          rowGap: 1,
          mb: 1.25,
        }}
      >
        {editor || (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.25,
              flex: '1 1 240px',
              minWidth: 0,
            }}
          >
            <BuildKindIcon kind={kind} sx={{ fontSize: 20 }} />
            <Box sx={{ minWidth: 0 }}>
              <Typography
                noWrap
                component="h4"
                sx={{ fontSize: 15, fontWeight: 650 }}
              >
                {name}
              </Typography>
              {about && (
                <Typography noWrap title={about} sx={type.label}>
                  {about}
                </Typography>
              )}
            </Box>
          </Box>
        )}
        {!editor && rating}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            ml: 'auto',
            flex: { xs: '1 1 100%', sm: '0 0 auto' },
            '& > .MuiButton-root': { ml: { xs: 'auto', sm: 0.5 } },
          }}
        >
          {actions}
          {active ? (
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.5,
                px: 1,
                ml: { xs: 'auto', sm: 0 },
                fontSize: 13,
                fontWeight: 600,
                color: giTokens.signal,
              }}
            >
              <CheckRoundedIcon sx={{ fontSize: 17 }} />
              {t('buildList.inUse', 'In use')}
            </Box>
          ) : (
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              onClick={onUse}
            >
              {t('buildList.use', 'Use')}
            </Button>
          )}
        </Box>
      </Box>
      {children}
    </Box>
  )
}

export function RowAction({
  label,
  icon,
  danger = false,
  onClick,
}: {
  label: string
  icon: ReactNode
  danger?: boolean
  onClick: () => void
}) {
  return (
    <Tooltip arrow title={label}>
      <IconButton
        size="small"
        aria-label={label}
        onClick={onClick}
        sx={{
          width: 32,
          height: 32,
          color: 'text.secondary',
          '& svg': { fontSize: 18 },
          '&:hover': { color: danger ? 'error.light' : 'text.primary' },
          ...focusSx,
        }}
      >
        {icon}
      </IconButton>
    </Tooltip>
  )
}

/** A build's name and description, typed in place */
export function NameEditor({
  name,
  description,
  onChange,
  onDone,
}: {
  name: string
  description: string
  onChange: (change: { name?: string; description?: string }) => void
  onDone: () => void
}) {
  const { t } = useTranslation('build')
  const nameRef = useRef<HTMLInputElement>(null)
  // (not `autoFocus`: the menu that made a new build still holds the focus then)
  useEffect(() => nameRef.current?.focus(), [])
  return (
    <Box
      component="form"
      onSubmit={(e) => {
        e.preventDefault()
        onDone()
      }}
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 1,
        flex: '1 1 320px',
        minWidth: 0,
      }}
    >
      <TextFieldLazy
        inputRef={nameRef}
        size="small"
        label={t('buildRealCard.edit.label')}
        value={name}
        onChange={(name) => onChange({ name })}
        onFocus={(e) => e.target.select()}
        sx={{ flex: '1 1 180px' }}
      />
      <TextFieldLazy
        size="small"
        label={t('buildRealCard.edit.desc')}
        value={description}
        onChange={(description) => onChange({ description })}
        sx={{ flex: '1 1 180px' }}
      />
      <Button type="submit" size="small" variant="outlined" color="inherit">
        {t('page_team:buildList.done', 'Done')}
      </Button>
    </Box>
  )
}
