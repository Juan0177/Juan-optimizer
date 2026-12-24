import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import { alpha, Box, IconButton, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { TeammateBadge } from '../TeammateBadge'

/** A dialog to choose a piece from a list: its title and actions, then the list's toolbar and cards */
export function SwapDialog({
  open,
  onClose,
  icon,
  title,
  actions,
  children,
}: {
  open: boolean
  onClose: () => void
  icon?: string
  title: ReactNode
  /** On the right of the title: add one, take the present one off */
  actions?: ReactNode
  children: ReactNode
}) {
  const { t } = useTranslation('ui')
  const titleId = useId()
  return (
    <ModalWrapper
      open={open}
      onClose={onClose}
      aria-labelledby={titleId}
      // (four cards in a row)
      containerProps={{ maxWidth: false, sx: { p: 1, maxWidth: 1272 } }}
    >
      <CardThemed
        sx={{
          p: { xs: 1.5, sm: 2 },
          // (as tall with one card as with a hundred: filtering does not move the search)
          minHeight: { xs: 'calc(100dvh - 16px)', md: 'min(860px, 92dvh)' },
        }}
      >
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 1,
            mb: 1,
          }}
        >
          {icon && (
            <Box
              component="img"
              src={icon}
              alt=""
              sx={{ width: 24, height: 24 }}
            />
          )}
          <Typography
            id={titleId}
            component="h2"
            variant="h6"
            sx={{ mr: 'auto' }}
          >
            {title}
          </Typography>
          {actions && (
            <Box
              sx={{
                display: 'flex',
                gap: 1,
                order: { xs: 1, sm: 0 },
                flexBasis: { xs: '100%', sm: 'auto' },
                '& > *': { flexGrow: { xs: 1, sm: 0 } },
              }}
            >
              {actions}
            </Box>
          )}
          <IconButton onClick={onClose} aria-label={t('close', 'Close')}>
            <CloseRoundedIcon />
          </IconButton>
        </Box>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {children}
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}

/** A piece in it: ringed when it is the present one, with the teammate's face when one uses it */
export function SwapChoice({
  current,
  teammate,
  children,
}: {
  current: boolean
  teammate?: CharacterKey
  children: ReactNode
}) {
  return (
    <Box
      sx={(theme) => ({
        position: 'relative',
        height: '100%',
        borderRadius: '12px',
        ...(current && {
          '&::after': {
            content: '""',
            position: 'absolute',
            inset: 0,
            borderRadius: '12px',
            boxShadow: `inset 0 0 0 2px ${theme.palette.primary.main}`,
            pointerEvents: 'none',
          },
        }),
      })}
    >
      {children}
      {teammate && <TeammateBadge characterKey={teammate} />}
    </Box>
  )
}

/** At the foot of the present piece's card */
export function NowTag() {
  const { t } = useTranslation('ui')
  return (
    <Box
      component="span"
      sx={(theme) => ({
        flexShrink: 0,
        mx: 0.5,
        px: 1,
        borderRadius: '6px',
        fontSize: 12,
        fontWeight: 650,
        lineHeight: '22px',
        color: 'primary.light',
        bgcolor: alpha(theme.palette.primary.main, 0.16),
      })}
    >
      {t('swap.current', 'Now')}
    </Box>
  )
}
