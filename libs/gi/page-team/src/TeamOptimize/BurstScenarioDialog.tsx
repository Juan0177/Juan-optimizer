import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import type { BurstPlan } from '@genshin-optimizer/engine/optimizers/rotation'
import { burstSchedule } from '@genshin-optimizer/engine/optimizers/rotation'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import type { RunFailure } from '@genshin-optimizer/gi/rotation-search'
import { loggedFailure } from '@genshin-optimizer/gi/rotation-search'
import { useCounted } from '@genshin-optimizer/gi/usage'
import { Alert, Box, Typography, useMediaQuery, useTheme } from '@mui/material'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EnemyScopeContext } from '../Enemy/enemyScope'
import { useAllowedSets } from './allowedSets'
import { BurstOtherRotation } from './BurstOtherRotation'
import type { MainAction, PlanRole } from './BurstPlanCard'
import {
  BurstPlanAction,
  BurstPlanCard,
  compareText,
  roleTitle,
} from './BurstPlanCard'
import type { OpenWay } from './BurstPlanList'
import { BurstPlanList } from './BurstPlanList'
import { SHOWN_ROTATIONS } from './BurstSchedule'
import { BurstStatus, selectedText } from './BurstStatus'
import { BurstTable } from './BurstTable'
import { isReadyPlan } from './burstBoard'
import { everyOf, gainOf, gearRows, planBursts } from './burstPlanView'
import type { PlanBuilds } from './burstScenarioRun'
import { useFailureText } from './failureText'
import { formatGain, formatRateFull } from './format'
import { useRunFinish, useTitlePrefix } from './motion'
import { DialogHead } from './OptionTile'
import { YourRotation } from './RotationSearchDialog'
import { RunProblem } from './RunProblem'
import { hairline, numSx, type } from './ui'
import type { BurstScenarioInput, UsedBurstPlan } from './useBurstScenarios'
import { useBurstScenarios } from './useBurstScenarios'
import { useTeamOpt } from './useTeamOpt'

export interface BurstScenarioActions {
  /** Makes a plan the tab's own, with its builds, `onUsed` with what it changes on the page; false: it can't */
  onUse: (used: UsedBurstPlan, onUsed: () => void) => Promise<boolean>
}

const dpsText = (dps: number) => formatRateFull(dps, 1)

/** What a run asks for can't be had, whatever it plays */
const isOfSettings = ({ failure }: PlanBuilds) =>
  !!failure && failure.type !== 'unplayable' && failure.type !== 'broken'

type ScenarioDialogProps = BurstScenarioInput &
  BurstScenarioActions & { onClose: () => void }

/**
 * A tab's Burst scenarios: how often each member's Burst is used, the ways ticked (or all of them)
 * compared with builds of their own, and the best (or the one picked) offered to use with them
 */
export function BurstScenarioDialog(props: ScenarioDialogProps) {
  return (
    <EnemyScopeContext.Provider value={props.tab}>
      <ScenarioDialog {...props} />
    </EnemyScopeContext.Provider>
  )
}

