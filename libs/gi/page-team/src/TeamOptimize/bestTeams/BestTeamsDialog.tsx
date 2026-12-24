// juanlab: find the best teams, the dialog: the choices, the search and its top 5
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import { Alert, Box, Button, Skeleton, Typography } from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import { Suspense, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FinishLight, ProgressBeam, useRunFinish } from '../motion'
import { Disclosure, numSx, type } from '../ui'
import { BestTeamsResults } from './BestTeamsResults'
import { CharacterPicker } from './CharacterPicker'
import { MainField, PoolButtons } from './ChoiceFields'
import { Field, Progress, shareDone } from './DialogParts'
import { DialogShell } from './DialogShell'
import { DataChanged, saveKeepingResult } from './keptResult'
import { RollsSelect } from './RollsSelect'
import type { SaveRow } from './SaveButton'
import { ShareTeamsButton } from './ShareTeamsButton'
import type { BestTeamRow } from './searchRows'
import { choiceKey, useSearch } from './useBestTeams'
import { useChoice } from './useChoice'

interface Props {
  onClose: () => void
  teamId: string
  /** Opened from KQM Theorycrafting, else from Team optimize */
  kqm: boolean
  /** Saves a row as a new team; without it there is no Save */
  onSave?: SaveRow
  /** The team a row was saved as, while it is there */
  savedAs?: (row: BestTeamRow) => string | undefined
  /** Opens a saved team */
  onOpenTeam?: (teamId: string) => void
}

/** Closing it cancels a running search; a finished one is shown again at the next opening */
export function BestTeamsDialog({ open, ...props }: Props & { open: boolean }) {
  if (!open) return null
  return (
    <Suspense fallback={null}>
      <OpenDialog key={props.teamId} {...props} />
    </Suspense>
  )
}

