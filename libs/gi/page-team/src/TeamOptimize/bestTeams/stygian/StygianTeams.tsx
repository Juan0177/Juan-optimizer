// juanlab: three teams for Stygian Onslaught, the content of their page: the season's bosses, the choices, the search

import { useBottomBar } from '@genshin-optimizer/common/ui'
import type { StygianBoss } from '@genshin-optimizer/engine/fight'
import { stygianDifficulties } from '@genshin-optimizer/engine/fight'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { stygianBossTitle } from '@genshin-optimizer/gi/ui'
import { Alert, Box, Button, Skeleton, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useRunFinish } from '../../motion'
import {
  EmptyLine,
  FieldLabel,
  hairline,
  insetSx,
  Segmented,
  tokens,
  type,
} from '../../ui'
import { CharacterPicker } from '../CharacterPicker'
import { PoolButtons } from '../ChoiceFields'
import { characterName } from '../characterName'
import { ModeFields } from '../ModeFields'
import { isMine } from '../memberSource'
import { PoolSection } from '../PoolSection'
import { sourceModeOf } from '../prefs'
import { RollsSelect } from '../RollsSelect'
import { SearchFooter, useSearchFocus } from '../SearchFooter'
import type { StoredPrefs } from '../useChoice'
import { WeaponSettingsButton } from '../WeaponSettingsButton'
import { withWeaponSettings } from '../weaponSettings'
import { difficultyName } from './difficultyName'
import { HpOverDpsTag } from './HpOverDpsTag'
import { savedThree, saveThreeOnce } from './keptThree'
import { MainsPicker } from './MainsPicker'
import { MIN_MAINS } from './mainsChoice'
import { ShareThreeButton } from './ShareThreeButton'
import { useSave } from './saveAll'
import type { Season } from './season'
import { seasonShown } from './season'
import { TrioFoot } from './TrioFoot'
import { BossIcon, TrioResults } from './TrioResults'
import type { ThreeOutcome } from './types'
import { useThreeChoice } from './useThreeChoice'
import type { useThreeTeams } from './useThreeTeams'
import { threeChoiceKey } from './useThreeTeams'

/** Three teams of four */
const CHARACTERS = 12
/** The part of a search its short runs take: about 0.8 with three mains, 0.87 with six (measured) */
const ESTIMATES = 0.85
const NO_ROWS: ThreeOutcome['rows'] = []

interface Props {
  stored: StoredPrefs
  search: ReturnType<typeof useThreeTeams>
  /** Saves the teams of the outcome shown: gives their ids; without it there is no Save */
  onSave?: (outcome: ThreeOutcome) => Promise<string[]>
  onOpenTeam?: (teamId: string) => void
}

type Shown = NonNullable<ReturnType<typeof seasonShown>>

export function StygianTeams(props: Props) {
  const { t } = useTranslation('juanlab')
  const [season] = useState(() => seasonShown())
  if (season) return <SeasonMode {...props} season={season} />
  return <EmptyLine>{t('bestTeams.stygian.noSeason')}</EmptyLine>
}

/** What the search does and its buttons stay in sight, at the window's bottom */
function PageContent({
  footer,
  children,
}: {
  footer: ReactNode
  children: ReactNode
}) {
  // (Feedback and the like stay above it)
  const bar = useBottomBar<HTMLDivElement>()
  return (
    <>
      <Box
        sx={{
          py: { xs: 1, sm: 1.5 },
          display: 'flex',
          flexDirection: 'column',
          gap: { xs: 1.25, sm: 1.5 },
        }}
      >
        {children}
      </Box>
      <Box
        ref={bar}
        sx={(theme) => ({
          position: 'sticky',
          bottom: 0,
          zIndex: theme.zIndex.appBar - 1,
          isolation: 'isolate',
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: { xs: 1.25, sm: 2 },
          py: 1,
          // (narrow: two lines while it searches)
          minHeight: { xs: 78, sm: 60 },
          border: hairline,
          borderRadius: 1,
          overflow: 'clip',
          bgcolor: tokens.raised,
        })}
      >
        {footer}
      </Box>
    </>
  )
}

