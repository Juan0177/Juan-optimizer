import type { TeamOptStep } from '@genshin-optimizer/engine/optimizers/team'
import { createLiveProgress } from '@genshin-optimizer/engine/optimizers/team'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { changedMembers } from './apply'
import { defaultRotationTime, stageNames } from './format'
import { artifactsToLevel, isWornToLevel } from './leveling'
import { AnimatedNumber, ProgressBeam, useTitlePrefix } from './motion'
import { RunAvatars, RunClock, RunText, useNarrowBar } from './RunLine'
import { RunGlow, type RunMemberView, useElementColor } from './RunMembers'
import { createShownStep } from './runSteps'
import type { TeamOptRunState, TeamOptStatus } from './useTeamOptRun'

/** How often the run's status, updated in place, is read (ms) */
const POLL_MS = 100

const compactRate = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
})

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
    shownAt: ReturnType<typeof createShownStep<TeamOptStep>>
  }>()
  if (startTime === undefined) return undefined
  if (kept.current?.startTime !== startTime)
    kept.current = {
      startTime,
      progressAt: createLiveProgress(startTime),
      shownAt: createShownStep(
        ({ stage, characterKey }) => `${stage}:${characterKey}`,
        startTime
      ),
    }
  const { progressAt, shownAt } = kept.current
  const now = performance.now()
  const progress = progressAt(status, now)
  return {
    ...shownAt(status.step, now),
    percent: Math.round(progress * 100),
    progress,
    best: status.step?.best,
  }
}

/** The result a run just ended with: its damage per second, and whether it changes any build */
function useFound(
  teamId: string,
  state: TeamOptRunState,
  finished: boolean
):
  | {
      rate: number
      gain?: number
      searched: boolean
      changed: boolean
      isLeveled: boolean
    }
  | undefined {
  const database = useDatabase()
  // (as it was when found: equipping it does not make it the team's builds all along)
  const kept = useRef<{
    savedAt?: number
    changed: boolean
    /** Its gain is over another DPS than the team's own */
    fromLeveled?: boolean
  }>({ changed: false })
  if (!finished || state.type !== 'done') return undefined
  const { result, savedAt, teamOpt } = state
  if (kept.current.savedAt !== savedAt)
    kept.current = {
      savedAt,
      changed: changedMembers(database, teamId, result).length > 0,
      fromLeveled: isWornToLevel(database, teamId, teamOpt),
    }
  const time =
    result.rotationTime ?? teamOpt.rotationTime ?? defaultRotationTime
  const rate = result.after.total / (time || 1)
  const before =
    result.before.total / ((result.beforeRotationTime ?? time) || 1)
  return {
    rate,
    gain:
      before > 0 && !kept.current.fromLeveled ? rate / before - 1 : undefined,
    searched: result.optimized.length > 0,
    changed: kept.current.changed,
    isLeveled: !!artifactsToLevel(database, result, teamOpt).length,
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
  const narrow = useNarrowBar()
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
  const dps = found
    ? {
        ...found,
        label: found.isLeveled
          ? t('teamOpt.header.leveledDps', 'DPS once leveled')
          : found.changed
            ? t('teamOpt.run.foundDps', 'DPS')
            : t('teamOpt.result.dps', 'Team DPS'),
      }
    : best && { ...best, label: t('teamOpt.run.soFar', 'DPS so far') }
  const rate = run?.long ? status.testedPerSecond : 0
  return (
    <>
      {run && <RunGlow color={color} />}
      {!blocked && (
        <RunAvatars
          members={members.map((m) => viewOf(m.characterKey))}
          turn={step?.characterKey}
          finished={!!found}
        />
      )}
      {title === undefined ? (
        children
      ) : (
        <RunText
          title={title}
          turn={step?.characterKey}
          detail={
            run?.long && step?.weapon
              ? t('teamOpt.run.weapon', {
                  defaultValue: 'weapon {{weapon}}/{{weapons}}',
                  weapon: step.weapon,
                  weapons: step.weapons,
                })
              : undefined
          }
          dps={dps}
          note={
            !run || calculating
              ? undefined
              : narrow
                ? t('teamOpt.pool.found', {
                    defaultValue: '{{count}} artifacts',
                    count: poolSize,
                  })
                : t('teamOpt.pool.count', {
                    defaultValue: '{{count}} artifacts to choose from',
                    count: poolSize,
                  })
          }
        />
      )}
      {run && running && (
        <RunClock
          percent={calculating ? undefined : run.percent}
          startTime={running.startTime}
          more={
            rate > 0 && (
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
            )
          }
        />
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
