import { CardThemed, Fold, ModalWrapper } from '@genshin-optimizer/common/ui'
import { UNREACHABLE_OPENING_ER } from '@genshin-optimizer/engine/energy'
import type { RotationEditKinds } from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type {
  ErShort,
  FoundRotation,
  RotationPlayed,
  RunFailure,
  SearchOutcome,
  ShownPlay,
} from '@genshin-optimizer/gi/rotation-search'
import {
  belowYours,
  firstTold,
  listedRotations,
  loggedFailure,
  MOST_BELOW,
  MOST_LISTED,
  yoursToBeat,
} from '@genshin-optimizer/gi/rotation-search'
import { useCounted } from '@genshin-optimizer/gi/usage'
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded'
import HourglassEmptyRoundedIcon from '@mui/icons-material/HourglassEmptyRounded'
import StopCircleOutlinedIcon from '@mui/icons-material/StopCircleOutlined'
import type { Theme } from '@mui/material'
import { Alert, Box, Typography, useMediaQuery } from '@mui/material'
import type { TFunction } from 'i18next'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EnemyScopeContext } from '../Enemy/enemyScope'
import { useAllowedSets } from './allowedSets'
import { useFailureText } from './failureText'
import { formatDamage } from './format'
import { DialogHead } from './OptionTile'
import { CandidateRow, candidateListSx } from './RotationCandidateRow'
import { SearchNow } from './RotationSearchNow'
import { SearchSettingsPane, SearchSetup } from './RotationSearchPanes'
import {
  FirstRotation,
  playedKey,
  RotationView,
  reducedMotion,
  useListMotion,
} from './RotationSearchRows'
import {
  Clock,
  FoundHead,
  StaleNote,
  searchStatusText,
  TimeBar,
} from './RotationSearchStatus'
import { RunProblem } from './RunProblem'
import { shownLength } from './rotationLength'
import { listOf } from './SlotsUnfilled'
import { BUDGETS, LENGTHS } from './searchChoices'
import { hairline, insetSx, numSx, type } from './ui'
import { useKqmRunning } from './useKqmRun'
import {
  type RotationSearchInput,
  type UsedRotation,
  useRotationSearch,
} from './useRotationSearch'
import { useTeamOpt } from './useTeamOpt'

export interface RotationSearchActions {
  /** Makes a rotation the tab's own, `onUsed` with what it changes on the page; false: it can't */
  onUse: (used: UsedRotation, onUsed: () => void) => Promise<boolean>
  /** Opens a rotation in the writer */
  onWrite: (rotation: RotationPlayed) => void
}

type SearchDialogProps = RotationSearchInput &
  RotationSearchActions & { onClose: () => void }

/**
 * A tab's rotation search: with nothing but the team and its main DPS, or from the rotation
 * written, it looks for the best one the team can play (`runRotationSearch`), offered to use with
 * the builds found for it
 */
export function RotationSearchDialog(props: SearchDialogProps) {
  return (
    <EnemyScopeContext.Provider value={props.tab}>
      <SearchDialog {...props} />
    </EnemyScopeContext.Provider>
  )
}

