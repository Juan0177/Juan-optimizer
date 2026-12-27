import type { BurstPlan } from '@genshin-optimizer/engine/optimizers/rotation'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { giTokens } from '@genshin-optimizer/gi/theme'
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded'
import PauseCircleOutlineRoundedIcon from '@mui/icons-material/PauseCircleOutlineRounded'
import { alpha, Box, Button } from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import type { TFunction } from 'i18next'
import { useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { isOther } from './burstBoard'
import { cadenceText, changedBursts, planText } from './burstPlanView'
import { MOST_COMBINATIONS } from './burstScenarioRun'
import { MemberAvatar } from './MemberAvatar'
import { ease, prefersReducedMotion, reducedMotion } from './motion'
import { cutSx } from './RotationSearchRows'
import { Clock } from './RotationSearchStatus'
import { numSx, tokens, type } from './ui'
import type {
  BurstsEnded,
  BurstsRun,
  useBurstScenarios,
} from './useBurstScenarios'

type Progress = ReturnType<typeof useBurstScenarios>['progress']

/** How many ways are ticked to be compared */
export const selectedText = (t: TFunction, count: number): string =>
  t('teamOpt.bursts.selectedCount', {
    defaultValue_one: '{{count}} way selected',
    defaultValue_other: '{{count}} ways selected',
    count,
  })

/** What a comparison is doing, or what it did */
export function burstStatusText(
  t: TFunction,
  {
    running,
    now,
    ended,
    compared,
    isYoursFound,
    selected = 0,
    isInSingles,
    names,
  }: {
    running: boolean
    /** The plans builds are being found for */
    now: readonly BurstPlan[]
    ended?: BurstsEnded
    /** Ways that have builds, beside the rotation as it is; undefined: nothing was compared yet */
    compared?: number
    /** The rotation as it is has builds */
    isYoursFound?: boolean
    /** Ways ticked to be compared */
    selected?: number
    /** Some of what it goes for has no builds yet */
    isInSingles?: boolean
    names: readonly RotationMember[]
  }
): string {
  if (running) {
    if (!now.length)
      return isInSingles
        ? t('teamOpt.bursts.tryingEach', 'Trying each way…')
        : t('teamOpt.bursts.lookingAt', 'Trying combinations…')
    if (now.some((plan) => !plan.key))
      return t(
        'teamOpt.bursts.buildsForYours',
        'Finding your rotation’s builds'
      )
    return t('teamOpt.bursts.buildsFor', {
      defaultValue: 'Finding builds: {{plan}}',
      plan: now.map((plan) => planText(t, plan, names)).join(' · '),
    })
  }
  if (selected) return selectedText(t, selected)
  if (compared === undefined)
    return t(
      'teamOpt.bursts.tickWays',
      'Tick the ways to compare, or compare them all'
    )
  const count = compared
    ? t('teamOpt.bursts.comparedCount', {
        defaultValue_one: '{{count}} way compared',
        defaultValue_other: '{{count}} ways compared',
        count: compared,
      })
    : isYoursFound &&
      t('teamOpt.bursts.yoursFound', 'Builds found for your rotation')
  if (!count) return t('teamOpt.bursts.stoppedEarly', 'Stopped')
  return ended === 'stopped'
    ? `${count} · ${t('teamOpt.search.stopped', 'stopped')}`
    : count
}

/** Builds there were when a comparison began, and how many more it may find */
export interface BurstsBegan {
  start: number
  known: number
  open: number
}

/** The builds a comparison may find: those it goes for, then the best few combinations */
export const openPlans = ({ ways, found, left }: Progress) =>
  ways - found + Math.min(MOST_COMBINATIONS, left)

/** How far it is, and how far it will be with the `going` builds being found (0 to 1) */
export function burstShare(
  { found, combined }: Pick<Progress, 'found' | 'combined'>,
  { known, open }: BurstsBegan,
  going = 1
): { done: number; share: number; next: number } {
  const done = Math.max(0, found + combined - known)
  // (never the end before it ends)
  const of = Math.max(open, done + going, 1)
  return { done, share: done / of, next: (done + going) / of }
}

/**
 * The plans builds are being found for: the faces of those whose Bursts they change, with how often
 * where there is room for that
 */
function PlansNow({
  plans,
  names,
  isWide,
}: {
  plans: readonly BurstPlan[]
  names: readonly RotationMember[]
  isWide: boolean
}) {
  const { t } = useTranslation('page_team')
  const changes = plans.map((plan) => ({
    key: plan.key,
    bursts: changedBursts(plan, names),
    other: isOther(plan) ? planText(t, plan, names) : undefined,
  }))
  const faces = new Set(
    changes.flatMap(({ bursts }) => bursts.map((b) => b.characterKey))
  )
  const row = { display: 'inline-flex', alignItems: 'center' } as const
  return (
    <Box
      component="span"
      aria-hidden
      sx={{
        ...row,
        // (all the room there is: only what reaches its end fades out)
        flex: '1 1 0',
        minWidth: 0,
        overflow: 'hidden',
        columnGap: isWide ? 1.5 : 0.25,
        ...(isWide && cutSx),
      }}
    >
      {!isWide &&
        [...faces].map((k) => (
          <MemberAvatar key={k} characterKey={k} size={18} />
        ))}
      {changes.map(({ key, bursts, other }) =>
        isWide || other ? (
          <Box
            key={key}
            component="span"
            sx={{
              ...row,
              columnGap: 0.5,
              fontSize: 13,
              fontWeight: 500,
              color: 'text.secondary',
            }}
          >
            {other ??
              bursts.map(({ characterKey, every }) => (
                <Box
                  key={characterKey}
                  component="span"
                  sx={{ ...row, columnGap: 0.5 }}
                >
                  <MemberAvatar characterKey={characterKey} size={20} />
                  {cadenceText(t, every)}
                </Box>
              ))}
          </Box>
        ) : null
      )}
    </Box>
  )
}

/** A button of the line */
function LineButton({
  label,
  onClick,
}: {
  label: string
  onClick: () => void
}) {
  return (
    <Button
      size="small"
      color="inherit"
      onClick={onClick}
      sx={{
        flexShrink: 0,
        fontSize: 12.5,
        whiteSpace: 'nowrap',
        color: 'text.secondary',
        '&:hover': { color: 'text.primary' },
      }}
    >
      {label}
    </Button>
  )
}

/** A comparison's line: what it does, how far it is, how long it took, and what can be done now */
export function BurstStatus({
  run,
  running,
  now,
  ended,
  progress,
  compared,
  isYoursFound,
  selected,
  names,
  isWide,
  action,
  onClear,
}: {
  run?: BurstsRun
  running: boolean
  now: readonly BurstPlan[]
  ended?: BurstsEnded
  progress: Progress
  /** The ways that have builds, all of them, beside the rotation as it is */
  compared: number
  /** …and whether that has any */
  isYoursFound: boolean
  /** Ways ticked to be compared */
  selected: number
  names: readonly RotationMember[]
  isWide: boolean
  /** At its end: stop, go on */
  action?: { label: string; onClick: () => void }
  /** Takes every tick out */
  onClear: () => void
}) {
  const { t } = useTranslation('page_team')
  const began = useRef<BurstsBegan & Pick<BurstsRun, 'isAll' | 'asked'>>()
  if (
    run &&
    (began.current?.start !== run.start || began.current.asked !== run.asked)
  ) {
    const { start, isAll, asked } = run
    const before = began.current
    const has = progress.found + progress.combined
    // (more was asked for since: what it found until then still counts)
    const goesOn = before?.start === start && before.isAll === isAll
    const known = goesOn ? before.known : has
    began.current = {
      start,
      isAll,
      asked,
      known,
      open: has - known + openPlans(progress),
    }
  }
  const isNew = !run && !compared
  const isSelecting = !running && selected > 0
  const going = Math.max(1, now.length)
  const { done, share, next } = burstShare(
    progress,
    began.current ?? { start: 0, known: 0, open: 1 },
    going
  )
  const isInSingles = running && progress.found < progress.ways
  const text = burstStatusText(t, {
    running,
    now,
    ended,
    compared: isNew ? undefined : compared,
    isYoursFound,
    selected,
    names,
    isInSingles,
  })
  // (the rotation as it is counts for none of them)
  const total = progress.ways - 1
  const count = progress.found - 1
  const hasFaces = running && !!now.length && now.every((plan) => plan.key)
  return (
    <Box>
      <Box
        sx={{
          ...numSx,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          minHeight: 32,
        }}
      >
        {running ? (
          <Box
            component="span"
            sx={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              flexShrink: 0,
              bgcolor: 'success.main',
              animation: 'burstPulse 1.4s ease-in-out infinite',
              '@keyframes burstPulse': {
                '0%, 100%': { opacity: 1 },
                '50%': { opacity: 0.35 },
              },
              [reducedMotion]: { animation: 'none' },
            }}
          />
        ) : isNew || isSelecting ? null : ended === 'stopped' ? (
          <PauseCircleOutlineRoundedIcon
            sx={{ fontSize: 16, color: 'text.secondary' }}
          />
        ) : (
          <CheckCircleRoundedIcon
            sx={{ fontSize: 16, color: 'success.main' }}
          />
        )}
        <Box
          component="span"
          sx={{
            flexGrow: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            columnGap: 1,
            fontSize: 13.5,
            fontWeight: 600,
            lineHeight: 1.35,
            // (what it does changes every few seconds: never a second line)
            whiteSpace: 'nowrap',
            ...(isNew && !isSelecting && { color: 'text.secondary' }),
          }}
        >
          <Box
            component="span"
            role="status"
            sx={
              hasFaces
                ? visuallyHidden
                : { overflow: 'hidden', textOverflow: 'ellipsis' }
            }
          >
            {text}
          </Box>
          {hasFaces && (
            <>
              <span aria-hidden>
                {t('teamOpt.bursts.findingBuilds', 'Finding builds')}
              </span>
              <PlansNow plans={now} names={names} isWide={isWide} />
            </>
          )}
        </Box>
        <Box
          component="span"
          sx={{
            ...type.label,
            display: 'inline-flex',
            columnGap: 1,
            whiteSpace: 'nowrap',
          }}
        >
          {isInSingles && count > 0 && (
            <span>
              {t('teamOpt.bursts.nOf', {
                defaultValue: '{{n}} of {{total}}',
                n: count,
                total,
              })}
            </span>
          )}
          {run && !isSelecting && <Clock run={run} running={running} />}
        </Box>
        {isSelecting && (
          <LineButton
            label={t('teamOpt.bursts.clearTicks', 'Clear')}
            onClick={onClear}
          />
        )}
        {action && <LineButton {...action} />}
      </Box>
      <Box sx={{ mt: 0.5, height: 3 }}>
        {run && (
          <ShareBar
            key={run.start}
            start={run.start}
            done={done}
            going={going}
            share={share}
            next={next}
            running={running}
            isStopped={ended === 'stopped'}
          />
        )}
      </Box>
    </Box>
  )
}

