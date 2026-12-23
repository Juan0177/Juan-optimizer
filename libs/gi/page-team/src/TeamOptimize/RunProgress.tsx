import type { TeamOptStep } from '@genshin-optimizer/engine/optimizers/team'
import { createLiveProgress } from '@genshin-optimizer/engine/optimizers/team'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { CharacterName } from '@genshin-optimizer/gi/ui'
import { Box, Typography, useMediaQuery, useTheme } from '@mui/material'
import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { changedMembers } from './apply'
import {
  defaultRotationTime,
  formatGain,
  formatRateFull,
  stageNames,
} from './format'
import {
  AnimatedNumber,
  DrawnCheck,
  Elapsed,
  ease,
  ProgressBeam,
  reducedMotion,
  useTitlePrefix,
} from './motion'
import {
  RunGlow,
  RunMembers,
  type RunMemberView,
  useElementColor,
} from './RunMembers'
import { numSx, type } from './ui'
import type { TeamOptRunState, TeamOptStatus } from './useTeamOptRun'

/** How often the run's status, updated in place, is read (ms) */
const POLL_MS = 100
/** Whose turn it is stays up this long (ms): most turns take less than it takes to read them */
const READ_MS = 400
/** A turn this long (ms) says more: the weapon it is at, how fast it goes through builds */
const LONG_TURN_MS = 1200

const compactRate = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
})

const turnOf = (step: TeamOptStep | undefined) =>
  step && `${step.stage}:${step.characterKey}`

/** The run in progress as its bar shows it, read again every `POLL_MS` */
function useRunView(startTime: number | undefined, status: TeamOptStatus) {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (startTime === undefined) return undefined
    const timer = setInterval(() => setTick((n) => n + 1), POLL_MS)
    return () => clearInterval(timer)
  }, [startTime])
  const kept = useRef<{
    startTime: number
    progressAt: ReturnType<typeof createLiveProgress>
    step?: TeamOptStep
    since: number
  }>()
  if (startTime === undefined) return undefined
  if (kept.current?.startTime !== startTime)
    kept.current = {
      startTime,
      progressAt: createLiveProgress(startTime),
      since: startTime,
    }
  const run = kept.current
  const now = performance.now()
  const { step } = status
  const next = turnOf(step) !== turnOf(run.step)
  if (step && (!next || now - run.since >= READ_MS)) {
    run.step = step
    if (next) run.since = now
  }
  const progress = run.progressAt(status, now)
  return {
    step: run.step,
    long: now - run.since >= LONG_TURN_MS,
    percent: Math.round(progress * 100),
    progress,
    best: step?.best,
  }
}

/** The result a run just ended with: its damage per second, and whether it changes any build */
function useFound(
  teamId: string,
  state: TeamOptRunState,
  finished: boolean
):
  | { rate: number; gain: number; searched: boolean; changed: boolean }
  | undefined {
  const database = useDatabase()
  // (as it was when found: equipping it does not make it the team's builds all along)
  const kept = useRef<{ savedAt?: number; changed: boolean }>({
    changed: false,
  })
  if (!finished || state.type !== 'done') return undefined
  const { result, savedAt, teamOpt } = state
  if (kept.current.savedAt !== savedAt)
    kept.current = {
      savedAt,
      changed: changedMembers(database, teamId, result).length > 0,
    }
  const time =
    result.rotationTime ?? teamOpt.rotationTime ?? defaultRotationTime
  const rate = result.after.total / (time || 1)
  const before =
    result.before.total / ((result.beforeRotationTime ?? time) || 1)
  return {
    rate,
    gain: before > 0 ? rate / before - 1 : 0,
    searched: result.optimized.length > 0,
    changed: kept.current.changed,
  }
}

/**
 * Team optimize in the run bar. While it runs: what it is doing and for whom, the best team so far,
 * and one line filling from the run's start to its end. Then, for a moment, what it found.
 */
