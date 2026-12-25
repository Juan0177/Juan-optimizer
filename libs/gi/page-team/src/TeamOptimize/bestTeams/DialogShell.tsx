// juanlab: find the best teams, the dialog's window
import {
  CardThemed,
  InfoTooltipInline,
  ModalWrapper,
} from '@genshin-optimizer/common/ui'
import CloseIcon from '@mui/icons-material/Close'
import { Box, IconButton, Typography, useMediaQuery } from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { hairline, tokens, type } from '../ui'

/** On a wide screen the content keeps a width easy to read, in the middle */
const WIDTH = 1080
const sideSx = {
  px: { xs: 1.5, sm: `max(20px, calc(50% - ${WIDTH / 2}px))` },
} as const

/** The window and its title; in it, a `DialogContent`. Full screen on small machines */
export function DialogShell({
  onClose,
  keepOpen,
  tip,
  header,
  children,
}: {
  onClose: () => void
  /** A click outside does not close it (a slip must not stop the search) */
  keepOpen: boolean
  /** What the title's ⓘ says */
  tip: ReactNode
  /** Beside the title, under it on a phone */
  header?: ReactNode
  children: ReactNode
}) {
  const { t } = useTranslation('juanlab')
  const narrow = useMediaQuery('(max-width:599px)')
  const fullScreen = narrow || (navigator.hardwareConcurrency ?? 8) <= 4
  return (
    <ModalWrapper
      open
      onClose={(_, reason) => {
        if (reason !== 'backdropClick' || !keepOpen) onClose()
      }}
      aria-labelledby="best-teams-title"
      containerProps={{
        maxWidth: fullScreen ? false : 'md',
        disableGutters: fullScreen,
        sx: { p: fullScreen ? 0 : 1 },
      }}
    >
      <CardThemed
        sx={{
          display: 'flex',
          flexDirection: 'column',
          // (clip: focus must not scroll the header away)
          overflow: 'clip',
          // (one height in every state: nothing moves as the results come)
          ...(fullScreen
            ? { height: '100dvh', borderRadius: 0 }
            : { height: 'min(88vh, 820px)' }),
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 1,
            pl: sideSx.px,
            pr: 1,
            minHeight: 52,
            flexShrink: 0,
            borderBottom: hairline,
          }}
        >
          <Typography
            id="best-teams-title"
            component="h2"
            sx={{ ...type.title, fontSize: 16 }}
          >
            {t('bestTeams.title')}
          </Typography>
          <InfoTooltipInline title={tip} />
          {header && (
            <Box
              sx={{
                order: { xs: 1, sm: 0 },
                width: { xs: '100%', sm: 'auto' },
                ml: { sm: 1 },
                pr: { xs: 0.5, sm: 0 },
                pb: { xs: 1, sm: 0 },
              }}
            >
              {header}
            </Box>
          )}
          <IconButton
            onClick={onClose}
            aria-label={t('bestTeams.close')}
            sx={{ ml: 'auto' }}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </Box>
        {children}
      </CardThemed>
    </ModalWrapper>
  )
}

/** A body that scrolls and a foot that stays */
export function DialogContent({
  footer,
  children,
}: {
  footer: ReactNode
  children: ReactNode
}) {
  return (
    <>
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          ...sideSx,
          py: { xs: 1.5, sm: 2 },
          display: 'flex',
          flexDirection: 'column',
          gap: { xs: 1.25, sm: 1.5 },
        }}
      >
        {children}
      </Box>
      <Box
        sx={{
          position: 'relative',
          isolation: 'isolate',
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          ...sideSx,
          py: 1,
          // (narrow: two lines while it searches)
          minHeight: { xs: 78, sm: 60 },
          flexShrink: 0,
          borderTop: hairline,
          bgcolor: tokens.raised,
        }}
      >
        {footer}
      </Box>
    </>
  )
}
