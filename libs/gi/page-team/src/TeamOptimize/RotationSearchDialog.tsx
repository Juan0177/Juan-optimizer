import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import type { RotationEditKinds } from '@genshin-optimizer/engine/optimizers/rotation'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import HourglassEmptyRoundedIcon from '@mui/icons-material/HourglassEmptyRounded'
import StopCircleOutlinedIcon from '@mui/icons-material/StopCircleOutlined'
import { Alert, Box, ButtonBase, Typography } from '@mui/material'
import type { TFunction } from 'i18next'
import { useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDamage } from './format'
import { DialogHead } from './OptionTile'
import { CandidateRow, candidateListSx } from './RotationCandidateRow'
import { SearchSettingsPane, SearchSetup } from './RotationSearchPanes'
import {
  RecentTried,
  RotationView,
  useListMotion,
  YourOpenerFound,
} from './RotationSearchRows'
import {
  Clock,
  GroupHead,
  StaleNote,
  searchStatusText,
  TimeBar,
} from './RotationSearchStatus'
import {
  CONFIRMED,
  type FoundOpener,
  type FoundRotation,
  listedRotations,
} from './rotationSearchRun'
import { focusSx, hairline, insetSx, numSx, tokens, type } from './ui'
import {
  BUDGETS,
  type RotationSearchInput,
  useRotationSearch,
} from './useRotationSearch'

/** Rotations shown after a search */
const SHOWN = 25

/**
 * A tab's rotation search: with nothing but the team and its main DPS, or from the rotation
 * written, it looks for the best one the team can play (`runRotationSearch`), offered to use
 */
