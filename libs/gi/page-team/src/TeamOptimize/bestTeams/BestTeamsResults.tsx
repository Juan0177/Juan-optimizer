// juanlab: find the best teams, the top 5 and what the search says of them
import { useDatabase, useTeam } from '@genshin-optimizer/gi/db-ui'
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded'
import { Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyLine, insetSx, numSx, type } from '../ui'
import { BestTeamRowItem, RowSkeleton } from './BestTeamRowItem'
import { Mark } from './RowMarks'
import type { SaveRow } from './SaveButton'
import type { BestTeamsOutcome } from './search'
import type { BestTeamRow } from './searchRows'
import { TOP } from './searchSizes'
import { shownRows } from './shownRows'

/** The open team's members, in one text to compare */
function useOpenMembers(teamId: string) {
  const database = useDatabase()
  const team = useTeam(teamId)
  return useMemo(
    () =>
      (team?.loadoutData ?? [])
        .flatMap((d) => database.teamChars.get(d?.teamCharId)?.key ?? [])
        .sort()
        .join(),
    [database, team]
  )
}

export function BestTeamsResults({
  rows,
  outcome,
  stale,
  changed,
  openTeamId,
  share,
  onSave,
  savedAs,
  onOpenTeam,
}: {
  rows: readonly BestTeamRow[]
  /** Absent while the search runs: the rows are those found so far */
  outcome?: BestTeamsOutcome
  /** Made with another choice than the one shown now, or from data changed since */
  stale: boolean
  /** From data changed since: today's builds are not those of the rows */
  changed: boolean
  openTeamId: string
  /** At the end of the title's line, once there are teams */
  share?: ReactNode
  onSave?: SaveRow
  savedAs?: (row: BestTeamRow) => string | undefined
  onOpenTeam?: (teamId: string) => void
}) {
  const { t } = useTranslation('juanlab')
  const openMembers = useOpenMembers(openTeamId)
  // (its members may have changed since: then it is a team like the others)
  const isCurrent = ({ current, members }: BestTeamRow) =>
    current && [...members].sort().join() === openMembers
  const shown = shownRows(rows).filter(
    ({ row, place }) => place || isCurrent(row)
  )
  const top = shown.filter(({ place }) => place)
  const left = outcome?.left
  // (stopped: there are fewer because of that)
  const fewer =
    left &&
    !outcome.interrupted &&
    top.length < TOP &&
    left.noRotation +
      left.conflicts +
      left.failed +
      left.noWeapon +
      left.noPieces >
      0
      ? [
          t('bestTeams.fewer', { ...left, n: top.length }),
          ...(left.noWeapon
            ? [t('bestTeams.noWeapon', { n: left.noWeapon })]
            : []),
          ...(left.noPieces
            ? [t('bestTeams.noPieces', { n: left.noPieces })]
            : []),
        ].join(', ')
      : undefined
  // (stopped: the estimates count as close only because the full runs are missing)
  const close =
    outcome && !outcome.interrupted && top.length ? outcome.close : 0
  const late = left?.outOfTime ?? 0
  const notes = [
    top.length ? fewer : undefined,
    late > 0 ? t('bestTeams.budgetCut', { n: late }) : undefined,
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
        {!!top.length && share && <Box sx={{ ml: 'auto' }}>{share}</Box>}
      </Box>
      <div role="status">
        {outcome && !top.length && (
          <EmptyLine info={fewer}>
            {t(
              outcome.interrupted
                ? 'bestTeams.stoppedEarly'
                : 'bestTeams.noTeams'
            )}
          </EmptyLine>
        )}
      </div>
      {(!outcome || !!top.length) && (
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
              running={!outcome}
              changed={changed}
              current={isCurrent(row)}
              onSave={onSave}
              savedAs={savedAs}
              onOpenTeam={onOpenTeam}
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
