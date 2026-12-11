import CloseIcon from '@mui/icons-material/Close'
import FullscreenExitRoundedIcon from '@mui/icons-material/FullscreenExitRounded'
import FullscreenRoundedIcon from '@mui/icons-material/FullscreenRounded'
import {
  Box,
  Dialog,
  IconButton,
  Skeleton,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material'
import type { ReactNode } from 'react'
import { startTransition, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { siteDecimal } from './format'
import { SHORT_SCREEN } from './RotationTimeline'
import { focusSx, quickSx, tokens, type } from './ui'

/**
 * The detailed timeline's own large window (the writer's and the results'): the rotation's length
 * and text above it, full screen when asked (always on a small screen)
 */
export function TimelineDetailDialog({
  open,
  onClose,
  seconds,
  text,
  children,
}: {
  open: boolean
  onClose: () => void
  seconds: number
  text: string
  /** The detailed timeline (made only while open) */
  children: ReactNode
}) {
  const { t } = useTranslation('page_team')
  // a phone in landscape (or a narrow window): the whole screen
  const small = useMediaQuery(`${SHORT_SCREEN}, (max-width: 700px)`)
  const [full, setFull] = useState(false)
  const fullScreen = small || full
  // (the window paints first, then its timeline is made, in a transition: opening is not held up)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!open) {
      setReady(false)
      return undefined
    }
    const frame = requestAnimationFrame(() =>
      startTransition(() => setReady(true))
    )
    return () => cancelAnimationFrame(frame)
  }, [open])
  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth={false}
      fullScreen={fullScreen}
      PaperProps={{
        sx: {
          width: fullScreen ? '100vw' : 'min(1760px, calc(100vw - 32px))',
          // (as tall as the screen allows, always: what the moment's panel shows changes its
          // height, which would move the window while pointing)
          height: fullScreen ? '100dvh' : 'calc(100vh - 32px)',
          maxHeight: fullScreen ? '100dvh' : 'calc(100vh - 32px)',
          m: 0,
          display: 'flex',
          flexDirection: 'column',
          bgcolor: tokens.panel,
          backgroundImage: 'none',
          border: fullScreen ? 'none' : `1px solid ${tokens.hairline}`,
          borderRadius: fullScreen ? 0 : tokens.radius.panel,
        },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 2,
          flexShrink: 0,
          pl: small ? 1.5 : 3,
          pr: small ? 0.5 : 1.5,
          py: small ? 0.25 : 1.75,
          borderBottom: `1px solid ${tokens.hairline}`,
        }}
      >
        <Typography component="h2" sx={type.section}>
          {t('teamOpt.timeline.title', 'Timeline')}
        </Typography>
        <Typography
          sx={{
            fontSize: 15,
            fontWeight: 650,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {siteDecimal(seconds)} s
        </Typography>
        <Typography
          noWrap
          sx={{
            flex: 1,
            minWidth: 0,
            fontSize: 13,
            color: 'text.secondary',
            fontFamily: 'ui-monospace, monospace',
          }}
        >
          {text}
        </Typography>
        {/* (a small screen has it full already) */}
        {!small && (
          <Tooltip
            title={
              full
                ? t('teamOpt.timeline.exitFull', 'Exit full screen')
                : t('teamOpt.timeline.full', 'Full screen')
            }
          >
            <IconButton
              onClick={() => setFull((on) => !on)}
              aria-pressed={full}
              aria-label={t('teamOpt.timeline.full', 'Full screen')}
              sx={{ alignSelf: 'center', ...quickSx, ...focusSx }}
            >
              {full ? <FullscreenExitRoundedIcon /> : <FullscreenRoundedIcon />}
            </IconButton>
          </Tooltip>
        )}
        <IconButton
          onClick={onClose}
          aria-label={t('teamOpt.editor.close', 'Close')}
          sx={{ alignSelf: 'center', ...quickSx, ...focusSx }}
        >
          <CloseIcon />
        </IconButton>
      </Box>
      <Box sx={{ minHeight: 0, p: small ? 1 : 3, overflowY: 'auto' }}>
        {open && ready ? (
          children
        ) : (
          <Skeleton
            variant="rounded"
            sx={{ height: '60vh', bgcolor: tokens.inset }}
          />
        )}
      </Box>
    </Dialog>
  )
}