export function RotationSearchDialog({
  onClose,
  onUse,
  ...input
}: RotationSearchInput & {
  onClose: () => void
  onUse: (text: string, opener?: FoundOpener) => void
}) {
  const { t } = useTranslation('page_team')
  const { tab, text, names } = input
  const team = tab === 'team'
  const search = useRotationSearch(input)
  const { settings, source, openers, opener, start, stop } = search
  const { run, running, stage, threads, recent, view, ended, error } = search
  const { searched, found, kept, fightScore, stale, staleFrom } = search
  /** The estimates after the checked ones, unfolded */
  const [showMore, setShowMore] = useState(false)
  const written = !!text.trim()
  const yourWords = useMemo(() => rotationWords(text, names), [text, names])
  const openerWords = useMemo(
    () => (opener.trim() ? rotationWords(opener, names) : undefined),
    [opener, names]
  )
  const kindList = useMemo(() => editKinds(t), [t])
  const latestUse = useRef(onUse)
  latestUse.current = onUse
  const onUseRow = useCallback(
    (chosen: string, own?: FoundOpener) => latestUse.current(chosen, own),
    []
  )

  const yours = view?.yours
  const listed = useMemo(
    () => (view ? listedRotations(view, SHOWN) : []),
    [view]
  )
  const checkedRows = listed.filter((r) => r.checked)
  const estimates = listed.filter((r) => !r.checked)
  const folded = !running && !!checkedRows.length && !!estimates.length
  const checkedList = useRef<HTMLDivElement>(null)
  useListMotion(checkedList, checkedRows.map((r) => r.text).join('\n'))
  const estimateList = useRef<HTMLDivElement>(null)
  useListMotion(
    estimateList,
    folded && !showMore ? '' : estimates.map((r) => r.text).join('\n')
  )
  const best = Math.max(
    0,
    ...(checkedRows.length ? checkedRows : listed).map((r) => r.dps)
  )
  const row = (r: FoundRotation, isFirst: boolean) => (
    <CandidateRow
      key={r.text}
      rotation={r}
      yours={yours}
      tweaks={searched?.scope === 'yours'}
      best={best}
      names={names}
      team={team}
      fightScore={fightScore}
      opener={found?.text === r.text ? found : undefined}
      defaultOpen={isFirst && !running}
      running={running}
      inUse={stale === 'used' && r.text === text}
      onUse={onUseRow}
    />
  )
  const versus = yours
    ? t('teamOpt.search.vsYours', {
        defaultValue: 'vs {{dps}} DPS · yours',
        dps: formatDamage(yours.dps, true),
      })
    : ''
  const statusText = searchStatusText(t, {
    stage: running ? stage : undefined,
    played: view?.played ?? 0,
    ended: running ? undefined : ended,
    team,
    written: written && settings.canKeep,
    counted: !!(openers?.counted || openers?.fromLoop),
  })
  const playing = stage?.phase === 'search' || stage?.phase === 'opener'
  return (
    <ModalWrapper
      open
      // (a click beside it doesn't close it: Escape and its close button do)
      onClose={(_, reason) => reason !== 'backdropClick' && onClose()}
      containerProps={{ maxWidth: 'md' }}
      aria-label={t('teamOpt.search.rotations', 'Search rotations')}
    >
      <CardThemed>
        <DialogHead
          title={t('teamOpt.search.rotations', 'Search rotations')}
          info={
            team
              ? t(
                  'teamOpt.search.teamHowItWorks',
                  'Pick who your main DPS is and search: nothing has to be written or optimized before. It starts from your rotation if there is one, the team’s templates and what each kit can do, and goes on from whatever gains the most. Your main DPS stays on the field most of the time, and no rotation may need more Energy Recharge than your artifacts can give: needing more costs it damage stats, needing less gains them. On the way, the best ones get builds from your own artifacts and weapons (a run of Team optimize with your settings and requirements as they are), and the search goes on with the best one’s.'
                )
              : t(
                  'teamOpt.search.howItWorks',
                  'Pick who your main DPS is and search: nothing has to be written or generated before. It starts from your rotation if there is one, the team’s templates and what each kit can do, and goes on from whatever gains the most. Your main DPS stays on the field most of the time, and no rotation may need more Energy Recharge than KQM builds can reach: needing more costs it damage stats, needing less gains them. On the way, the best ones get KQM builds of their own, and the search goes on with the best one’s.'
                )
          }
          onClose={onClose}
        />
        {written && (
          <Box
            sx={{
              px: { xs: 1.5, sm: 2.5 },
              py: 1.5,
              borderBottom: hairline,
              display: 'grid',
              gap: 0.75,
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
              {yours && !stale && (
                <Typography sx={{ ...type.label, ...numSx }}>
                  {yours.play.time.toFixed(1)} s ·{' '}
                  <Box
                    component="span"
                    sx={{ color: 'text.primary', fontWeight: 700 }}
                  >
                    {formatDamage(yours.dps, true)} DPS
                  </Box>
                </Typography>
              )}
            </Box>
            <RotationView steps={yourWords} />
            {openerWords && (
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  columnGap: 1,
                  rowGap: 0.5,
                }}
              >
                <Typography sx={type.label}>
                  {openers?.counted
                    ? t(
                        'teamOpt.search.yourFirstShort',
                        'First rotation, counted'
                      )
                    : t('teamOpt.search.yourSetupShort', 'Opener')}
                </Typography>
                <RotationView steps={openerWords} compact />
              </Box>
            )}
          </Box>
        )}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '236px minmax(0, 1fr)' },
            gridTemplateRows: { md: 'minmax(0, 1fr)' },
            height: { md: 'min(560px, 62vh)' },
            maxHeight: { xs: 'calc(100dvh - 230px)', md: 'none' },
            overflowY: { xs: 'auto', md: 'hidden' },
          }}
        >
          <SearchSettingsPane
            names={names}
            main={settings.main}
            onMain={search.setMain}
            scope={settings.scope}
            canKeep={settings.canKeep}
            onScope={search.setScope}
            budget={settings.budget}
            budgets={BUDGETS}
            onBudget={search.setBudget}
            kinds={settings.kinds}
            kindList={kindList}
            onKinds={search.setKinds}
            running={running}
            searched={!!ended}
            onStart={start}
            onStop={stop}
          />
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
                opener={openerWords}
                openerCounted={!!openers?.counted}
                team={team}
                runDps={source?.dps}
                confirmed={CONFIRMED}
              />
            ) : (
              <>
                {stale && <StaleNote reason={stale} searchedFrom={staleFrom} />}
                {(running || !error) && (
                  <Box sx={{ display: 'grid', gap: 0.75 }}>
                    <Box
                      sx={{
                        ...numSx,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        minHeight: 22,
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
                        }}
                      >
                        {statusText}
                      </Box>
                      <Box
                        component="span"
                        sx={{
                          ...type.label,
                          display: 'flex',
                          gap: 1,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {playing && threads > 0 && (
                          <Box
                            component="span"
                            sx={{ display: { xs: 'none', sm: 'inline' } }}
                          >
                            {threads === 1
                              ? t('teamOpt.search.oneThread', '1 thread')
                              : t('teamOpt.search.threads', {
                                  defaultValue: '{{threads}} threads',
                                  threads,
                                })}
                          </Box>
                        )}
                        <Clock run={run} running={running} />
                      </Box>
                    </Box>
                    <TimeBar
                      run={run}
                      running={running}
                      stopped={ended === 'cancelled'}
                    />
                  </Box>
                )}
                {running && playing && !!recent.length && (
                  <RecentTried
                    recent={recent}
                    names={names}
                    from={searched?.scope === 'yours' ? yourWords : undefined}
                    yours={yours?.dps}
                  />
                )}
                {error && (
                  <Alert severity={error === 'noBuilds' ? 'warning' : 'error'}>
                    {error !== 'noBuilds'
                      ? error.message
                      : team
                        ? t(
                            'teamOpt.search.teamNoBuilds',
                            'No builds from your inventory meet your requirements for a first rotation. Lower a requirement, free a set or weapon you require, or add artifacts, then search again.'
                          )
                        : t(
                            'teamOpt.search.kqmNoBuilds',
                            'No KQM builds meet your requirements for a first rotation. Lower a requirement or free a set or weapon you locked, then search again.'
                          )}
                  </Alert>
                )}
                {!!listed.length && (
                  <Box sx={{ display: 'grid' }}>
                    {!!checkedRows.length && (
                      <>
                        <GroupHead
                          checked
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
                          note={versus}
                        />
                        <Box ref={checkedList} sx={candidateListSx}>
                          {checkedRows.map((r, i) => row(r, i === 0))}
                        </Box>
                      </>
                    )}
                    {folded && (
                      <ButtonBase
                        onClick={() => setShowMore((v) => !v)}
                        aria-expanded={showMore}
                        sx={{
                          ...focusSx,
                          justifyContent: 'flex-start',
                          gap: 0.75,
                          minHeight: 44,
                          px: 0.5,
                          mt: 0.5,
                          borderTop: hairline,
                          fontSize: 12.5,
                          color: showMore ? 'text.primary' : 'text.secondary',
                          '&:hover': { color: 'text.primary' },
                        }}
                      >
                        <ExpandMoreRoundedIcon
                          sx={{
                            fontSize: 18,
                            transition: `transform 180ms ${tokens.ease}`,
                            transform: showMore ? 'none' : 'rotate(-90deg)',
                          }}
                        />
                        {t('teamOpt.search.moreFound', {
                          defaultValue_one: '{{count}} more rotation',
                          defaultValue_other: '{{count}} more rotations',
                          count: estimates.length,
                        })}
                        <Box
                          component="span"
                          sx={{ ml: 'auto', fontSize: 12, fontWeight: 400 }}
                        >
                          {t('teamOpt.search.noOwnBuilds', 'Estimated DPS')}
                        </Box>
                      </ButtonBase>
                    )}
                    {!!estimates.length && (!folded || showMore) && (
                      <>
                        <GroupHead
                          title={
                            running
                              ? t('teamOpt.search.bestSoFar', 'Best so far')
                              : t(
                                  'teamOpt.search.estimated',
                                  'Estimated, not checked with builds of their own'
                                )
                          }
                          note={versus}
                          divided={folded}
                        />
                        <Box ref={estimateList} sx={candidateListSx}>
                          {estimates.map((r, i) =>
                            row(r, !checkedRows.length && i === 0)
                          )}
                        </Box>
                      </>
                    )}
                  </Box>
                )}
                {!listed.length && running && (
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
                    <HourglassEmptyRoundedIcon
                      sx={{ fontSize: 20, opacity: 0.7 }}
                    />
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
                )}
                {!listed.length && !running && ended && (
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
                    {ended === 'cancelled' ? (
                      <HourglassEmptyRoundedIcon sx={{ fontSize: 18 }} />
                    ) : (
                      <CheckCircleRoundedIcon
                        sx={{ fontSize: 18, color: 'success.main' }}
                      />
                    )}
                    <Typography sx={{ fontSize: 13.5 }}>
                      {!yours
                        ? t(
                            'teamOpt.search.stoppedEmpty',
                            'Stopped before it found a rotation.'
                          )
                        : ended === 'cancelled'
                          ? t(
                              'teamOpt.search.noneStopped',
                              'Stopped before it found a better rotation. Yours is unchanged.'
                            )
                          : t(
                              'teamOpt.search.noneBetter',
                              'None of them beats yours.'
                            )}
                    </Typography>
                  </Box>
                )}
                {!running &&
                  found &&
                  !listed.some((r) => r.text === found.text) && (
                    <YourOpenerFound
                      opener={found}
                      names={names}
                      onUse={onUse}
                    />
                  )}
                {!running && kept && (
                  <Typography sx={{ ...type.label, ...numSx }}>
                    {kept.counted
                      ? t('teamOpt.search.firstKept', {
                          defaultValue:
                            'First rotation: none of the {{played}} first rotations tried beats yours.',
                          played: kept.played.toLocaleString(),
                        })
                      : t('teamOpt.search.openerKept', {
                          defaultValue:
                            'Opener: none of the {{played}} openers tried beats yours.',
                          played: kept.played.toLocaleString(),
                        })}
                  </Typography>
                )}
              </>
            )}
          </Box>
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}

/** A search running (a dot that breathes), stopped by hand, or done */
function StatusIcon({
  running,
  ended,
}: {
  running: boolean
  ended?: 'converged' | 'time' | 'cancelled'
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
