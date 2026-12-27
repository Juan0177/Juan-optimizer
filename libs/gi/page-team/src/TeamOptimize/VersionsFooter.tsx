import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh'
import CloseIcon from '@mui/icons-material/Close'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import { Box, Button, IconButton, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { VersionJob } from './kqmVersionQueue'
import {
  dropVersionJobs,
  forgetInterruptedJobs,
  interruptedVersionJobs,
  stopVersionJobs,
  useVersionSearch,
  useVersionWork,
  versionStage,
  versionTime,
} from './kqmVersionQueue'
import { ProgressBeam } from './motion'
import { hairline, numSx, tokens, type } from './ui'
import { aboutTime, useTick } from './VersionSearchStatus'
import type { VersionRow } from './versionRows'

function Bar({ children, beam }: { children: ReactNode; beam?: ReactNode }) {
  return (
    <Box
      sx={{
        position: 'relative',
        borderTop: hairline,
        bgcolor: tokens.panel,
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 1,
        px: { xs: 1.5, sm: 3 },
        py: 1.25,
        minHeight: 56,
        '& .MuiButton-root': { minHeight: { xs: 40, sm: 34 } },
      }}
    >
      {beam && (
        <Box sx={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
          {beam}
        </Box>
      )}
      {children}
    </Box>
  )
}

const Said = ({ children }: { children: ReactNode }) => (
  <Typography
    aria-live="polite"
    sx={{ ...type.label, ...numSx, flex: '1 1 150px', minWidth: 0 }}
  >
    {children}
  </Typography>
)

/** The bar's buttons: on a phone a row of their own, which they share */
const Actions = ({ children }: { children: ReactNode }) => (
  <Box
    sx={{
      display: 'flex',
      gap: 1,
      ml: { sm: 'auto' },
      width: { xs: '100%', sm: 'auto' },
      '& > *': { flex: { xs: '1 1 auto', sm: 'none' } },
    }}
  >
    {children}
  </Box>
)

/** The family's searches and runs under way: how far, about how long, and Stop */
function WorkBar({ ids }: { ids: readonly string[] }) {
  const { t } = useTranslation('page_team')
  const work = useVersionWork()
  const now = useVersionSearch()
  useTick(true)
  const { jobs, done, isStopping } = work
  const mine = jobs.filter((job) => ids.includes(job.id))
  const { kind, at, total } = versionStage(work)
  const { left, share } = versionTime(work, now)
  // (a run alone: how long it takes isn't known)
  const isTimed = kind !== 'run' || done.length > 0
  return (
    <Bar
      beam={
        <ProgressBeam
          value={isTimed || total > 1 ? share : undefined}
          color={tokens.gold}
        />
      }
    >
      <Said>
        {isStopping
          ? t(
              'teamOpt.versions.stopping',
              'Finishing with the best rotation so far'
            )
          : [
              kind === 'search'
                ? t('teamOpt.versions.findingRotations', 'Finding rotations')
                : kind === 'tries'
                  ? t('teamOpt.versions.statusComparing', 'Comparing rotations')
                  : t('teamOpt.versions.runningTeams', 'Running'),
              total > 1 &&
                t('teamOpt.versions.placeOf', {
                  defaultValue: '{{at}} of {{total}}',
                  at,
                  total,
                }),
              isTimed &&
                t('teamOpt.versions.timeLeft', {
                  defaultValue: '{{time}} left',
                  time: aboutTime(t, left),
                }),
            ]
              .filter(Boolean)
              .join(' · ')}
      </Said>
      <Button
        size="small"
        color="inherit"
        variant="outlined"
        onClick={() =>
          mine.length === jobs.length
            ? stopVersionJobs()
            : dropVersionJobs(mine.map((job) => job.id))
        }
        sx={{ borderColor: tokens.hairlineStrong }}
      >
        {isStopping
          ? t('teamOpt.versions.stopNow', 'Stop now')
          : t('teamOpt.versions.stop', 'Stop')}
      </Button>
    </Bar>
  )
}

/** The panel's foot: what is under way, or what there is to run */
export function VersionsFooter({
  rootId,
  rows,
  toRun,
  onRun,
  onSearch,
  onResume,
}: {
  rootId: string
  rows: readonly VersionRow[]
  /** Those without a run for their settings now */
  toRun: readonly VersionRow[]
  onRun: (ids: string[]) => void
  onSearch: (anchor: HTMLElement) => void
  onResume: (jobs: VersionJob[]) => void
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { jobs } = useVersionWork()
  const ids = rows.map((r) => r.id)
  if (jobs.some((job) => ids.includes(job.id))) return <WorkBar ids={ids} />
  const interrupted = interruptedVersionJobs(database, rootId)
  if (interrupted.length)
    return (
      <Bar>
        <Said>
          {t('teamOpt.versions.interrupted', {
            defaultValue_one:
              '{{count}} team still waited when the page closed',
            defaultValue_other:
              '{{count}} teams still waited when the page closed',
            count: interrupted.length,
          })}
        </Said>
        <Button
          size="small"
          variant="contained"
          endIcon={<ArrowForwardIcon />}
          onClick={() => onResume(interrupted)}
          sx={giCtaSx}
        >
          {t('teamOpt.versions.goOn', 'Go on')}
        </Button>
        <IconButton
          size="small"
          onClick={() => forgetInterruptedJobs(database)}
          aria-label={t('teamOpt.versions.dismiss', 'Dismiss')}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </Bar>
    )
  const runs = toRun.length ? toRun : rows
  return (
    <Bar>
      <Said>
        {toRun.length > 0
          ? t('teamOpt.versions.toRun', {
              defaultValue: '{{count}} not run with these settings',
              count: toRun.length,
            })
          : t('teamOpt.versions.allRun', 'All run with these settings')}
      </Said>
      <Actions>
        <Button
          size="small"
          color="inherit"
          variant="outlined"
          startIcon={<AutoFixHighIcon sx={{ fontSize: '17px !important' }} />}
          aria-haspopup="dialog"
          onClick={(e) => onSearch(e.currentTarget)}
          sx={{ borderColor: tokens.hairlineStrong }}
        >
          {t('teamOpt.versions.findAll', 'Find rotations')}
        </Button>
        <Button
          size="small"
          variant="contained"
          endIcon={<ArrowForwardIcon />}
          onClick={() => onRun(runs.map((r) => r.id))}
          sx={giCtaSx}
        >
          {toRun.length > 0
            ? t('teamOpt.versions.runAll', {
                defaultValue: 'Run {{count}}',
                count: toRun.length,
              })
            : t('teamOpt.versions.runEvery', 'Run all')}
        </Button>
      </Actions>
    </Bar>
  )
}

/** The panel's foot while teams are ticked: what to do with them */
export function SelectionBar({
  count,
  deletable,
  allTicked,
  onTickAll,
  onSearch,
  onRun,
  onDelete,
}: {
  count: number
  /** How many of them can be deleted (the original stays) */
  deletable: number
  allTicked: boolean
  onTickAll: () => void
  onSearch: (anchor: HTMLElement) => void
  onRun: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation('page_team')
  return (
    <Bar>
      <Typography sx={{ ...type.body, ...numSx, fontWeight: 600 }}>
        {t('teamOpt.versions.selectedCount', {
          defaultValue: '{{count}} selected',
          count,
        })}
      </Typography>
      <Button
        size="small"
        color="inherit"
        onClick={onTickAll}
        sx={{ color: 'text.secondary' }}
      >
        {allTicked
          ? t('teamOpt.versions.deselectAll', 'Deselect all')
          : t('teamOpt.versions.selectAll', 'Select all')}
      </Button>
      <Actions>
        <Button
          size="small"
          color="error"
          variant="outlined"
          disabled={!deletable}
          startIcon={<DeleteOutlineIcon />}
          onClick={onDelete}
        >
          {deletable
            ? t('teamOpt.versions.deleteSelected', {
                defaultValue: 'Delete {{count}}',
                count: deletable,
              })
            : t('teamOpt.versions.delete', 'Delete')}
        </Button>
        <Button
          size="small"
          color="inherit"
          variant="outlined"
          disabled={!count}
          aria-haspopup="dialog"
          startIcon={<AutoFixHighIcon sx={{ fontSize: '17px !important' }} />}
          onClick={(e) => onSearch(e.currentTarget)}
          sx={{ borderColor: tokens.hairlineStrong }}
        >
          {t('teamOpt.versions.findAll', 'Find rotations')}
        </Button>
        <Button
          size="small"
          variant="contained"
          disabled={!count}
          endIcon={<ArrowForwardIcon />}
          onClick={onRun}
          sx={giCtaSx}
        >
          {count
            ? t('teamOpt.versions.runAll', {
                defaultValue: 'Run {{count}}',
                count,
              })
            : t('teamOpt.versions.run', 'Run')}
        </Button>
      </Actions>
    </Bar>
  )
}
