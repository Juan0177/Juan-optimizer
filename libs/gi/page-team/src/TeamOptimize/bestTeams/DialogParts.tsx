// juanlab: find the best teams, the dialog's small parts: a labelled control, the progress line
import { Box, Typography } from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useTitlePrefix } from '../motion'
import { RunMembers } from '../RunMembers'
import { FieldLabel, numSx, type } from '../ui'
import type { BestTeamsProgress } from './search'

/** A labelled control with a line under it, which keeps its room when empty */
export function Field({
  label,
  note,
  warning,
  children,
}: {
  label: ReactNode
  note?: ReactNode
  warning?: boolean
  children: ReactNode
}) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <FieldLabel sx={{ mb: 0.5 }}>{label}</FieldLabel>
      {children}
      <Box
        sx={{
          ...type.label,
          ...numSx,
          lineHeight: 1.35,
          mt: 0.5,
          minHeight: 34,
          ...(warning && { color: 'warning.main' }),
        }}
      >
        {note}
      </Box>
    </Box>
  )
}

/**
 * The whole search's progress: the estimates are planned to take this part of the time, half unless
 * told otherwise (a full run among them is of their part)
 */
export const shareDone = (
  p: BestTeamsProgress | undefined,
  estimates = 0.5
) => {
  if (!p?.total) return undefined
  const { done, total } = p.among ?? p
  return p.stage === 'full' && !p.among
    ? estimates + ((1 - estimates) * done) / total
    : (estimates * done) / total
}

/** What the search is doing, and the team it is trying */
export function Progress({
  progress,
  estimates,
  trying,
}: {
  progress?: BestTeamsProgress
  /** Their part of the time (`shareDone`) */
  estimates?: number
  /** The team it is trying, for a screen reader */
  trying?: string
}) {
  const { t } = useTranslation('juanlab')
  const share = shareDone(progress, estimates)
  useTitlePrefix(share === undefined ? '…' : `${Math.floor(share * 100)}%`)
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: 1.25,
        rowGap: 0.25,
      }}
    >
      <Typography sx={{ ...type.label, ...numSx, color: 'text.primary' }}>
        {progress
          ? t(
              progress.stage === 'full'
                ? 'bestTeams.calculating'
                : 'bestTeams.estimating',
              { done: progress.done, total: progress.total }
            )
          : t('bestTeams.choosing')}
      </Typography>
      {progress?.members && (
        <RunMembers
          size={22}
          members={progress.members.map((characterKey) => ({
            characterKey,
            state: 'found',
          }))}
        />
      )}
      {trying && <span style={visuallyHidden}>{trying}</span>}
    </Box>
  )
}