function ScenarioDialog({ onClose, onUse, ...input }: ScenarioDialogProps) {
  const { t } = useTranslation('page_team')
  useCounted('burst-scenarios')
  const { tab, teamId, text, names, teamOpt } = input
  const isTeam = tab === 'team'
  const database = useDatabase()
  const [, setTeamOpt] = useTeamOpt(teamId)
  const allowedSets = useAllowedSets(teamId)
  const failureText = useFailureText()
  const theme = useTheme()
  const isWide = useMediaQuery(theme.breakpoints.up('sm'), { noSsr: true })
  const isSplit = useMediaQuery(theme.breakpoints.up('md'), { noSsr: true })
  const scenarios = useBurstScenarios(input)
  const {
    board,
    known,
    best,
    plan,
    isPicked,
    pick,
    asIsBuilds,
    now,
    run,
    running,
    ended,
    compared,
    progress,
    rest,
    selected,
    waiting,
    isSelecting,
    fightStart,
    opener,
    usedOf,
    builtOf,
    stop,
  } = scenarios
  const yourWords = useMemo(() => rotationWords(text, names), [text, names])

  const builds = builtOf(plan)
  const bursts = useMemo(
    () => planBursts(plan, board, names, builds),
    [plan, board, names, builds]
  )
  const schedule = useMemo(
    () =>
      burstSchedule(
        everyOf(bursts),
        names,
        fightStart,
        opener,
        SHOWN_ROTATIONS
      ),
    [bursts, names, fightStart, opener]
  )
  /** Everyone as they play, those of the table first */
  const inOrder = useMemo(() => {
    const members = board.rows.map((r) => r.member)
    const order = [...members, ...yourWords, ...names].map(
      (m) => m.characterKey
    )
    return [...new Set(order)].flatMap(
      (k) => names.find((m) => m.characterKey === k) ?? []
    )
  }, [board, yourWords, names])
  const gear = useMemo(
    () => gearRows(database, inOrder, builds, asIsBuilds),
    [database, inOrder, builds, asIsBuilds]
  )

  const isBest = compared && best?.plan.key === plan.key
  /** Every change of one Burst has builds */
  const isComplete = !running && !rest.singles
  const role = ((): PlanRole => {
    if (!isBest) return isPicked && plan.key ? 'picked' : 'yours'
    if (running) return plan.key ? 'bestSoFar' : 'yours'
    if (isComplete && plan.key) return 'best'
    // (one alone is the best of nothing)
    return known.filter(isReadyPlan).length > 1 ? 'bestOfThese' : 'yours'
  })()
  const isFinding =
    running &&
    !builds &&
    (!plan.key || [...now, ...waiting].some((own) => own.key === plan.key))
  const used = builds && usedOf({ plan, builds })
  useTitlePrefix(
    running ? `⏳ ${progress.found + progress.combined}` : undefined
  )
  useRunFinish(running, run?.end)

  const [isUsing, setUsing] = useState(false)
  /** The last one picked could not be used */
  const [notUsed, setNotUsed] = useState<{ failure?: RunFailure }>()
  const isShown = useRef(true)
  useEffect(() => {
    isShown.current = true
    return () => {
      isShown.current = false
    }
  }, [])
  const usePlan = async () => {
    if (!used || isUsing) return
    if (running) stop()
    setNotUsed(undefined)
    setUsing(true)
    let isUsed = false
    let failure: RunFailure | undefined
    try {
      isUsed = await onUse(used, () => {
        if (isShown.current) onClose()
      })
    } catch (error) {
      failure = loggedFailure(error)
    }
    if (isUsed || !isShown.current) return
    setUsing(false)
    setNotUsed({ failure })
  }

  /** What stops the rotation as it is, other than its Energy, or every way of it */
  const problem = asIsBuilds?.short
    ? running || best
      ? undefined
      : known.find(({ builds }) => !builds.short && isOfSettings(builds))
          ?.builds.failure
    : asIsBuilds?.failure
  /** The last comparison didn't get to all it was for: it was stopped, or something stops it */
  const isUnfinished =
    !!run &&
    !running &&
    !selected.length &&
    (run.isAll ? !isComplete : waiting.length > 0)
  /** The ways ticked, else the one looked at */
  const ways = Math.max(1, selected.length)
  const compareTicked: MainAction = {
    label: compareText(t, ways),
    onClick: scenarios.compare,
  }
  const compareAll: MainAction = {
    label: t('teamOpt.bursts.compareAll', 'Compare all ways'),
    onClick: scenarios.compareAll,
  }
  const goOn: MainAction = {
    label:
      ended === 'stopped'
        ? t('teamOpt.bursts.continue', 'Continue')
        : run?.isAll
          ? compareAll.label
          : compareText(t, waiting.length),
    onClick: scenarios.resume,
  }
  const main = ((): MainAction | undefined => {
    const label = plan.key
      ? t('teamOpt.bursts.use', 'Use with builds')
      : t('teamOpt.bursts.useBuilds', 'Use these builds')
    if (isUsing) return { label, state: 'busy' }
    if (isSelecting) return compareTicked
    if (used) return { label, onClick: usePlan }
    if (isFinding) return { label, state: 'off' }
    if (plan.key) return builds ? undefined : compareTicked
    // (its builds are the tab's: those found here are `used`)
    if (builds && !builds.short && !problem && (compared || running))
      return { label: t('teamOpt.search.inUse', 'In use'), state: 'done' }
    if (running) return undefined
    if (isUnfinished) return goOn
    return builds?.short && compared && !problem ? undefined : compareAll
  })()
  /** What else can be done, beside what the comparison did */
  const lineAction = ((): MainAction | undefined => {
    if (running)
      return { label: t('teamOpt.bursts.stop', 'Stop'), onClick: stop }
    if (problem) return undefined
    if (selected.length)
      return main === compareTicked ? undefined : compareTicked
    if (isUnfinished && main !== goOn && ended === 'stopped') return goOn
    if (main === compareAll || (main === goOn && run?.isAll)) return undefined
    if (!isComplete) return compareAll
    return rest.combinations
      ? {
          label: t('teamOpt.bursts.compareMore', 'More combinations'),
          onClick: scenarios.compareMore,
        }
      : undefined
  })()
  const onLineAction = () => {
    // (a click meant for Stop, as the comparison just ended, starts nothing)
    if (running || Date.now() - (run?.end ?? 0) > 600) lineAction?.onClick?.()
  }
  const gain = plan.key ? gainOf(builds, asIsBuilds) : undefined
  /** The ways without builds yet: those asked for, then those ticked */
  const openWays = useMemo(() => {
    const listed = new Set(known.map((own) => own.plan.key))
    const going = new Set(now.map((own) => own.key))
    const rows = (plans: readonly BurstPlan[], state: OpenWay['state']) =>
      plans.flatMap((own): OpenWay[] =>
        listed.has(own.key) ? [] : [{ plan: own, state }]
      )
    return [
      ...rows(
        waiting.filter((own) => going.has(own.key)),
        'finding'
      ),
      // (what a stopped comparison left is not what the ticks compare)
      ...(running || !selected.length
        ? rows(
            waiting.filter((own) => !going.has(own.key)),
            running ? 'next' : 'stopped'
          )
        : []),
      ...rows(selected, 'selected'),
    ]
  }, [known, now, waiting, selected, running])
  const isListed = !problem && (compared || openWays.length > 0)

  /**
   * What a problem's button changes comes back as the tab's settings, and the problem is gone with
   * the old ones: goes on with the new ones then, unless the problem's panel did
   */
  const again = useRef<() => void>()
  useEffect(() => {
    again.current?.()
    again.current = undefined
  }, [teamOpt])
  const retry = () => {
    again.current = undefined
    scenarios.resume()
  }

  const mainButton = main && <BurstPlanAction {...main} isWide={isSplit} />
  const yours = (
    <YourRotation
      words={yourWords}
      opener={opener?.text ?? ''}
      names={names}
      shown={asIsBuilds?.shown}
      format={dpsText}
    />
  )
  const pad = { px: { xs: 1.5, sm: 2.5 } } as const
  return (
    <ModalWrapper
      open
      // (a click beside it doesn't close it: Escape and its close button do)
      onClose={(_, reason) => reason !== 'backdropClick' && onClose()}
      containerProps={{
        maxWidth: false,
        sx: { p: { xs: 1 }, maxWidth: 1080 },
      }}
      aria-label={t('teamOpt.bursts.title', 'Burst scenarios')}
    >
      <CardThemed
        sx={{
          display: 'flex',
          flexDirection: 'column',
          maxHeight: 'calc(100dvh - 16px)',
          '& > :first-of-type': { flexShrink: 0 },
        }}
      >
        <DialogHead
          title={t('teamOpt.bursts.title', 'Burst scenarios')}
          info={t(
            'teamOpt.bursts.how',
            'Tick how often each Burst is used, and only those ways are compared. Ticks of several characters go together. Several ticks of one character make several ways, and Now can be ticked too. Compare all ways tries every Burst every rotation, every 2nd, every 3rd and never, then the combinations that may beat them. Every way gets builds of its own with the Energy Recharge it needs, and once you use it, the tab shows the same DPS. In the table, each percentage is that one change alone, against your rotation.'
          )}
          onClose={onClose}
        />
        {isSplit && yours}
        <Box
          sx={{
            flex: { xs: '0 1 auto', md: '0 1 700px' },
            minHeight: 0,
            display: { xs: 'flex', md: 'grid' },
            flexDirection: 'column',
            gridTemplateColumns: { md: 'minmax(0, 1fr) 384px' },
            gridTemplateRows: { md: 'minmax(0, 1fr)' },
            overflowX: 'hidden',
            overflowY: { xs: 'auto', md: 'hidden' },
            '& > *': { flexShrink: 0 },
          }}
        >
          {!isSplit && yours}
          <Box
            sx={{
              // (a phone: the plan's card between the table and the list)
              display: { xs: 'contents', md: 'flex' },
              flexDirection: 'column',
              minWidth: 0,
              overflowY: 'auto',
              '& > *': { flexShrink: 0 },
            }}
          >
            <Box sx={{ ...pad, pt: 1.75, pb: 1.5, order: 1 }}>
              <BurstTable
                board={board}
                ticks={scenarios.ticks}
                waiting={waiting}
                asIs={asIsBuilds}
                now={now}
                text={text}
                names={names}
                standIns={scenarios.standIns}
                isWide={isWide}
                disabled={isUsing}
                builtOf={builtOf}
                quickEr={scenarios.quickEr}
                onTick={scenarios.tick}
                onInstead={scenarios.setInstead}
              />
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr)',
                  gap: 1,
                  '&:not(:empty)': { mt: 1 },
                }}
              >
                {scenarios.manualEr && (
                  <Typography
                    sx={{
                      fontSize: 12.5,
                      lineHeight: 1.45,
                      color: 'text.secondary',
                    }}
                  >
                    {t(
                      'teamOpt.bursts.manualEr',
                      'Energy Recharge is set to Manual. Each way here gets the ER it needs, and using one switches this tab to Automatic.'
                    )}
                  </Typography>
                )}
                {notUsed && (
                  <Alert
                    severity={notUsed.failure ? 'error' : 'warning'}
                    onClose={() => setNotUsed(undefined)}
                  >
                    {notUsed.failure
                      ? failureText(notUsed.failure)
                      : t(
                          'teamOpt.bursts.notUsed',
                          'With the gear and settings your team has now, nothing in that rotation can be played, so yours is still in use.'
                        )}
                  </Alert>
                )}
                {(running || !problem) && (
                  <BurstStatus
                    run={run}
                    running={running}
                    now={now}
                    ended={ended}
                    progress={progress}
                    compared={known.filter((own) => own.plan.key).length}
                    isYoursFound={!!asIsBuilds}
                    selected={selected.length}
                    names={names}
                    isWide={isWide}
                    action={
                      isUsing || !lineAction
                        ? undefined
                        : { label: lineAction.label, onClick: onLineAction }
                    }
                    onClear={scenarios.clearTicks}
                  />
                )}
                {problem && !running && (
                  <RunProblem
                    failure={problem}
                    teamData={undefined}
                    teamOpt={teamOpt}
                    setTeamOpt={(change) => {
                      again.current = scenarios.resume
                      setTeamOpt(change)
                    }}
                    automaticEr
                    allowedSets={allowedSets}
                    teamId={teamId}
                    onRetry={retry}
                  />
                )}
              </Box>
            </Box>
            <Box sx={{ ...pad, pb: 2, order: 3 }}>
              <BurstOtherRotation
                title={
                  problem
                    ? undefined
                    : compared
                      ? isTeam
                        ? t(
                            'teamOpt.bursts.rankedTeam',
                            'Best first, each with its own builds'
                          )
                        : t(
                            'teamOpt.bursts.rankedKqm',
                            'Best first, each with its own KQM builds'
                          )
                      : openWays.length
                        ? t('teamOpt.bursts.waysToCompare', 'Ways to compare')
                        : t(
                            'teamOpt.bursts.listedHere',
                            'The ways you compare are listed here'
                          )
                }
                from={plan.text}
                names={names}
                disabled={isUsing}
                onAdd={scenarios.addOther}
              />
              {isListed && (
                <BurstPlanList
                  known={known}
                  open={openWays}
                  asIs={asIsBuilds}
                  shown={plan.key}
                  names={names}
                  isWide={isWide}
                  running={running}
                  disabled={isUsing}
                  onPick={pick}
                  onRemove={scenarios.removeOther}
                  onLeaveOut={
                    running && run?.isAll ? undefined : scenarios.leaveOut
                  }
                />
              )}
            </Box>
          </Box>
          <Box
            sx={{
              order: 2,
              minWidth: 0,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              borderTop: { xs: hairline, md: 'none' },
              borderBottom: { xs: hairline, md: 'none' },
              borderLeft: { md: hairline },
              mb: { xs: 1.5, md: 0 },
            }}
          >
            <Box
              sx={{
                ...pad,
                flex: { md: '1 1 0' },
                minHeight: 0,
                pt: 1.75,
                pb: 2,
                overflowY: { md: 'auto' },
              }}
            >
              <BurstPlanCard
                plan={plan}
                role={role}
                builds={builds}
                asIs={asIsBuilds}
                bursts={bursts}
                schedule={schedule}
                gear={gear}
                quickEr={scenarios.quickEr(plan)}
                isFinding={isFinding}
                yourWords={yourWords}
                names={inOrder}
                onBest={
                  isPicked && compared && best && best.plan.key !== plan.key
                    ? () => pick(undefined)
                    : undefined
                }
              />
            </Box>
            {isSplit && (
              <Box
                sx={{
                  ...pad,
                  py: 1.5,
                  minHeight: 64,
                  display: 'flex',
                  gap: 1,
                  borderTop: hairline,
                }}
              >
                {mainButton}
              </Box>
            )}
          </Box>
        </Box>
        {!isSplit && (
          <Box
            sx={{
              ...pad,
              pt: 1,
              pb: 'max(8px, env(safe-area-inset-bottom))',
              minHeight: 58,
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              borderTop: hairline,
            }}
          >
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography noWrap sx={{ ...type.label, fontSize: 12 }}>
                {main === compareTicked && ways > 1
                  ? selectedText(t, ways)
                  : roleTitle(t, role)}
              </Typography>
              {builds?.shown && !builds.short && (
                <Typography
                  noWrap
                  sx={{ ...numSx, fontSize: 14, fontWeight: 650 }}
                >
                  {dpsText(builds.shown.dps)} DPS
                  {gain !== undefined && (
                    <Box
                      component="span"
                      sx={{
                        ml: 0.75,
                        color: gain >= 5e-4 ? 'success.main' : 'text.secondary',
                      }}
                    >
                      {formatGain(gain)}
                    </Box>
                  )}
                </Typography>
              )}
            </Box>
            {mainButton}
          </Box>
        )}
      </CardThemed>
    </ModalWrapper>
  )
}
