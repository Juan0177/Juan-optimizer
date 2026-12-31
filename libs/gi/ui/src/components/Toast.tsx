import { aboveBottomBar } from '@genshin-optimizer/common/ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import { alpha, Box, IconButton, Snackbar } from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

/** The height of the site's header */
const HEADER = 56

export interface ToastProps {
  open: boolean
  onClose: () => void
  /** It closes by itself after this long (ms), the time left draining along its foot; none: it stays */
  duration?: number
  /** Another toast in its place (the time left starts again) */
  id?: string | number
  tone?: 'neutral' | 'info' | 'error'
  icon?: ReactNode
  message: ReactNode
  /** A second, quieter line */
  detail?: ReactNode
  /** Its buttons, before the close button */
  actions?: ReactNode
  /** Under the header instead: for one that stays while others come and go at the foot */
  isAtTop?: boolean
}

/**
 * A short note at the foot of the screen, above the page's or dialog's bottom bar: raised, with a
 * shadow, an icon, its text, its actions and a close button; it waits while pointed at
 */
export function Toast({
  open,
  onClose,
  duration,
  id,
  tone = 'neutral',
  icon,
  message,
  detail,
  actions,
  isAtTop = false,
}: ToastProps) {
  const { t } = useTranslation('ui')
  return (
    <Snackbar
      open={open}
      autoHideDuration={duration ?? null}
      onClose={(_, reason) => reason !== 'clickaway' && onClose()}
      anchorOrigin={{
        vertical: isAtTop ? 'top' : 'bottom',
        horizontal: 'center',
      }}
      sx={
        isAtTop
          ? { top: { xs: HEADER + 8, sm: HEADER + 12 } }
          : { bottom: { xs: aboveBottomBar(8), sm: aboveBottomBar(24) } }
      }
    >
      <Box
        role={tone === 'error' ? 'alert' : 'status'}
        sx={(theme) => {
          const accent =
            tone === 'error'
              ? theme.palette.error.main
              : tone === 'info'
                ? theme.palette.primary.main
                : undefined
          return {
            display: 'flex',
            alignItems: 'center',
            // (on a phone the actions go under the text rather than squeeze it)
            flexWrap: { xs: 'wrap', sm: 'nowrap' },
            columnGap: 1.25,
            rowGap: 0.25,
            width: { xs: '100%', sm: 'auto' },
            maxWidth: 560,
            minHeight: 44,
            pl: 1.5,
            pr: 0.75,
            py: 0.75,
            position: 'relative',
            overflow: 'hidden',
            borderRadius: 1.5,
            bgcolor: giTokens.panelRaised,
            border: `1px solid ${accent ? alpha(accent, 0.45) : giTokens.hairlineStrong}`,
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.55)',
            color: 'text.primary',
            fontSize: 13.5,
            lineHeight: 1.4,
            '&:hover .toast-timer': { animationPlayState: 'paused' },
            '& .toast-icon': {
              display: 'flex',
              flexShrink: 0,
              color: accent ?? 'text.secondary',
              '& svg': { fontSize: 18 },
            },
          }
        }}
      >
        {!!duration && (
          <Box
            key={id}
            className="toast-timer"
            aria-hidden
            sx={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: 2,
              transformOrigin: 'left',
              bgcolor: alpha(giTokens.parchment, 0.35),
              '@keyframes toastDrain': {
                from: { transform: 'scaleX(1)' },
                to: { transform: 'scaleX(0)' },
              },
              animation: `toastDrain ${duration}ms linear both`,
              '@media (prefers-reduced-motion: reduce)': { display: 'none' },
            }}
          />
        )}
        {icon && <Box className="toast-icon">{icon}</Box>}
        <Box
          sx={{
            flex: { xs: '1 1 180px', sm: '1 1 auto' },
            minWidth: 0,
            py: 0.25,
          }}
        >
          <Box component="span" sx={{ display: 'block', fontWeight: 600 }}>
            {message}
          </Box>
          {detail && (
            <Box
              component="span"
              sx={{
                display: 'block',
                mt: 0.25,
                fontSize: 12.5,
                color: 'text.secondary',
              }}
            >
              {detail}
            </Box>
          )}
        </Box>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            flexShrink: 0,
            ml: 'auto',
            '& .MuiButton-root': { fontWeight: 650, whiteSpace: 'nowrap' },
          }}
        >
          {actions}
          <IconButton
            size="small"
            aria-label={t('close', 'Close')}
            onClick={onClose}
            sx={{
              color: 'text.secondary',
              '&:hover': { color: 'text.primary' },
            }}
          >
            <CloseRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Box>
      </Box>
    </Snackbar>
  )
}
