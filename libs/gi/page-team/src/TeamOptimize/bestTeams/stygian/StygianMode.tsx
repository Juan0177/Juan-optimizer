// juanlab: three teams for Stygian Onslaught, the mode of the dialog: the season's bosses, the choices, the search

import type { StygianBoss } from '@genshin-optimizer/engine/fight'
import { stygianDifficulties } from '@genshin-optimizer/engine/fight'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { stygianBossTitle } from '@genshin-optimizer/gi/ui'
import { Alert, Box, Button, Skeleton, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useRunFinish } from '../../motion'
import {
  EmptyLine,
  FieldLabel,
  hairline,
  insetSx,
  Segmented,
  type,
} from '../../ui'
import { CharacterPicker } from '../CharacterPicker'
import { PoolButtons } from '../ChoiceFields'
import { characterName } from '../characterName'
import { DialogContent } from '../DialogShell'
import { PoolSection } from '../PoolSection'
import { RollsSelect } from '../RollsSelect'
import { SearchFooter, useSearchFocus } from '../SearchFooter'
import type { StoredPrefs } from '../useChoice'
import { HpOverDpsTag } from './HpOverDpsTag'
import { MainsPicker } from './MainsPicker'
import { MIN_MAINS } from './mainsChoice'
import type { Season } from './season'
import { seasonShown } from './season'
import { BossIcon, TrioResults } from './TrioResults'
import type { ThreeOutcome } from './types'
import { useThreeChoice } from './useThreeChoice'
import type { useThreeTeams } from './useThreeTeams'
import { threeChoiceKey } from './useThreeTeams'

/** Three teams of four */
const CHARACTERS = 12

interface Props {
  /** Else it renders nothing, and keeps what it has */
  shown: boolean
  stored: StoredPrefs
  search: ReturnType<typeof useThreeTeams>
  onClose: () => void
  /** Saves the teams of the outcome shown: gives their ids; without it there is no Save */
  onSave?: (outcome: ThreeOutcome) => Promise<string[]>
  onOpenTeam?: (teamId: string) => void
}

type Shown = NonNullable<ReturnType<typeof seasonShown>>

export function StygianMode(props: Props) {
  const { t } = useTranslation('juanlab')
  const [season] = useState(() => seasonShown())
  if (season) return <SeasonMode {...props} season={season} />
  return props.shown ? (
    <DialogContent
      footer={
        <Button color="inherit" onClick={props.onClose} sx={{ ml: 'auto' }}>
          {t('bestTeams.cancel')}
        </Button>
      }
    >
      <EmptyLine>{t('bestTeams.stygian.noSeason')}</EmptyLine>
    </DialogContent>
  ) : null
}

function SeasonMode({
  shown,
  stored,
  search: { state, start, stop },
  season: { season, bosses, upcoming },
  onClose,
  onSave,
  onOpenTeam,
}: Props & { season: Shown }) {
  const { t } = useTranslation(['juanlab', 'charNames_gen', 'page_team'])
  const { gender } = useDBMeta()
  const chosen = useThreeChoice(stored, bosses)
  const { mains, choice, library } = chosen
  const running = state.kind === 'running' ? state : undefined
  const progress = running?.progress
  const done = state.kind === 'done' ? state : undefined
  const outcome = done?.outcome
  const rows = outcome?.rows ?? progress?.rows ?? []
  const stale =
    !!done &&
    (done.changed ||
      // (too few mains is another choice; not read yet, it is not known)
      (!!mains && (!choice || threeChoiceKey(choice) !== done.choice)))
  const finished = useRunFinish(
    !!running,
    done && rows.length ? done.at : undefined
  )
  const [unfolded, setUnfolded] = useState(false)
  const { results, ...buttons } = useSearchFocus(!!running)
  // the results come into view as a search starts: the choices above fill a phone's screen
  const isRunning = !!running
  useEffect(() => {
    if (isRunning) results.current?.scrollIntoView?.({ block: 'start' })
  }, [isRunning, results])
  const { save, saved } = useSaved(outcome, onSave)
  const fewId = useId()
  if (!shown) return null

  const canSearch =
    !!choice && library !== undefined && !chosen.failed && !running
  const few = !!mains && mains.length < MIN_MAINS
  const tooFew = chosen.available !== undefined && chosen.available < CHARACTERS
  return (
    <DialogContent
      footer={
        <SearchFooter
          running={
            running && {
              ...running,
              // (its rows are shown by the results)
              progress: progress && { ...progress, rows: [] },
            }
          }
          idle={state.kind === 'idle'}
          note={
            chosen.failed ? null : chosen.available === undefined ? (
              <Skeleton width="70%" />
            ) : (
              tooFew &&
              t('bestTeams.stygian.fewCharacters', {
                n: chosen.available,
                needed: CHARACTERS,
              })
            )
          }
          warning={tooFew}
          finished={finished}
          canSearch={canSearch}
          describedBy={few && !running ? fewId : undefined}
          {...buttons}
          onStop={stop}
          onSearch={() => {
            if (!choice || library === undefined) return
            setUnfolded(false)
            void start(choice, library)
          }}
          onClose={onClose}
        />
      }
    >
      <SeasonBosses season={season} bosses={bosses} upcoming={upcoming} />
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
                sm: 'minmax(0, 1fr) auto',
              },
              columnGap: 2,
              rowGap: 0.5,
              flexShrink: 0,
            }}
          >
            <MainsPicker
              mains={mains ?? []}
              characters={chosen.characters}
              constellations={chosen.constellations}
              disabled={!!running}
              noteId={fewId}
              onChange={chosen.setMains}
              onConstellation={chosen.setConstellation}
            />
            <Box sx={{ display: 'grid', alignContent: 'start', rowGap: 1.25 }}>
              <Labelled label={t('page_team:enemy.difficulty', 'Difficulty')}>
                <Segmented
                  fullWidth
                  value={chosen.difficulty}
                  onChange={chosen.setDifficulty}
                  aria-label={t('page_team:enemy.difficulty', 'Difficulty')}
                  options={stygianDifficulties.map(({ key, level }) => ({
                    value: key,
                    disabled: !!running,
                    label:
                      key === 'fearless'
                        ? t('page_team:enemy.fearless', {
                            defaultValue: 'Fearless · Lv. {{level}}',
                            level,
                          })
                        : t('page_team:enemy.dire', {
                            defaultValue: 'Dire · Lv. {{level}}',
                            level,
                          }),
                  }))}
                />
              </Labelled>
              <Labelled label={t('bestTeams.tcRolls')}>
                <RollsSelect
                  plainMain
                  choice={chosen.roll}
                  disabled={!!running}
                  onChange={chosen.setRoll}
                />
              </Labelled>
            </Box>
          </Box>
          <PoolSection
            folds={state.kind !== 'idle'}
            open={unfolded}
            running={!!running}
            count={mains && chosen.pool.companions.length}
            buttons={
              <PoolButtons
                disabled={!!running || !chosen.companions}
                onChoose={chosen.setPool}
              />
            }
            onToggle={() => setUnfolded((s) => !s)}
          >
            <CharacterPicker
              characters={chosen.companions}
              pool={chosen.pool}
              onToggle={chosen.toggle}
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
        <Box
          ref={results}
          tabIndex={-1}
          sx={{ outline: 'none', scrollMarginTop: 12 }}
        >
          {running && (
            // (its room from the start: the names may take two lines on a phone)
            <Typography
              sx={{ ...type.label, minHeight: { xs: 38, sm: 19 }, mb: 0.75 }}
            >
              {progress?.members &&
                t('bestTeams.stygian.trying', {
                  names: progress.members
                    .map((k) => characterName(t, k, gender))
                    .join(', '),
                })}
            </Typography>
          )}
          <TrioResults
            rows={rows}
            total={outcome?.total}
            running={!!running}
            interrupted={outcome?.interrupted}
            budgetCut={outcome?.budgetCut}
            without={outcome?.without}
            stale={stale}
            changed={!!done?.changed}
            saved={saved}
            onSave={onSave && save}
            onOpenTeam={onOpenTeam}
          />
        </Box>
      )}
    </DialogContent>
  )
}

