// juanlab: find the best teams, the characters to consider: in full before a search, folded away after
import { Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Disclosure, numSx, type } from '../ui'

export function PoolSection({
  folds,
  open,
  running,
  count,
  buttons,
  onToggle,
  children,
}: {
  /** The results take its place: it opens on a tap */
  folds: boolean
  open: boolean
  running: boolean
  /** Undefined until it is known */
  count: number | undefined
  /** They replace the choice */
  buttons: ReactNode
  onToggle: () => void
  children: ReactNode
}) {
  const { t } = useTranslation('juanlab')
  const shown = open && !running
  return folds ? (
    <Disclosure
      label={t('bestTeams.pool')}
      count={count ?? 0}
      open={shown}
      disabled={running}
      onToggle={onToggle}
      action={shown && buttons}
      sx={{ flexShrink: 0, ...(running && { opacity: 0.6 }) }}
    >
      <Box sx={{ height: 300, display: 'flex' }}>{children}</Box>
    </Disclosure>
  ) : (
    <Box
      sx={{
        flex: 1,
        minHeight: 260,
        display: 'flex',
        flexDirection: 'column',
        gap: 0.75,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          columnGap: 1,
        }}
      >
        <Typography component="h3" sx={{ ...type.title, fontSize: 14 }}>
          {t('bestTeams.pool')}
        </Typography>
        <Typography sx={{ ...type.label, ...numSx }}>{count}</Typography>
        <Box sx={{ ml: 'auto' }}>{buttons}</Box>
      </Box>
      {children}
    </Box>
  )
}
