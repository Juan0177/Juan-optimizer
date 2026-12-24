// juanlab: find the best teams, the top 3 and what the search says of them
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded'
import { Box, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { EmptyLine, insetSx, numSx, type } from '../ui'
import { BestTeamRowItem, Mark, RowSkeleton } from './BestTeamRowItem'
import { closeTeams } from './pendingFields'
import type { BestTeamsOutcome } from './search'
import type { BestTeamRow } from './searchRows'

const TOP = 3

/**
 * The rows to show with their places: the first full runs, then the open team when it is not one
 * of them. Estimates are not comparable with full runs: never shown
 */
const shownRows = (rows: readonly BestTeamRow[]) =>
  rows
    .filter((r) => r.stage === 'full')
    .map((row, i) => ({ row, place: i + 1 }))
    .filter(({ row, place }) => place <= TOP || row.current)

export function BestTeamsResults({
  rows,
  outcome,
  stale,
  openTeamId,
  onSave,
}: {
  rows: readonly BestTeamRow[]
  /** Absent while the search runs: the rows are those found so far */
  outcome?: BestTeamsOutcome
  /** Made with another choice than the one shown now */
  stale: boolean
  openTeamId: string
  onSave?: (row: BestTeamRow) => void | Promise<void>
}) {
  const { t } = useTranslation('juanlab')
  const shown = shownRows(rows)
  const top = shown.filter(({ place }) => place <= TOP)
  const left = outcome?.left
  // (stopped: there are fewer because of that)
  const fewer =
    left &&
    !outcome.interrupted &&
    top.length < TOP &&
    left.noRotation + left.conflicts + left.failed + left.noWeapon > 0
      ? [
          t('bestTeams.fewer', { ...left, n: top.length }),
          ...(left.noWeapon
            ? [t('bestTeams.noWeapon', { n: left.noWeapon })]
            : []),
        ].join(', ')
      : undefined
  const close = outcome && top.length ? closeTeams(outcome) : 0
  const notes = [
    top.length ? fewer : undefined,
    outcome?.budgetCut && left?.notTried
      ? t('bestTeams.budgetCut', { n: left.notTried })
      : undefined,
    close > 0 ? t('bestTeams.closeTeams', { n: close }) : undefined,
  ].filter((note) => note !== undefined)
  return (
    <Box component="section" aria-label={t('bestTeams.results')}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: 1.25,
          minHeight: 28,
          mb: 0.75,
        }}
      >
        <Typography component="h3" sx={type.title}>
          {t('bestTeams.results')}
        </Typography>
        {/* (there from the start: a screen reader then says what the search ends with) */}
        <Box role="status" sx={{ ...type.label, ...numSx }}>
          {outcome &&
            !!top.length &&
            t('bestTeams.bestOfTried', { n: outcome.tried })}
        </Box>
        {stale && (
          <Mark tone="warning" icon={<ReplayRoundedIcon />}>
            {t('bestTeams.stale')}
          </Mark>
        )}
      </Box>
      {outcome && !top.length ? (
        <EmptyLine info={fewer}>
          {t(
            outcome.interrupted ? 'bestTeams.stoppedEarly' : 'bestTeams.noTeams'
          )}
        </EmptyLine>
      ) : (
        <Box
          component="ol"
          sx={{ ...insetSx, m: 0, p: 0, listStyle: 'none', overflow: 'hidden' }}
        >
          {shown.map(({ row, place }) => (
            <BestTeamRowItem
              key={row.members.join()}
              row={row}
              place={place}
              best={shown[0]!.row}
              openTeamId={openTeamId}
              onSave={onSave}
            />
          ))}
          {!outcome &&
            Array.from({ length: Math.max(0, TOP - top.length) }, (_, i) => (
              <RowSkeleton key={i} />
            ))}
        </Box>
      )}
      {notes.map((note) => (
        <Typography key={note} sx={{ ...type.label, ...numSx, mt: 1 }}>
          {note}
        </Typography>
      ))}
    </Box>
  )
}