/** (`Field` without the line under it) */
function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <FieldLabel sx={{ mb: 0.5 }}>{label}</FieldLabel>
      {children}
    </Box>
  )
}

/**
 * The teams an outcome was saved as, also after a look at the other mode; another outcome has none.
 * One save at a time, and another only once all its teams are gone
 */
function useSaved(outcome: ThreeOutcome | undefined, onSave: Props['onSave']) {
  const database = useDatabase()
  const [last, setLast] = useState<{ outcome: ThreeOutcome; ids: string[] }>()
  const pending = useRef(new WeakMap<ThreeOutcome, Promise<string[]>>())
  const ids =
    last?.outcome === outcome
      ? last?.ids.map((id) => (database.teams.get(id) ? id : ''))
      : undefined
  const saved = ids?.some((id) => id) ? ids : undefined
  const save = async () => {
    if (!outcome || !onSave) return []
    if (saved) return saved
    let made = pending.current.get(outcome)
    if (!made) {
      made = onSave(outcome)
        .then((ids) => {
          setLast({ outcome, ids })
          return ids
        })
        .finally(() => pending.current.delete(outcome))
      pending.current.set(outcome, made)
    }
    return made
  }
  return { save, saved }
}

/** The season and its three bosses, each with what its time will be */
function SeasonBosses({
  season,
  bosses,
  upcoming,
}: {
  season: Season
  bosses: readonly StygianBoss[]
  upcoming: boolean
}) {
  const { t, i18n } = useTranslation(['juanlab', 'page_team', 'stygian'])
  const name = t(`stygian:season.${season.id}`, '')
  const from = new Date(`${season.start}T00:00:00`).toLocaleDateString(
    i18n.language,
    { month: 'short', day: 'numeric' }
  )
  return (
    <Box sx={{ flexShrink: 0 }}>
      <Typography sx={{ ...type.label, mb: 0.5 }}>
        {upcoming
          ? [
              t('page_team:enemy.nextSeason', {
                defaultValue: 'Next season · {{season}}',
                season: name,
              }),
              t('page_team:enemy.from', {
                defaultValue: 'from {{date}}',
                date: from,
              }),
            ].join(' · ')
          : t('page_team:enemy.thisSeason', {
              defaultValue: 'This season · {{season}}',
              season: name,
            })}
      </Typography>
      <Box
        component="ul"
        aria-label={t('bestTeams.stygian.bosses')}
        sx={{
          ...insetSx,
          m: 0,
          p: 0,
          listStyle: 'none',
          display: 'grid',
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            sm: 'repeat(3, minmax(0, 1fr))',
          },
        }}
      >
        {bosses.map(({ id }) => (
          <Box
            component="li"
            key={id}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              minWidth: 0,
              px: 1.25,
              py: 0.75,
              '& + &': {
                borderTop: { xs: hairline, sm: 'none' },
                borderLeft: { xs: 'none', sm: hairline },
              },
            }}
          >
            <BossIcon id={id} size={28} />
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                columnGap: 1,
                rowGap: 0.25,
                minWidth: 0,
              }}
            >
              <Typography
                component="span"
                sx={{ fontSize: 13.5, fontWeight: 600, lineHeight: 1.3 }}
              >
                {stygianBossTitle(t, id).name}
              </Typography>
              <HpOverDpsTag bossIds={[id]} />
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  )
}