function SeasonMode({
  stored,
  search: { state, start, stop },
  season: { season, bosses, upcoming },
  onSave,
  onOpenTeam,
}: Props & { season: Shown }) {
  const { t } = useTranslation(['juanlab', 'charNames_gen', 'page_team'])
  const { gender } = useDBMeta()
  const chosen = useThreeChoice(stored, bosses)
  const { mains, choice, library } = chosen
  const { prefs, change } = stored
  const kqm = useMemo(
    () => withWeaponSettings(defaultTeamOptKqm, prefs.weapons ?? {}),
    [prefs.weapons]
  )
  const running = state.kind === 'running' ? state : undefined
  const progress = running?.progress
  const done = state.kind === 'done' ? state : undefined
  const outcome = done?.outcome
  const rows = outcome?.rows ?? progress?.rows ?? []
  /** (kept from before a new season) */
  const otherSeason = !!outcome?.rows.some(
    ({ boss }) => !bosses.some((b) => b.id === boss.id)
  )
  const stale =
    !!done &&
    (done.changed ||
      otherSeason ||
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
  const wasRunning = useRef(isRunning)
  useEffect(() => {
    // (not where the page opens on a search that goes on)
    if (isRunning && !wasRunning.current)
      results.current?.scrollIntoView?.({ block: 'start' })
    wasRunning.current = isRunning
  }, [isRunning, results])
  const saving = useSaved(outcome, onSave, done?.save)
  const fewId = useId()

  const canSearch =
    !!choice && library !== undefined && !chosen.failed && !running
  const few = !!chosen.playable && chosen.playable.length < MIN_MAINS
  // (one reason at a time)
  const tooFew =
    !few && chosen.available !== undefined && chosen.available < CHARACTERS
  const hasTeams = !!done && rows.some((r) => r.row)
  return (
    <PageContent
      footer={
        <SearchFooter
          running={
            running && {
              ...running,
              // (its rows are shown by the results)
              progress: progress && { ...progress, rows: [] },
            }
          }
          estimates={ESTIMATES}
          trying={
            progress?.members &&
            t('bestTeams.stygian.trying', {
              names: progress.members
                .map((k) => characterName(t, k, gender))
                .join(', '),
            })
          }
          note={
            <>
              {tooFew ? (
                <Box sx={{ color: 'warning.main', mb: hasTeams ? 0.5 : 0 }}>
                  {t('bestTeams.stygian.fewCharacters', {
                    n: chosen.available,
                    needed: CHARACTERS,
                  })}
                </Box>
              ) : (
                !hasTeams &&
                !chosen.failed &&
                !mains && <Skeleton width="70%" />
              )}
              {hasTeams && (
                <TrioFoot
                  rows={rows}
                  total={outcome?.total}
                  stale={stale}
                  changed={!!done?.changed}
                  saving={onSave && saving}
                />
              )}
            </>
          }
          warning={false}
          low={hasTeams}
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
          <ModeFields
            prefs={prefs}
            disabled={!!running}
            onChange={(next) => change({ ...prefs, ...next })}
            weapons={
              <WeaponSettingsButton
                kqm={kqm}
                disabled={!!running}
                onSave={(weapons) => change({ ...prefs, weapons })}
              />
            }
          />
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
                  options={stygianDifficulties.map(({ key }) => ({
                    value: key,
                    disabled: !!running,
                    label: difficultyName(t, key),
                  }))}
                />
              </Labelled>
              {!isMine(sourceModeOf(prefs)) && (
                <Labelled label={t('bestTeams.tcRolls')}>
                  <RollsSelect
                    plainMain
                    choice={chosen.roll}
                    disabled={!!running}
                    onChange={chosen.setRoll}
                  />
                </Labelled>
              )}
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
          sx={{
            outline: 'none',
            scrollMarginTop: 'calc(var(--site-header, 57px) + 12px)',
          }}
        >
          <TrioResults
            rows={rows}
            running={!!running}
            interrupted={outcome?.interrupted}
            budgetCut={outcome?.budgetCut}
            tried={outcome?.tried}
            difficulty={outcome?.difficulty}
            without={outcome?.without}
            stale={stale}
            otherSeason={otherSeason}
            changed={!!done?.changed}
            ids={saving.ids}
            onOpenTeam={onOpenTeam}
            share={
              done?.used &&
              rows.some((r) => r.row) && (
                <ShareThreeButton
                  outcome={done.outcome}
                  used={done.used}
                  changed={done.changed}
                />
              )
            }
          />
        </Box>
      )}
    </PageContent>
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

/** Saving an outcome's teams, once (`saveThreeOnce`), and those it was saved as, also before a closing */
function useSaved(
  outcome: ThreeOutcome | undefined,
  onSave: Props['onSave'],
  /** Of a save from before the page was left */
  before: 'saving' | 'failed' | undefined
): ReturnType<typeof useSave> {
  const database = useDatabase()
  const ids = outcome && savedThree(database, outcome)
  const { save, state } = useSave(
    outcome?.rows ?? NO_ROWS,
    async () =>
      outcome && onSave ? saveThreeOnce(database, outcome, onSave) : [],
    ids
  )
  // (saved, then all of them deleted: to be saved again)
  const now = state === 'saved' && !ids ? undefined : (state ?? before)
  return { save, state: now, ids }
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