function OpenDialog({
  onClose,
  teamId,
  kqm,
  onSave,
  savedAs,
  onOpenTeam,
}: Props) {
  const { t, i18n } = useTranslation('juanlab')
  const database = useDatabase()
  const { state, start, stop, before, markChanged } = useSearch(teamId, kqm)
  const chosen = useChoice(teamId, kqm, before?.used.main)
  const { main, pool, choice, library } = chosen
  const running = state.kind === 'running'
  const done = state.kind === 'done' ? state : undefined
  const rows =
    done?.outcome.rows ?? (running ? state.progress?.rows : undefined) ?? []
  const stale =
    !!done &&
    (done.changed ||
      // (another main is another choice at once, its rolls still to come)
      (choice
        ? choiceKey(choice) !== done.choice
        : !!main && !done.choice.startsWith(`${main}|`)))
  const finished = useRunFinish(
    running,
    done && rows.length ? done.at : undefined
  )

  // the characters fold away when a search starts: its results take their place
  const folds = state.kind !== 'idle'
  const [unfolded, setUnfolded] = useState(false)
  const showPool = unfolded && !running
  const canSearch = !!choice && !chosen.failed && pool.enough && !running
  const search = () => {
    if (!choice || library === undefined) return
    setUnfolded(false)
    void start(choice, library)
  }

  // Stop goes when the search ends: the focus it had goes to the results, or to Search to try again
  const results = useRef<HTMLDivElement>(null)
  const stopButton = useRef<HTMLButtonElement>(null)
  const searchButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!running) return undefined
    stopButton.current?.focus()
    return () => {
      // (on Stop's going the page or the dialog around it takes the focus)
      const { activeElement } = document
      const lost =
        !activeElement ||
        (activeElement !== searchButton.current &&
          activeElement.contains(searchButton.current))
      if (lost)
        (results.current ?? searchButton.current)?.focus({
          preventScroll: true,
        })
    }
  }, [running])

  const poolButtons = (
    <PoolButtons
      disabled={running || !chosen.companions}
      onChoose={chosen.setPool}
    />
  )
  const picker = (
    <CharacterPicker
      characters={chosen.companions}
      pool={pool}
      onToggle={chosen.toggle}
      onLock={chosen.lock}
      constellations={chosen.constellations}
      onConstellation={chosen.setConstellation}
    />
  )
  return (
    <DialogShell
      onClose={onClose}
      keepOpen={running}
      footer={
        <>
          {/* (the stages for a screen reader, not each count; the results say the end) */}
          <Box role="status" sx={visuallyHidden}>
            {running &&
              t(
                !state.progress
                  ? 'bestTeams.searchStarted'
                  : state.progress.stage === 'full'
                    ? 'bestTeams.stageFull'
                    : 'bestTeams.stageEstimate'
              )}
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            {running ? (
              <Progress progress={state.progress} />
            ) : (
              <Typography
                component="div"
                sx={{
                  ...type.label,
                  ...numSx,
                  ...(chosen.companions &&
                    !pool.enough && { color: 'warning.main' }),
                }}
              >
                {chosen.failed ? null : !chosen.companions ||
                  chosen.ready === undefined ? (
                  <Skeleton width="70%" />
                ) : pool.enough ? (
                  t('bestTeams.ready', { n: chosen.ready })
                ) : (
                  t('bestTeams.needThree')
                )}
              </Typography>
            )}
          </Box>
          {running && (
            <Button
              key="stop"
              ref={stopButton}
              variant="contained"
              color="secondary"
              disabled={state.stopping}
              onClick={stop}
            >
              {t('bestTeams.stop')}
            </Button>
          )}
          {state.kind === 'idle' && (
            <Button key="cancel" color="inherit" onClick={onClose}>
              {t('bestTeams.cancel')}
            </Button>
          )}
          <Button
            ref={searchButton}
            variant="contained"
            disabled={!canSearch}
            onClick={search}
            sx={{ minWidth: 88, ...(canSearch && giCtaSx) }}
          >
            {t('bestTeams.search')}
          </Button>
          {running && <ProgressBeam value={shareDone(state.progress)} />}
          {finished !== undefined && <FinishLight />}
        </>
      }
    >
      {chosen.failed ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={chosen.retry}>
              {t('bestTeams.retry')}
            </Button>
          }
        >
          {t('bestTeams.failedLoad')}
        </Alert>
      ) : (
        <>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: 'minmax(0, 1fr)',
                sm: 'repeat(2, minmax(0, 1fr))',
              },
              columnGap: 2,
              rowGap: 0.5,
              flexShrink: 0,
            }}
          >
            <MainField chosen={chosen} disabled={running} />
            <Field
              label={t('bestTeams.tcRolls')}
              warning={chosen.exceeds}
              note={chosen.exceeds && t('bestTeams.exceeds')}
            >
              {choice ? (
                <RollsSelect
                  choice={chosen.roll}
                  mainRolls={chosen.mainRolls}
                  disabled={running}
                  onChange={chosen.setRoll}
                />
              ) : (
                <Skeleton variant="rounded" height={40} />
              )}
            </Field>
          </Box>

          {folds ? (
            <Disclosure
              label={t('bestTeams.pool')}
              count={pool.companions.length}
              open={showPool}
              disabled={running}
              onToggle={() => setUnfolded((s) => !s)}
              action={showPool && poolButtons}
              sx={{ flexShrink: 0, ...(running && { opacity: 0.6 }) }}
            >
              <Box sx={{ height: 300, display: 'flex' }}>{picker}</Box>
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
                <Typography sx={{ ...type.label, ...numSx }}>
                  {chosen.companions && pool.companions.length}
                </Typography>
                <Box sx={{ ml: 'auto' }}>{poolButtons}</Box>
              </Box>
              {picker}
            </Box>
          )}
        </>
      )}

      {state.kind === 'failed' && (
        <Alert severity="error">{t('bestTeams.failedSearch')}</Alert>
      )}
      {(running || done) && (
        <Box ref={results} tabIndex={-1} sx={{ outline: 'none' }}>
          <BestTeamsResults
            rows={rows}
            outcome={done?.outcome}
            stale={stale}
            changed={!!done?.changed}
            openTeamId={teamId}
            share={
              done &&
              !!rows.length && (
                <ShareTeamsButton
                  outcome={done.outcome}
                  used={done.used}
                  changed={done.changed}
                  openTeamId={teamId}
                  kqm={kqm}
                />
              )
            }
            savedAs={savedAs}
            onOpenTeam={onOpenTeam}
            // (not while it runs: what a save adds would count as a change to the search's data)
            onSave={
              done &&
              onSave &&
              ((row) =>
                saveKeepingResult(
                  database,
                  teamId,
                  kqm,
                  i18n.language,
                  done.made,
                  () => onSave(row)
                ).catch((e) => {
                  if (e instanceof DataChanged) markChanged()
                  throw e
                }))
            }
          />
        </Box>
      )}
    </DialogShell>
  )
}
