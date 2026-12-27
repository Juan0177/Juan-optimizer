import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh'
import type { ContainerProps } from '@mui/material'
import {
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { DialogHead } from './OptionTile'
import { hairline, numSx, type } from './ui'

/** A window of the variants panel: its title and its buttons stay in view, the rest scrolls */
export function VersionDialog({
  title,
  label,
  info,
  maxWidth,
  busy,
  onClose,
  footer,
  children,
}: {
  title: ReactNode
  /** The title as text */
  label: string
  info?: ReactNode
  maxWidth: ContainerProps['maxWidth']
  /** It can't be closed now */
  busy?: boolean
  onClose: () => void
  footer: ReactNode
  children: ReactNode
}) {
  const close = () => {
    if (!busy) onClose()
  }
  return (
    <ModalWrapper
      open
      // (a click beside it doesn't lose what was picked: Escape and its close button do)
      onClose={(_, reason) => reason !== 'backdropClick' && close()}
      containerProps={{ maxWidth }}
      aria-label={label}
    >
      <CardThemed
        sx={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          maxHeight: 'calc(100dvh - 16px)',
          '& > *': { flexShrink: 0 },
        }}
      >
        <DialogHead title={title} info={info} onClose={close} />
        <Box
          sx={{
            px: { xs: 1.5, sm: 2.5 },
            py: 2,
            flex: '0 1 auto !important',
            minHeight: 0,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 2.25,
            '& > *': { flexShrink: 0 },
          }}
        >
          {children}
        </Box>
        <Box
          sx={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: 1.5,
            rowGap: 0.75,
            px: { xs: 1.5, sm: 2.5 },
            py: 1.25,
            borderTop: hairline,
          }}
        >
          {footer}
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}

/** The foot of a window that makes variants: where they show, how long it takes, and the buttons */
export function VersionDialogFoot({
  showInTeams,
  onShowInTeams,
  note,
  busy,
  disabled,
  isSearch,
  onCancel,
  onGo,
  children,
}: {
  showInTeams?: boolean
  /** absent: not asked */
  onShowInTeams?: (show: boolean) => void
  note?: ReactNode
  busy: boolean
  disabled: boolean
  /** It also looks for rotations */
  isSearch: boolean
  onCancel: () => void
  onGo: () => void
  /** The main button's label */
  children: ReactNode
}) {
  const { t } = useTranslation('page_team')
  return (
    <>
      {onShowInTeams && (
        <FormControlLabel
          control={
            <Checkbox
              size="small"
              disabled={busy}
              checked={!!showInTeams}
              onChange={(_, checked) => onShowInTeams(checked)}
            />
          }
          label={t(
            'teamOpt.versions.showInTeamsOption',
            'Also show in Teams tab'
          )}
          sx={{
            mr: 0,
            ml: -1,
            my: -0.5,
            columnGap: 0.25,
            '& .MuiFormControlLabel-label': type.label,
          }}
        />
      )}
      <Typography
        sx={{ ...type.label, ...numSx, ml: 'auto', textAlign: 'right' }}
      >
        {note}
      </Typography>
      <Box
        sx={{
          display: 'flex',
          gap: 1,
          width: { xs: '100%', sm: 'auto' },
          '& .MuiButton-root': { minHeight: { xs: 44, sm: 38 } },
        }}
      >
        <Button color="inherit" onClick={onCancel} disabled={busy}>
          {t('teamOpt.versions.cancel', 'Cancel')}
        </Button>
        <Button
          variant="contained"
          disabled={disabled || busy}
          startIcon={isSearch && !busy ? <AutoFixHighIcon /> : undefined}
          endIcon={
            busy ? (
              <CircularProgress size={14} color="inherit" />
            ) : isSearch ? undefined : (
              <ArrowForwardIcon />
            )
          }
          onClick={onGo}
          sx={{ ...giCtaSx, flex: { xs: 1, sm: 'none' } }}
        >
          {children}
        </Button>
      </Box>
    </>
  )
}
