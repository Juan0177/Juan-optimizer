// juanlab: find the best teams, the dialog: one team or three for Stygian Onslaught, the choices, the search
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { Alert, Box, Button, Skeleton } from '@mui/material'
import { Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useRunFinish } from '../motion'
import { Segmented } from '../ui'
import { BestTeamsResults } from './BestTeamsResults'
import { CharacterPicker } from './CharacterPicker'
import { MainField, PoolButtons } from './ChoiceFields'
import { Field } from './DialogParts'
import { DialogContent, DialogShell } from './DialogShell'
import type { MadeFrom } from './keptResult'
import {
  DataChanged,
  dataStamp,
  keptResult,
  saveKeepingResult,
} from './keptResult'
import { PoolSection } from './PoolSection'
import type { BestTeamsMode } from './prefs'
import { RollsSelect } from './RollsSelect'
import type { SaveRow } from './SaveButton'
import { SearchFooter, useSearchFocus } from './SearchFooter'
import { ShareTeamsButton } from './ShareTeamsButton'
import type { BestTeamRow } from './searchRows'
import { keptThree } from './stygian/keptThree'
import { StygianMode } from './stygian/StygianMode'
import type { ThreeOutcome } from './stygian/types'
import { NO_TEAM, useThreeTeams } from './stygian/useThreeTeams'
import { choiceKey, useSearch } from './useBestTeams'
import type { StoredPrefs } from './useChoice'
import { useChoice, usePrefs } from './useChoice'

interface Props {
  onClose: () => void
  teamId: string
  /** Opened from KQM Theorycrafting, else from Team optimize */
  kqm: boolean
  /** Saves a row as a new team; without it there is no Save */
  onSave?: SaveRow
  /** The team a row was saved as, while it is there */
  savedAs?: (row: BestTeamRow) => string | undefined
  /** Saves the three teams for Stygian Onslaught: gives their ids; without it there is no Save */
  onSaveThree?: (outcome: ThreeOutcome) => Promise<string[]>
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

/** A save, after which the other results that were current still are: it is no change to them */
async function keepingCurrent<T>(
  database: ArtCharDatabase,
  /** With the open team their data was read from */
  others: readonly { made?: MadeFrom; teamId: string }[],
  save: () => T | Promise<T>
): Promise<T> {
  const current = others.flatMap(({ made, teamId }) =>
    made && made.data === dataStamp(database, teamId) ? [{ made, teamId }] : []
  )
  const saved = await save()
  for (const { made, teamId } of current)
    made.data = dataStamp(database, teamId)
  return saved
}

/** The window, and the two modes: one is shown, the other keeps what it has once it was */
function OpenDialog({ onSave, onSaveThree, ...props }: Props) {
  const { onClose, teamId, kqm, onOpenTeam } = props
  const { t, i18n } = useTranslation('juanlab')
  const database = useDatabase()
  const stored = usePrefs()
  const mode = stored.prefs.mode ?? 'one'
  // (one never shown reads and works out nothing)
  const [opened, setOpened] = useState<readonly BestTeamsMode[]>([mode])
  const one = useSearch(teamId, kqm)
  const three = useThreeTeams()
  const running = [one, three].some(({ state }) => state.kind === 'running')
  /** Three teams' results: those shown and, after a stopped search, the kept ones before them */
  const threeMade = () => [
    { made: madeOf(three), teamId: NO_TEAM },
    { made: keptThree(database, i18n.language)?.made, teamId: NO_TEAM },
  ]
  const madeOf = ({ state }: typeof one | typeof three) =>
    state.kind === 'done' ? state.made : undefined

  return (
    <DialogShell
      onClose={onClose}
      keepOpen={running}
      tip={t(
        mode === 'one' ? 'bestTeams.titleTip' : 'bestTeams.stygian.titleTip'
      )}
      header={
        <Segmented
          size="small"
          fullWidth
          aria-label={t('bestTeams.stygian.modes')}
          value={mode}
          onChange={(next) => {
            stored.change({ ...stored.prefs, mode: next })
            setOpened((modes) =>
              modes.includes(next) ? modes : [...modes, next]
            )
          }}
          options={[
            {
              value: 'one',
              label: t('bestTeams.stygian.modeOne'),
              disabled: running,
            },
            {
              value: 'stygian',
              label: t('bestTeams.stygian.mode'),
              disabled: running,
            },
          ]}
        />
      }
    >
      {opened.includes('one') && (
        <OneTeam
          {...props}
          shown={mode === 'one'}
          stored={stored}
          search={one}
          onSave={
            onSave &&
            ((row) => keepingCurrent(database, threeMade(), () => onSave(row)))
          }
        />
      )}
      {opened.includes('stygian') && (
        // (its texts may still be loading: the window must not go)
        <Suspense
          fallback={
            mode === 'stygian' && (
              <DialogContent footer={null}>
                <Skeleton variant="rounded" height={260} />
              </DialogContent>
            )
          }
        >
          <StygianMode
            shown={mode === 'stygian'}
            stored={stored}
            search={three}
            onClose={onClose}
            onOpenTeam={onOpenTeam}
            onSave={
              onSaveThree &&
              (async (outcome) => {
                const made = madeOf(three)
                if (!made) throw new Error('No results to save.')
                try {
                  return await saveKeepingResult(
                    database,
                    NO_TEAM,
                    false,
                    i18n.language,
                    made,
                    () =>
                      keepingCurrent(
                        database,
                        [
                          { made: madeOf(one), teamId },
                          // (after a stopped search, the kept one is another)
                          {
                            made: keptResult(
                              database,
                              teamId,
                              kqm,
                              i18n.language
                            )?.made,
                            teamId,
                          },
                          ...threeMade(),
                        ],
                        () => onSaveThree(outcome)
                      )
                  )
                } catch (e) {
                  if (e instanceof DataChanged) three.markChanged()
                  throw e
                }
              })
            }
          />
        </Suspense>
      )}
    </DialogShell>
  )
}

/** The best team for a main, against the enemy of the tab it was opened from */
function OneTeam({
  shown,
  stored,
  search: { state, start, stop, before, markChanged },
  onClose,
  teamId,
  kqm,
  onSave,
  savedAs,
  onOpenTeam,
}: Omit<Props, 'onSaveThree'> & {
  /** Else it renders nothing, and keeps what it has */
  shown: boolean
  stored: StoredPrefs
  search: ReturnType<typeof useSearch>
}) {
  const { t, i18n } = useTranslation('juanlab')
  const database = useDatabase()
  const chosen = useChoice(teamId, kqm, before?.used.main, stored)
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
  const canSearch = !!choice && !chosen.failed && pool.enough && !running
  const search = () => {
    if (!choice || library === undefined) return
    setUnfolded(false)
    void start(choice, library)
  }

  const { results, ...buttons } = useSearchFocus(running)
  if (!shown) return null

  return (
    <DialogContent
      footer={
        <SearchFooter
          running={state.kind === 'running' ? state : undefined}
          idle={state.kind === 'idle'}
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
          onClose={onClose}
        />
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