/** How long one plan's builds are taken to take before any were found (s) */
const FIRST_GUESS = 6

/** How long the `going` builds being found are taken to take: as long as those before them (s) */
export const secondsLeft = (elapsed: number, done: number, going: number) =>
  (done ? elapsed / done : FIRST_GUESS) * going

const scaleOf = (el: HTMLElement) => {
  const own = /matrix\(([^,]+)/.exec(getComputedStyle(el).transform)?.[1]
  return own === undefined ? 0 : Number(own)
}

/**
 * How far it is (0 to 1), creeping on towards where the builds being found take it (`next`): it
 * never goes back, and is full only at the end
 */
function ShareBar({
  start,
  done,
  going,
  share,
  next,
  running,
  isStopped,
}: {
  /** When it began (ms) */
  start: number
  /** Builds found since, and being found */
  done: number
  going: number
  share: number
  next: number
  running: boolean
  isStopped: boolean
}) {
  const bar = useRef<HTMLDivElement>(null)
  const at = useRef(0)
  useLayoutEffect(() => {
    const el = bar.current
    if (!el) return undefined
    const from = at.current
    const to = running ? Math.max(from, share) : isStopped ? from : 1
    el.style.transform = `scaleX(${to})`
    if (prefersReducedMotion() || typeof el.animate !== 'function') {
      at.current = to
      return undefined
    }
    if (!running) {
      el.animate(
        [{ transform: `scaleX(${from})` }, { transform: `scaleX(${to})` }],
        {
          duration: 280,
          easing: ease.silk,
        }
      )
      return undefined
    }
    const seconds = secondsLeft((Date.now() - start) / 1000, done, going)
    const duration = Math.max(1, seconds * 1.6) * 1000
    const creep = el.animate(
      [
        { transform: `scaleX(${from})`, easing: ease.silk },
        {
          transform: `scaleX(${to})`,
          offset: Math.min(0.5, 320 / duration),
          easing: 'cubic-bezier(.2,.6,.4,1)',
        },
        { transform: `scaleX(${to + (Math.max(to, next) - to) * 0.92})` },
      ],
      { duration, fill: 'forwards' }
    )
    return () => {
      at.current = scaleOf(el)
      creep.cancel()
    }
  }, [start, done, going, share, next, running, isStopped])
  return (
    <Box
      aria-hidden
      style={{ opacity: running ? 1 : 0 }}
      sx={{
        height: 3,
        borderRadius: 999,
        overflow: 'hidden',
        bgcolor: alpha(giTokens.parchment, 0.08),
        // (it fills up, then goes)
        transition: 'opacity .35s ease-out .35s',
        [reducedMotion]: { transition: 'none' },
      }}
    >
      <Box
        ref={bar}
        sx={{
          height: '100%',
          borderRadius: 999,
          bgcolor: tokens.gold,
          transformOrigin: 'left',
          willChange: 'transform',
        }}
      />
    </Box>
  )
}
