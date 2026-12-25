// juanlab: find the best teams, the dialog: the choices, the search
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { Alert, Box, Button, Skeleton } from '@mui/material'
import { Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useRunFinish } from '../motion'
import { BestTeamsResults } from './BestTeamsResults'
import { CharacterPicker } from './CharacterPicker'
import { MainField, PoolButtons } from './ChoiceFields'
import { Field } from './DialogParts'
import { DialogContent, DialogShell } from './DialogShell'
import { DataChanged, keepingCurrent, saveKeepingResult } from './keptResult'
import { ModeFields } from './ModeFields'
import { isMine } from './memberSource'
import { PoolSection } from './PoolSection'
import { sourceModeOf } from './prefs'
import { RollsSelect } from './RollsSelect'
import type { SaveRow } from './SaveButton'
import { SearchFooter, useSearchFocus } from './SearchFooter'
import { ShareTeamsButton } from './ShareTeamsButton'
import type { BestTeamRow } from './searchRows'
import { stopThree, useThreeRunning } from './stygian/threeRun'
import { NO_TEAM, threeMade } from './stygian/useThreeTeams'
import { choiceKey, useSearch } from './useBestTeams'
import type { StoredPrefs } from './useChoice'
import { useChoice, usePrefs } from './useChoice'
import { WeaponSettingsButton } from './WeaponSettingsButton'

interface Props {
  onClose: () => void
  teamId: string
  /** Opened from KQM Theorycrafting, else from Team optimize */
  kqm: boolean
  /** Saves a row as a new team; without it there is no Save */
  onSave?: SaveRow
  /** The team a row was saved as, while it is there */
  savedAs?: (row: BestTeamRow) => string | undefined
  /** Opens Stygian Onslaught's page; without it there is no link */
  onOpenStygian?: () => void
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

/** The window; Stygian Onslaught's three teams have a page of their own */
function OpenDialog({ onSave, onOpenStygian, ...props }: Props) {
  const { onClose, teamId, kqm } = props
  const { t, i18n } = useTranslation('juanlab')
  const database = useDatabase()
  const stored = usePrefs()
  const one = useSearch(teamId, kqm)
  const running = one.state.kind === 'running'
  const threeRunning = useThreeRunning()

  return (
    <DialogShell
      onClose={onClose}
      keepOpen={running}
      tip={t('bestTeams.titleTip')}
      header={
        onOpenStygian && (
          <Button
            size="small"
            variant="outlined"
            color="inherit"
            disabled={running}
            endIcon={<ChevronRightIcon />}
            onClick={onOpenStygian}
          >
            {t('bestTeams.stygian.link')}
          </Button>
        )
      }
    >
      <OneTeam
        {...props}
        stored={stored}
        search={one}
        threeRunning={threeRunning}
        onSave={
          onSave &&
          ((row) =>
            keepingCurrent(
              database,
              threeMade(database, i18n.language).map((made) => ({
                made,
                teamId: NO_TEAM,
              })),
              () => onSave(row)
            ))
        }
      />
    </DialogShell>
  )
}

/** The best team for a main, against the enemy of the tab it was opened from */
function OneTeam({
  stored,
  search: { state, start, stop, before, markChanged },
  onClose,
  teamId,
  kqm,
  onSave,
  savedAs,
  onOpenTeam,
  threeRunning,
}: Omit<Props, 'onOpenStygian'> & {
  /** Stygian Onslaught's search is under way: this one works out nothing until it ends */
  threeRunning: boolean
  stored: StoredPrefs
  search: ReturnType<typeof useSearch>
}) {
  const { t, i18n } = useTranslation('juanlab')
  const database = useDatabase()
  const chosen = useChoice(teamId, kqm, before?.used.main, stored)
  const { main, pool, choice, library } = chosen
  const mode = sourceModeOf(stored.prefs)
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
  const canSearch =
    !!choice && !chosen.failed && pool.enough && !running && !threeRunning
  const search = () => {
    if (!choice || library === undefined) return
    setUnfolded(false)
    void start(choice, library)
  }

  const { results, ...buttons } = useSearchFocus(running)
  return (
    <DialogContent
      footer={
        <SearchFooter
          running={state.kind === 'running' ? state : undefined}
          onCancel={state.kind === 'idle' ? onClose : undefined}
          note={
            chosen.failed ? null : !chosen.companions ||
              chosen.ready === undefined ? (
              <Skeleton width="70%" />
            ) : pool.enough ? (
              t('bestTeams.ready', { n: chosen.ready })
            ) : (
              t('bestTeams.needThree')
            )
          }
          warning={!!chosen.companions && !pool.enough}
          finished={finished}
          canSearch={canSearch}
          {...buttons}
          onStop={stop}
          onSearch={search}
        />
      }
    >
      {threeRunning && !running && (
        <Alert
          severity="info"
          action={
            <Button color="inherit" size="small" onClick={stopThree}>
              {t('bestTeams.stop')}
            </Button>
          }
        >
          {t('bestTeams.stygian.underWay')}
        </Alert>
      )}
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
          <ModeFields
            prefs={stored.prefs}
            disabled={running}
            onChange={(next) => stored.change({ ...stored.prefs, ...next })}
            weapons={
              <WeaponSettingsButton
                kqm={chosen.kqmSettings}
                disabled={running}
                onSave={chosen.setWeapons}
              />
            }
          />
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
            {!isMine(mode) && (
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
            )}
          </Box>

          <PoolSection
            folds={folds}
            open={unfolded}
            running={running}
            count={chosen.companions && pool.companions.length}
            buttons={
              <PoolButtons
                disabled={running || !chosen.companions}
                onChoose={chosen.setPool}
              />
            }
            onToggle={() => setUnfolded((s) => !s)}
          >
            <CharacterPicker
              characters={chosen.companions}
              pool={pool}
              onToggle={chosen.toggle}
              onLock={chosen.lock}
              constellations={chosen.constellations}
              onConstellation={chosen.setConstellation}
            />
          </PoolSection>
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
    </DialogContent>
  )
}