function SearchDialog({
  onClose,
  onUse,
  onWrite,
  ...input
}: SearchDialogProps) {
  const { t } = useTranslation('page_team')
  useCounted('search-rotations')
  const { tab, teamId, text, names } = input
  const team = tab === 'team'
  const search = useRotationSearch(input)
  // (it goes on with the builds of one used before)
  const isTabRunning = useKqmRunning(teamId) && !team
  const [, setTeamOpt] = useTeamOpt(teamId)
  const allowedSets = useAllowedSets(teamId)
  const { settings, source, fightStart, cancel, inUse, usedOf } = search
  const { run, running, stage, recent, view, ended, error } = search
  const { searched, stale, staleFrom, otherMain } = search
  const written = !!text.trim()
  const yourWords = useMemo(() => rotationWords(text, names), [text, names])
  const kindList = useMemo(() => editKinds(t), [t])
  const own = view?.yours
  const tweaks = searched?.scope === 'yours'
  const yours = yoursToBeat(own, tweaks)
  const listed = useMemo(
    () => (view ? listedRotations(view.found, yours, MOST_LISTED) : []),
    [view, yours]
  )
  /** With none that beats yours: the closest ones, once it ended */
  const closest = useMemo(
    () =>
      view && !running && !listed.length
        ? belowYours(view.found, yours, MOST_BELOW)
        : [],
    [view, yours, running, listed]
  )
  const phone = useMediaQuery((theme: Theme) => theme.breakpoints.down('md'), {
    noSsr: true,
  })
  const body = useRef<HTMLDivElement>(null)
  const { start } = search
  const startSearch = useCallback(() => {
    // (started from far down a phone's list: its progress is at the top)
    if (body.current) body.current.scrollTop = 0
    start()
  }, [start])
  const list = useRef<HTMLDivElement>(null)
  useListMotion(list, listed.map(playedKey).join('\n'))

  /** The rotation being used (`playedKey`), until the tab has it */
  const [using, setUsing] = useState<string>()
  /** The last one picked could not be used */
  const [notUsed, setNotUsed] = useState<{ failure?: RunFailure }>()
  const failureText = useFailureText()
  const isShown = useRef(true)
  useEffect(() => {
    isShown.current = true
    return () => {
      isShown.current = false
    }
  }, [])
  const latest = useRef({ onClose, onUse, onWrite, usedOf })
  latest.current = { onClose, onUse, onWrite, usedOf }
  const useRow = useCallback(
    async (rotation: FoundRotation) => {
      const used = latest.current.usedOf(rotation)
      cancel()
      setNotUsed(undefined)
      setUsing(playedKey(rotation))
      let isUsed = false
      let failure: RunFailure | undefined
      try {
        isUsed = await latest.current.onUse(used, () => {
          if (isShown.current) latest.current.onClose()
        })
      } catch (error) {
        failure = loggedFailure(error)
      }
      if (isUsed || !isShown.current) return
      setUsing(undefined)
      setNotUsed({ failure })
    },
    [cancel]
  )
  const writeRow = useCallback(({ text, opener }: FoundRotation) => {
    latest.current.onWrite({ text, opener })
    latest.current.onClose()
  }, [])

  /** What the gains are against */
  const against = yours
    ? [
        stale === 'used' || stale === 'rotation'
          ? t('teamOpt.search.vsBefore', {
              defaultValue: 'vs {{dps}} DPS · yours before',
              dps: formatDamage(yours.dps, true),
            })
          : t('teamOpt.search.vsYours', {
              defaultValue: 'vs {{dps}} DPS · yours',
              dps: formatDamage(yours.dps, true),
            }),
        yours.clear !== undefined &&
          t('teamOpt.search.clear', {
            defaultValue: '{{seconds}} s clear',
            seconds: yours.clear.toFixed(1),
          }),
      ]
        .filter(Boolean)
        .join(' · ')
    : ''
  const row = (r: FoundRotation, isFirst: boolean) => {
    const key = playedKey(r)
    return (
      <CandidateRow
        key={key}
        rotation={r}
        yours={yours}
        tweaks={tweaks}
        against={yours ?? listed[0]}
        names={names}
        team={team}
        defaultOpen={isFirst && !running && !using}
        running={running}
        inUse={inUse(r)}
        withBuilds={usedOf(r).withBuilds}
        using={
          using === undefined ? undefined : using === key ? 'this' : 'other'
        }
        onUse={useRow}
        onWrite={writeRow}
      />
    )
  }
  const yourRotation = written && (
    <YourRotation
      words={yourWords}
      opener={search.opener}
      names={names}
      shown={own && !stale ? own : source?.shown}
    />
  )
  return (
    <ModalWrapper
      open
      // (a click beside it doesn't close it: Escape and its close button do)
      onClose={(_, reason) => reason !== 'backdropClick' && onClose()}
      containerProps={{
        maxWidth: false,
        sx: { p: { xs: 1 }, maxWidth: 1080 },
      }}
      aria-label={t('teamOpt.search.rotations', 'Search rotations')}
    >
      <CardThemed
        sx={{
          display: 'flex',
          flexDirection: 'column',
          // (phones and tablets: one height, so that Search and Stop stay in one place)
          height: { xs: 'calc(100dvh - 16px)', md: 'auto' },
          maxHeight: 'calc(100dvh - 16px)',
          '& > :first-of-type': { flexShrink: 0 },
        }}
      >
        <DialogHead
          title={t('teamOpt.search.rotations', 'Search rotations')}
          info={
            team
              ? t(
                  'teamOpt.search.teamHowExact',
                  'Pick who your main DPS is and search: nothing has to be written or optimized before. It starts from your rotation if there is one, from rotations known for these characters and from what each kit can do, and goes on from whatever gains the most. Your main DPS stays on the field most of the time, and no rotation may need more Energy Recharge than your artifacts can give: needing more costs it damage stats, needing less gains them. The good ones get a first rotation of their own (a Skill used before it where that pays off; in a fight that starts with no Energy, no Burst that can’t be ready yet) and builds from your own artifacts and weapons, found as Team optimize finds them with your settings and requirements. Only those are listed, with their exact DPS: once you use one, the tab shows the same.'
                )
              : t(
                  'teamOpt.search.kqmHowExact',
                  'Pick who your main DPS is and search: nothing has to be written or generated before. It starts from your rotation if there is one, from rotations known for these characters and from what each kit can do, and goes on from whatever gains the most. Your main DPS stays on the field most of the time, and no rotation may need more Energy Recharge than KQM builds can reach: needing more costs it damage stats, needing less gains them. The good ones get a first rotation of their own (a Skill used before it where that pays off; in a fight that starts with no Energy, no Burst that can’t be ready yet) and KQM builds of their own. Only those are listed, with their exact DPS: once you use one, the tab shows the same.'
                )
          }
          onClose={onClose}
        />
        {!phone && yourRotation}
        <Box
          ref={body}
          sx={{
            // (phones: no grid, whose cell would take the settings' row along as it scrolls)
            display: { xs: 'block', md: 'grid' },
            gridTemplateColumns: { md: '236px minmax(0, 1fr)' },
            gridTemplateRows: { md: 'minmax(0, 1fr)' },
            flex: { xs: '1 1 auto', md: '0 1 680px' },
            minHeight: 0,
            overflowX: 'hidden',
            overflowY: { xs: 'auto', md: 'hidden' },
          }}
        >
          <SearchSettingsPane
            teamId={teamId}
            names={names}
            main={settings.main}
            onMain={search.setMain}
            mode={settings.mode}
            isFull={settings.isFull}
            timing={settings.timing}
            onTiming={search.setTiming}
            counted={settings.counted}
            onCounted={search.setCounted}
            scope={settings.scope}
            canKeep={settings.canKeep}
            onScope={search.setScope}
            budget={settings.budget}
            budgets={BUDGETS}
            onBudget={search.setBudget}
            length={settings.length}
            lengths={LENGTHS}
            onLength={search.setLength}
            bursts={settings.bursts}
            fixedBursts={settings.fixedBursts}
            onBursts={search.setBursts}
            kinds={settings.kinds}
            kindList={kindList}
            onKinds={search.setKinds}
            running={running}
            finishing={stage?.phase === 'finishing'}
            disabled={!!using}
            waits={isTabRunning}
            searched={!!ended}
            onStart={startSearch}
            onStop={search.stop}
          />
          {phone && yourRotation}
          <Box
            sx={{
              px: { xs: 1.5, sm: 2.5 },
              py: 2,
              display: 'flex',
              flexDirection: 'column',
              gap: 1.5,
              overflowY: { md: 'auto' },
              minWidth: 0,
              '& > *': { flexShrink: 0 },
            }}
          >
            {search.manualEr && (
              <Alert severity="info" variant="outlined" sx={{ py: 0 }}>
                {t(
                  'teamOpt.search.manualEr',
                  'Your Energy Recharge requirements are typed in, so a rotation that needs less ER gains nothing here. With the ER calculator (Automatic), the search counts what funneling particles and Burst cadences free.'
                )}
              </Alert>
            )}
            {!run ? (
              <SearchSetup
                names={names}
                main={settings.main}
                written={written && settings.canKeep}
                funded={settings.canKeep ? source?.funded : undefined}
                team={team}
                runDps={source?.shown.dps}
                zeroEnergy={fightStart.zeroEnergy}
              />
            ) : (
              <>
                {(otherMain || stale) && (
                  <StaleNote
                    reason={stale}
                    otherMain={otherMain}
                    searchedFrom={staleFrom}
                  />
                )}
                {(running || !error) && (
                  <Box>
                    <Box
                      sx={{
                        ...numSx,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        minHeight: { xs: 38, sm: 22 },
                        mb: 0.75,
                      }}
                    >
                      <StatusIcon running={running} ended={ended} />
                      <Box
                        component="span"
                        sx={{
                          flexGrow: 1,
                          minWidth: 0,
                          fontSize: 13.5,
                          fontWeight: 600,
                          lineHeight: 1.35,
                        }}
                      >
                        {searchStatusText(t, {
                          stage: running ? stage : undefined,
                          played: view?.played ?? 0,
                          built: view?.found.length ?? 0,
                          ended: running ? undefined : ended,
                          written: written && settings.canKeep,
                        })}
                      </Box>
                      <Box component="span" sx={type.label}>
                        <Clock run={run} running={running} />
                      </Box>
                    </Box>
                    <TimeBar
                      run={run}
                      running={running}
                      stopped={ended === 'cancelled'}
                    />
                    <Fold
                      in={running}
                      timeout={reducedMotion() ? 0 : undefined}
                      unmountOnExit
                    >
                      <Box sx={{ pt: 1.5 }}>
                        <SearchNow
                          phase={stage?.phase}
                          checking={view?.checking}
                          recent={recent}
                          names={names}
                          team={team}
                          from={tweaks ? yourWords : undefined}
                        />
                      </Box>
                    </Fold>
                  </Box>
                )}
                {error && (
                  <RunProblem
                    failure={error}
                    teamData={undefined}
                    teamOpt={input.teamOpt}
                    setTeamOpt={setTeamOpt}
                    automaticEr={!search.manualEr}
                    allowedSets={allowedSets}
                    teamId={teamId}
                    onRetry={search.start}
                  />
                )}
                {own?.short && (
                  <YoursShort short={own.short} names={names} tweaks={tweaks} />
                )}
                {own?.isLong && !own.short && searched?.longest && (
                  <Alert
                    severity="info"
                    variant="outlined"
                    sx={{ py: 0, ...numSx }}
                  >
                    {t('teamOpt.search.yoursLong', {
                      defaultValue:
                        'Your rotation takes {{seconds}} s, longer than the {{longest}} s this search allows, so the rotations listed here aren’t compared with it.',
                      seconds: shownLength(own.time, own.play.pace).toFixed(1),
                      longest: searched.longest,
                    })}
                  </Alert>
                )}
                {own?.hasOtherBursts && !own.short && !own.isLong && (
                  <Alert severity="info" variant="outlined" sx={{ py: 0 }}>
                    {t(
                      'teamOpt.search.yoursOtherBursts',
                      'Your rotation doesn’t use its Bursts the way this search is set to, so the rotations listed here aren’t compared with it.'
                    )}
                  </Alert>
                )}
                {notUsed && (
                  <Alert
                    severity={notUsed.failure ? 'error' : 'warning'}
                    onClose={() => setNotUsed(undefined)}
                  >
                    {notUsed.failure
                      ? failureText(notUsed.failure)
                      : t(
                          'teamOpt.search.notUsed',
                          'With the gear and settings your team has now, nothing in that rotation can be played, so yours is still in use. Open it in the writer to see what stops it, or search again.'
                        )}
                  </Alert>
                )}
                {!!listed.length && (
                  <Box sx={{ display: 'grid', gridTemplateColumns: '100%' }}>
                    <FoundHead
                      title={
                        team
                          ? t(
                              'teamOpt.search.withTeamBuilds',
                              'With their own builds from your inventory'
                            )
                          : t(
                              'teamOpt.search.withKqmBuilds',
                              'With their own KQM builds'
                            )
                      }
                      note={against}
                    />
                    <Box ref={list} sx={candidateListSx}>
                      {listed.map((r, i) => row(r, i === 0))}
                    </Box>
                  </Box>
                )}
                {!listed.length && !closest.length && (running || ended) && (
                  <NoneFound
                    running={running}
                    ended={ended}
                    yours={
                      !!yours ||
                      (running &&
                        settings.canKeep &&
                        !own?.short &&
                        !own?.isLong &&
                        !own?.hasOtherBursts)
                    }
                    short={!!own?.short}
                    longest={searched?.longest}
                    withBursts={!!searched?.bursts}
                  />
                )}
                {!!closest.length && (
                  <Box sx={{ display: 'grid', gridTemplateColumns: '100%' }}>
                    <FoundHead
                      isBelow
                      title={
                        ended === 'cancelled' ? noneStopped(t) : noneBetter(t)
                      }
                      note={against}
                    />
                    <Box sx={candidateListSx}>
                      {closest.map((r, i) => row(r, i === 0))}
                    </Box>
                  </Box>
                )}
              </>
            )}
          </Box>
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}

/** Yours can't have its Bursts ready: whose, and what that means for the list */
function YoursShort({
  short,
  names,
  tweaks,
}: {
  short: ErShort
  names: readonly RotationMember[]
  tweaks: boolean
}) {
  const { t, i18n } = useTranslation('page_team')
  const members = names.flatMap(({ characterKey, name }) => {
    const own = short[characterKey]
    return own
      ? [
          own.needs >= UNREACHABLE_OPENING_ER
            ? t('teamOpt.search.yoursShortNever', {
                defaultValue: '{{name}} can’t have a Burst ready in time',
                name,
              })
            : t('teamOpt.search.yoursShortMember', {
                defaultValue: '{{name}} needs {{needs}}% and has {{reached}}%',
                name,
                needs: Math.round(own.needs),
                reached: Math.round(own.reached),
              }),
        ]
      : []
  })
  return (
    <Alert severity="info" variant="outlined" sx={{ py: 0, ...numSx }}>
      {t('teamOpt.search.yoursShort', {
        defaultValue:
          'Your rotation needs more Energy Recharge than its builds have: {{members}}.',
        members: listOf(members, i18n?.language),
      })}{' '}
      {tweaks
        ? t(
            'teamOpt.search.yoursShortTweaks',
            'Its DPS counts Bursts that won’t be ready, and so does that of the changes listed here. Any rotation finds ones your builds can keep up.'
          )
        : t(
            'teamOpt.search.yoursShortAny',
            'Its DPS counts Bursts that won’t be ready, so the rotations listed here aren’t compared with it.'
          )}
    </Alert>
  )
}

/** The rotation written with its first rotation, and what it does with the tab's builds */
export function YourRotation({
  words,
  opener,
  names,
  shown,
  format = (dps) => formatDamage(dps, true),
}: {
  words: readonly RotationWordStep[]
  opener: string
  names: readonly RotationMember[]
  shown?: ShownPlay
  format?: (dps: number) => string
}) {
  const { t } = useTranslation('page_team')
  const first = useMemo(
    () => firstTold(opener, words, names),
    [opener, words, names]
  )
  return (
    <Box
      sx={{
        px: { xs: 1.5, sm: 2.5 },
        py: 1.5,
        borderBottom: hairline,
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gap: 0.75,
        flexShrink: 0,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'baseline',
          flexWrap: 'wrap',
          columnGap: 1,
        }}
      >
        <Typography sx={{ ...type.label, flexGrow: 1 }}>
          {t('teamOpt.search.yourRotation', 'Your rotation')}
        </Typography>
        {shown && (
          <Typography sx={{ ...type.label, ...numSx }}>
            {shownLength(shown.time, shown.pace).toFixed(1)} s ·{' '}
            <Box
              component="span"
              sx={{ color: 'text.primary', fontWeight: 700 }}
            >
              {format(shown.dps)} DPS
            </Box>
          </Typography>
        )}
      </Box>
      <RotationView steps={words} />
      {first && <FirstRotation first={first} />}
    </Box>
  )
}

const noneBetter = (t: TFunction<'page_team'>) =>
  t('teamOpt.search.noneBetter', 'None of them beats yours.')
const noneStopped = (t: TFunction<'page_team'>) =>
  t(
    'teamOpt.search.noneStopped',
    'Stopped before it found a better rotation. Yours is unchanged.'
  )

/** Where the rotations found go, with none yet or none at the end */
function NoneFound({
  running,
  ended,
  yours,
  short,
  longest,
  withBursts,
}: {
  running: boolean
  ended?: SearchOutcome['ended']
  /** It compares them with yours */
  yours: boolean
  /** Yours can't have its Bursts ready */
  short: boolean
  /** The longest it looked for (s) */
  longest?: number
  /** It was told how often members use their Bursts */
  withBursts: boolean
}) {
  const { t } = useTranslation('page_team')
  if (running)
    return (
      <Box
        sx={{
          flexGrow: 1,
          minHeight: 120,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 0.5,
          color: 'text.secondary',
          textAlign: 'center',
        }}
      >
        <HourglassEmptyRoundedIcon sx={{ fontSize: 20, opacity: 0.7 }} />
        <Typography sx={{ fontSize: 13 }}>
          {yours
            ? t(
                'teamOpt.search.appearHere',
                'Better rotations appear here as they’re found.'
              )
            : t(
                'teamOpt.search.bestAppearHere',
                'The best rotations appear here as they’re found.'
              )}
        </Typography>
      </Box>
    )
  const isDry =
    !yours && ended !== 'cancelled' && (short || withBursts || !!longest)
  return (
    <Box
      sx={{
        ...insetSx,
        p: 1.5,
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        color: 'text.secondary',
      }}
    >
      {ended === 'cancelled' || isDry ? (
        <HourglassEmptyRoundedIcon sx={{ fontSize: 18 }} />
      ) : (
        <CheckCircleRoundedIcon sx={{ fontSize: 18, color: 'success.main' }} />
      )}
      <Typography sx={{ fontSize: 13.5 }}>
        {isDry
          ? short
            ? t(
                'teamOpt.search.noneReached',
                'It found no rotation that your builds have enough Energy Recharge for. Give it more time, or more Energy Recharge to the characters above.'
              )
            : withBursts
              ? t(
                  'teamOpt.search.noneWithBursts',
                  'It found no rotation with the Bursts as you set them. Give it more time, or set more of them to Auto.'
                )
              : t('teamOpt.search.noneThatShort', {
                  defaultValue:
                    'It found no rotation of {{longest}} s or less. Give it more time, or allow longer ones.',
                  longest,
                })
          : !yours
            ? t(
                'teamOpt.search.stoppedEmpty',
                'Stopped before it found a rotation.'
              )
            : ended === 'cancelled'
              ? noneStopped(t)
              : noneBetter(t)}
      </Typography>
    </Box>
  )
}

/** A search running (a dot that breathes), stopped by hand, or done */
function StatusIcon({
  running,
  ended,
}: {
  running: boolean
  ended?: SearchOutcome['ended']
}) {
  if (running)
    return (
      <Box
        component="span"
        sx={{
          width: 7,
          height: 7,
          borderRadius: '50%',
          flexShrink: 0,
          bgcolor: 'success.main',
          animation: 'searchPulse 1.4s ease-in-out infinite',
          '@keyframes searchPulse': {
            '0%, 100%': { opacity: 1 },
            '50%': { opacity: 0.35 },
          },
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        }}
      />
    )
  if (!ended) return null
  return ended === 'cancelled' ? (
    <StopCircleOutlinedIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
  ) : (
    <CheckCircleRoundedIcon sx={{ fontSize: 16, color: 'success.main' }} />
  )
}

/** What a search may change, as the dialog offers it */
const editKinds = (
  t: TFunction
): { key: keyof RotationEditKinds; label: string; tip: string }[] => [
  {
    key: 'order',
    label: t('teamOpt.search.kindOrder', 'Order'),
    tip: t(
      'teamOpt.search.kindOrderTip',
      'Members played in another order: two swapped, or one moved anywhere (a support right before the member who catches its particles)'
    ),
  },
  {
    key: 'visits',
    label: t('teamOpt.search.kindVisits', 'Coming back'),
    tip: t(
      'teamOpt.search.kindVisitsTip',
      'A member coming back on the field for a Skill or Burst (to refresh a buff), or a member’s extra visit left out'
    ),
  },
  {
    key: 'attacks',
    label: t('teamOpt.search.kindAttacks', 'Attack strings'),
    tip: t(
      'teamOpt.search.kindAttacksTip',
      'Normal Attack lengths, Charged Attacks and their kit options (Sandrone’s beams), plunges, and how often a group repeats'
    ),
  },
  {
    key: 'actions',
    label: t('teamOpt.search.kindActions', 'Skills & kit options'),
    tip: t(
      'teamOpt.search.kindActionsTip',
      'Skills, Bursts, dashes and jumps added, left out or moved in a member’s turn, and kit options (a held Skill)'
    ),
  },
  {
    key: 'cadence',
    label: t('teamOpt.search.kindCadence', 'Burst cadence'),
    tip: t(
      'teamOpt.search.kindCadenceTip',
      'A Burst used only when ready (“Q?”: every 2nd rotation, as the ER calculator counts it) or left out, and one used when ready made every rotation again. A cadence you set by hand in the ER calculator stays.'
    ),
  },
]