export function TeamRunLine({
  teamId,
  state,
  status,
  finished,
  members,
  optimizable,
  poolSize,
  blocked,
  children,
}: {
  teamId: string
  state: TeamOptRunState
  status: TeamOptStatus
  /** Its run just ended with the result shown */
  finished: boolean
  members: TeamOptMember[]
  optimizable: TeamOptMember[]
  /** How many artifacts it chooses from */
  poolSize: number
  /** It can't run: no members beside the reason (`children`) */
  blocked: boolean
  /** What the bar says when nothing runs */
  children: ReactNode
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  // (shorter labels on a phone: the figures stay whole)
  const narrow = useMediaQuery(useTheme().breakpoints.down('sm'))
  const running = state.type === 'running' ? state : undefined
  const run = useRunView(running?.startTime, status)
  const found = useFound(teamId, state, finished)
  const step = run?.step
  const color = useElementColor(step?.characterKey)
  const calculating = !!running?.evaluateOnly
  useTitlePrefix(run && (calculating ? '⏳' : `⏳ ${run.percent}%`))

  const viewOf = (characterKey: CharacterKey): RunMemberView => {
    const turn = step?.characterKey === characterKey
    if (!optimizable.some((m) => m.characterKey === characterKey))
      return { characterKey, state: 'off' }
    if (found?.searched) return { characterKey, state: 'done' }
    if (!run || calculating) return { characterKey, state: 'found' }
    const done = !!step?.done.includes(characterKey)
    return {
      characterKey,
      turn,
      // (its first build, until everyone has one; a check once its last one is confirmed)
      state:
        !step || (step.stage === 'find' && !done && !turn)
          ? 'pending'
          : step.stage === 'check' && done
            ? 'done'
            : 'found',
    }
  }

  const title = calculating
    ? t('teamOpt.run.calculating', 'Calculating DPS')
    : step
      ? t(`teamOpt.run.stage.${step.stage}`, stageNames[step.stage])
      : run
        ? t('teamOpt.run.ready', 'Getting ready')
        : !found
          ? undefined
          : !found.searched
            ? t('teamOpt.run.calculated', 'DPS calculated')
            : found.changed
              ? t('teamOpt.run.found', 'Best builds found')
              : t('teamOpt.result.noChangeShort', 'Already the best')
  const best = run?.best && {
    rate: run.best.total / (run.best.rotationTime ?? defaultRotationTime),
    gain: run.best.gain,
  }
  const dps = found ?? best
  const rate = run?.long ? status.testedPerSecond : 0
  return (
    <>
      {run && <RunGlow color={color} />}
      {!blocked && (
        <Box sx={{ display: { xs: 'none', sm: 'flex' } }}>
          <RunMembers members={members.map((m) => viewOf(m.characterKey))} />
        </Box>
      )}
      {(step || found) && (
        <Box sx={{ display: { xs: 'flex', sm: 'none' }, flexShrink: 0 }}>
          {step ? (
            <RunMembers
              members={[{ characterKey: step.characterKey, state: 'current' }]}
              size={24}
            />
          ) : (
            <DrawnCheck size={24} />
          )}
        </Box>
      )}
      {title === undefined ? (
        children
      ) : (
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography noWrap sx={{ ...type.body, ...numSx, lineHeight: 1.45 }}>
            <Box component="span" role="status" sx={{ fontWeight: 600 }}>
              <Box
                component="span"
                key={title}
                sx={{
                  display: 'inline-block',
                  '@keyframes runTitleIn': {
                    from: { opacity: 0, transform: 'translateY(5px)' },
                    to: { opacity: 1, transform: 'none' },
                  },
                  animation: `runTitleIn .3s ${ease.silk}`,
                  [reducedMotion]: { animation: 'none' },
                }}
              >
                {title}
              </Box>
            </Box>
            {step && (
              <Box
                component="span"
                sx={{ display: { xs: 'none', sm: 'inline' } }}
              >
                {' · '}
                <CharacterName
                  characterKey={step.characterKey}
                  gender={gender}
                />
                {run?.long &&
                  !!step.weapon &&
                  ` · ${t('teamOpt.run.weapon', {
                    defaultValue: 'weapon {{weapon}}/{{weapons}}',
                    weapon: step.weapon,
                    weapons: step.weapons,
                  })}`}
              </Box>
            )}
          </Typography>
          {dps ? (
            <Typography
              component="div"
              sx={{
                ...type.label,
                ...numSx,
                lineHeight: 1.45,
                display: 'flex',
                whiteSpace: 'nowrap',
              }}
            >
              <Box
                component="span"
                sx={{ mr: 0.5, color: 'text.primary', fontWeight: 650 }}
              >
                <AnimatedNumber
                  value={dps.rate}
                  duration={500}
                  format={(v) => formatRateFull(v, undefined)}
                />
              </Box>
              <Box
                component="span"
                sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
              >
                {narrow
                  ? t('teamOpt.header.dps', 'DPS')
                  : found
                    ? t('teamOpt.result.dps', 'Team DPS')
                    : t('teamOpt.run.soFar', 'DPS so far')}
              </Box>
              {dps.gain > 0.0005 && (
                <Box
                  component="span"
                  sx={{ ml: 0.75, color: 'success.light', fontWeight: 650 }}
                >
                  {formatGain(dps.gain)}
                </Box>
              )}
            </Typography>
          ) : (
            run &&
            !calculating && (
              <Typography
                noWrap
                sx={{ ...type.label, ...numSx, lineHeight: 1.45 }}
              >
                {narrow
                  ? t('teamOpt.pool.found', {
                      defaultValue: '{{count}} artifacts',
                      count: poolSize,
                    })
                  : t('teamOpt.pool.count', {
                      defaultValue: '{{count}} artifacts to choose from',
                      count: poolSize,
                    })}
              </Typography>
            )
          )}
        </Box>
      )}
      {run && running && (
        <Box
          sx={{
            flexShrink: 0,
            pl: { xs: 0, sm: 1 },
            textAlign: 'end',
            whiteSpace: 'nowrap',
          }}
        >
          {!calculating && (
            <Typography
              sx={{
                ...type.body,
                ...numSx,
                fontWeight: 600,
                lineHeight: 1.45,
              }}
            >
              <AnimatedNumber
                value={run.percent}
                duration={250}
                reserve="end"
                format={(v) => `${Math.round(v)}%`}
              />
            </Typography>
          )}
          <Typography sx={{ ...type.label, ...numSx, lineHeight: 1.45 }}>
            {rate > 0 && (
              <Box
                component="span"
                sx={{ display: { xs: 'none', md: 'inline' } }}
              >
                <AnimatedNumber
                  value={rate}
                  duration={280}
                  reserve="end"
                  format={(v) =>
                    t('teamOpt.run.buildsPerSecond', {
                      defaultValue: '{{rate}} builds/s',
                      rate: compactRate.format(v),
                    })
                  }
                />
                {' · '}
              </Box>
            )}
            <Elapsed
              startTime={running.startTime}
              format={(seconds) =>
                t('teamOpt.run.elapsed', {
                  defaultValue: '{{seconds}} s',
                  seconds,
                })
              }
            />
          </Typography>
        </Box>
      )}
      {run && (
        <ProgressBeam
          value={calculating ? undefined : run.progress}
          color={color}
        />
      )}
    </>
  )
}
