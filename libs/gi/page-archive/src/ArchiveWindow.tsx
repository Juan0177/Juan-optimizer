import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import type { ContainerProps } from '@mui/material'
import { Box, IconButton, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

/** A picture with its word, never on two lines */
export function Labelled({
  icon,
  children,
}: {
  icon: ReactNode
  children: ReactNode
}) {
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.625,
        whiteSpace: 'nowrap',
      }}
    >
      {icon}
      {children}
    </Box>
  )
}

/** The window of the thing pressed: what it is on top, then all about it (`children`) */
export function ArchiveWindow<Key extends string>({
  shown,
  onClose,
  maxWidth,
  picture,
  name,
  detail,
  children,
}: {
  /** The one it is about; closed without */
  shown: Key | undefined
  onClose: () => void
  maxWidth: ContainerProps['maxWidth']
  /** On its rarity's colour */
  picture: (key: Key) => { src: string; rarity: number }
  name: (key: Key) => ReactNode
  detail: (key: Key) => ReactNode
  children: (key: Key) => ReactNode
}) {
  const { t } = useTranslation('ui')
  const titleId = useId()
  // (it stays while the window fades out)
  const [last, setLast] = useState(shown)
  if (shown && shown !== last) setLast(shown)
  const art = last && picture(last)
  return (
    <ModalWrapper
      open={!!shown}
      onClose={onClose}
      aria-labelledby={titleId}
      containerProps={{ maxWidth }}
    >
      <CardThemed sx={{ p: { xs: 1.5, sm: 2.5 } }}>
        {last && art && (
          <>
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5 }}>
              <Box
                className={`grad-${art.rarity}star`}
                sx={{
                  width: 72,
                  height: 72,
                  flexShrink: 0,
                  borderRadius: 1.5,
                  overflow: 'hidden',
                }}
              >
                <Box
                  component="img"
                  src={art.src}
                  alt=""
                  sx={{ display: 'block', width: '100%', height: '100%' }}
                />
              </Box>
              <Box sx={{ flex: 1, minWidth: 0, alignSelf: 'center' }}>
                <Typography
                  id={titleId}
                  component="h2"
                  sx={{ fontSize: 20, fontWeight: 650, lineHeight: 1.25 }}
                >
                  {name(last)}
                </Typography>
                <Box
                  sx={{
                    mt: 0.5,
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 0.75,
                    fontSize: 13,
                    color: 'text.secondary',
                  }}
                >
                  {detail(last)}
                </Box>
              </Box>
              <IconButton onClick={onClose} aria-label={t('close', 'Close')}>
                <CloseRoundedIcon />
              </IconButton>
            </Box>
            {children(last)}
          </>
        )}
      </CardThemed>
    </ModalWrapper>
  )
}
