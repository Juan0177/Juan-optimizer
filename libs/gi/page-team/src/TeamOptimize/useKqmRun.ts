import type {
  KqmResult,
  KqmStep,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  backgroundKqmReplay,
  kqmResultStandardChanged,
  kqmResultWithShares,
  runTeamKqm,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  createLiveProgress,
  hash53,
  TeamOptCancelled,
} from '@genshin-optimizer/engine/optimizers/team'
import type { RotationWait } from '@genshin-optimizer/engine/sim'
import type { RunAttackState } from '@genshin-optimizer/engine/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { GenderKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamKqmRunSummary,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { onFieldByHand } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { RunFailure } from '@genshin-optimizer/gi/rotation-search'
import {
  kqmExactDps,
  loggedFailure,
  whyOf,
} from '@genshin-optimizer/gi/rotation-search'
import { KQM_TIER_MODEL, nextPaint } from '@genshin-optimizer/gi/solver'
import type { RunEnemy } from '@genshin-optimizer/gi/ui'
import {
  holdDatabases,
  runEnemyKey,
  runEnemyOf,
  sameRunEnemy,
} from '@genshin-optimizer/gi/ui'
import { countRun } from '@genshin-optimizer/gi/usage'
import type { i18n } from 'i18next'
import {
  startTransition,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react'
import { useTranslation } from 'react-i18next'
import { kqmEnemyTeam } from '../Enemy/enemyScope'
import {
  familyTiming,
  keptTeammates,
  kqmSharedKey,
  ownLevels,
} from './kqmVersions'
import type { RotationTimingSettings } from './RotationTiming'
import { shownField } from './rotationLength'
import { kqmRotationReplay, kqmRotationReplayOptions } from './rotationReplay'
import { attacksPrint, NO_TIMING, runPlayedRotationKey } from './rotationStore'
import {
  sameBuildRoster,
  sameRoster,
  teamRoster,
  teamRunKey,
  unorderedRoster,
} from './runScope'
import { createShownStep } from './runSteps'
import { followTabId, tabId } from './tabId'
import { kqmRunKey, kqmRunTeamOpt } from './useTeamOpt'

export type KqmRunState =
  | { type: 'idle' }
  | {
      type: 'running'
      startTime: number
      /** The builds found so far, while the run looks for better ones (`onEarly`) */
      early?: KqmDoneRun
      /** It goes on from a found rotation's quick builds (`finishKqmRun`) */
      isFinishing?: true
    }
  | KqmDoneRun
  | { type: 'error'; failure: RunFailure }
/** A run's result */
export interface KqmDoneRun {
  type: 'done'
  result: KqmResult
  roster?: string
  seconds: number
  /** The settings it was run with, as set (what "changed since" compares with) */
  teamOpt: TeamOpt
  /** The enemy it was found for (the team's then); absent: found before this was kept */
  enemy?: RunEnemy
  /**
   * The settings its damage is for: the written rotation as KQM played it for these builds
   * (`played`: at the KQM constellations, with their weapons and sets, the last 2 of 4
   * rotations), or the attacks entered, nothing being written (`entered`)
   */
  runTeamOpt: TeamOpt
  rotation: 'played' | 'entered'
  rotationKey?: string
  /** What each rotation waited for to be ready (seconds), when played as KQM plays it */
  stalls?: RotationWait[]
  /** When it was found: which saved run it is (`database.teamKqmResults`) */
  savedAt?: number
  /** When its run started, in this visit (its early builds and its result are the same run's) */
  startTime?: number
  /** What it depends on (`kqmSetupKey`) when it started; absent: a run from before this was kept */
  setupKey?: string
}

/**
 * The last KQM result per team, so that it is still there after visiting another page (one object
 * per result: views cache their work by it). Also saved in the database, for after a reload.
 */
const lastRuns = new Map<string, KqmRunState>()
type KqmDone = Extract<KqmRunState, { type: 'done' }>
/** Results kept of teams that are not on the page: each takes megabytes, and is saved too */
const RUNS_KEPT = 8
/** The teams whose result the page shows, and how many of its parts do */
const onPage = new Map<string, number>()
function remember(key: string, state: KqmRunState) {
  lastRuns.delete(key)
  lastRuns.set(key, state)
  const away = [...lastRuns].filter(
    ([k, { type }]) => type === 'done' && !onPage.has(k)
  )
  for (const [k] of away.slice(0, -RUNS_KEPT)) lastRuns.delete(k)
}

const memberKeys = (database: ArtCharDatabase, teamId: string) =>
  teamOptMembers(database, teamId).map((m) => m.characterKey as string)

/**
 * The team's last result: of this visit, else the saved one (`database.teamKqmResults`) while the
 * team has the same members. One for another line-up stays saved: that team can come back.
 */
function lastRun(database: ArtCharDatabase, teamId: string): KqmRunState {
  const key = teamRunKey(database, teamId)
  const members = memberKeys(database, teamId)
  const fits = (run: KqmDone) =>
    sameBuildRoster(run.result.builds, members) &&
    (run.roster === undefined ||
      sameRoster(run.roster, teamRoster(database, teamId)))
  const cached = lastRuns.get(key)
  if (cached?.type === 'done' && !fits(cached)) lastRuns.delete(key)
  if (!lastRuns.has(key)) {
    const saved = database.teamKqmResults.getRun(teamId)
    const run = saved?.run as unknown as Partial<KqmDone> | undefined
    if (
      saved &&
      run?.type === 'done' &&
      run.result &&
      run.teamOpt &&
      saved.members.length === members.length &&
      saved.members.every((member) => members.includes(member)) &&
      fits(run as KqmDone)
    ) {
      const runTeamOpt = run.runTeamOpt ?? run.teamOpt
      remember(key, {
        ...(run as KqmDone),
        result: kqmResultWithShares(database, teamId, runTeamOpt, run.result),
        runTeamOpt,
        rotation: run.rotation ?? 'entered',
        savedAt: saved.savedAt,
      })
    }
  }
  return lastRuns.get(key) ?? { type: 'idle' }
}

/**
 * Per team, the team as KQM Theorycrafting's results show it with other equipment picked in the
 * inspector (in this visit): shown so again when the page comes back
 */
const shownViews: Record<string, { result: KqmResult; view: KqmResult }> = {}

/** The team as its results show it now: `result` with the picks (undefined: the run's own) */
export function setKqmShownView(
  teamId: string,
  result: KqmResult,
  view: KqmResult | undefined
) {
  if (view && view !== result) shownViews[teamId] = { result, view }
  else if (shownViews[teamId]?.result === result) delete shownViews[teamId]
}

/** The team as `result`'s results were last shown, with picks (undefined: the run's own) */
export function kqmShownFor(
  teamId: string,
  result: KqmResult
): KqmResult | undefined {
  const shown = shownViews[teamId]
  return shown?.result === result ? shown.view : undefined
}

/** The team's last finished run, also while another one is running */
export function kqmFinishedRun(database: ArtCharDatabase, teamId: string) {
  const run = lastRun(database, teamId)
  return run.type === 'done' ? run : undefined
}

/** A run's progress as the page shows it */
export interface KqmProgress {
  /** What it is doing (none: getting ready) */
  step?: KqmStep
  /** Its turn takes long */
  long: boolean
  /** 0 to 1; it moves on between the run's steps too, and never goes back */
  progress: number
}

/*
 * A run's progress, per team, outside React state: a run reports many times a second, and only
 * the progress line reads it (at most every `PROGRESS_MS`), not the whole page
 */
const PROGRESS_MS = 120
/** Getting ready (the rotation's first play) is a small part of a KQM run */
const START_ROOM = 0.08
const notStarted: KqmProgress = { long: false, progress: 0 }
const progress = new Map<string, KqmProgress>()
const listeners = new Map<string, Set<() => void>>()
/** Shows a run's progress from its start on: its steps go in `onStep`, until `stop` */
function followProgress(key: string, startTime: number) {
  const progressAt = createLiveProgress(startTime, START_ROOM)
  const shownAt = createShownStep<KqmStep>(
    ({ stage, characterKey }) => `${stage}:${characterKey}`,
    startTime
  )
  let latest: KqmStep | undefined
  const show = () => {
    const now = performance.now()
    const last = progress.get(key)
    const next = {
      ...shownAt(latest, now),
      progress: progressAt({ step: latest }, now),
    }
    if (
      last &&
      last.step === next.step &&
      last.long === next.long &&
      Math.abs(last.progress - next.progress) < 0.001
    )
      return
    progress.set(key, next)
    for (const l of listeners.get(key) ?? []) l()
  }
  progress.delete(key)
  show()
  const timer = setInterval(show, PROGRESS_MS)
  return {
    onStep: (step: KqmStep) => {
      latest = step
    },
    stop: () => clearInterval(timer),
  }
}
/**
 * The team's KQM run progress (updated a few times a second). State, not an external store: a
 * store's update renders at once, and would restart the page's render of new results every time
 */
export function useKqmProgress(teamId: string): KqmProgress {
  const key = teamRunKey(useDatabase(), teamId)
  const [shown, setShown] = useState(() => progress.get(key))
  useEffect(() => {
    const onChange = () => setShown(progress.get(key))
    onChange()
    const set = listeners.get(key) ?? new Set()
    listeners.set(key, set)
    set.add(onChange)
    return () => {
      set.delete(onChange)
    }
  }, [key])
  return shown ?? notStarted
}

/*
 * Runs in progress, per team, outside the page: one goes on when its tab, the page or the window
 * is left (only Cancel stops it), and the page shows it again when it comes back
 */
interface KqmJob {
  state: Extract<KqmRunState, { type: 'running' }>
  cancelled: boolean
  line: ReturnType<typeof followProgress>
  /** Starts the same run once more */
  again: () => void
}
const cancelJob = (job: KqmJob | undefined) => {
  if (!job) return
  job.cancelled = true
  job.line.stop()
}
const jobs = new Map<string, KqmJob>()
/** Cancels a team's run without waiting for it to notice */
function dropJob(database: ArtCharDatabase, teamId: string) {
  const key = teamRunKey(database, teamId)
  const job = jobs.get(key)
  if (!job) return undefined
  cancelJob(job)
  jobs.delete(key)
  markRunning(database, teamId)
  return job
}
const runListeners = new Map<string, Set<() => void>>()
function notifyRun(teamId: string) {
  for (const l of runListeners.get(teamId) ?? []) l()
}
function subscribeRun(teamId: string, onChange: () => void) {
  const set = runListeners.get(teamId) ?? new Set()
  runListeners.set(teamId, set)
  set.add(onChange)
  return () => {
    set.delete(onChange)
  }
}
/*
 * A run in progress, saved per team until it ends: one still saved when the page loads again in
 * the same browser tab was lost (a reload, the tab closed or crashed). Another tab's may be going
 * on, so only this tab's counts.
 */
const runningKey = (database: ArtCharDatabase, teamId: string) =>
  `kqmRunning:${database.dbIndex}:${teamId}`
function markRunning(
  database: ArtCharDatabase,
  teamId: string,
  startedAt?: number
) {
  try {
    if (startedAt === undefined)
      localStorage.removeItem(runningKey(database, teamId))
    else
      localStorage.setItem(
        runningKey(database, teamId),
        JSON.stringify({ tab: tabId(), startedAt })
      )
  } catch {
    // storage unavailable
  }
}
/** When the team's last run started (`Date.now()`), when this tab lost it before it ended */
export function kqmRunInterrupted(
  database: ArtCharDatabase,
  teamId: string
): number | undefined {
  const tab = tabId()
  if (!tab || jobs.has(teamRunKey(database, teamId))) return undefined
  try {
    const marker = JSON.parse(
      localStorage.getItem(runningKey(database, teamId)) ?? 'null'
    )
    return marker?.tab === tab && typeof marker.startedAt === 'number'
      ? marker.startedAt
      : undefined
  } catch {
    return undefined
  }
}

/** The team's run in progress, else its last result */
const runState = (database: ArtCharDatabase, teamId: string): KqmRunState =>
  jobs.get(teamRunKey(database, teamId))?.state ?? lastRun(database, teamId)

/**
 * What a run started with: the settings a version shares with its original, its rotation, and all
 * it depends on (`kqmSetupKey`)
 */
interface KqmRunStart {
  settings: string
  rotation: string
  setupKey?: string
}
/** A finished run in brief, for KQM versions (`TeamKqmRunSummary`) */
function runSummary(
  database: ArtCharDatabase,
  teamId: string,
  run: KqmDoneRun,
  savedAt: number,
  start: KqmRunStart
): TeamKqmRunSummary {
  const { after, builds } = run.result
  const time = run.runTeamOpt.rotationTime
  const field = shownField(run.result.played)
  const pace = run.result.played?.pace
  const calculator = run.teamOpt.kqm?.energyCalculator
  return {
    savedAt,
    members: memberKeys(database, teamId),
    total: after.total,
    memberTotals: Object.fromEntries(
      Object.entries(after.members).flatMap(([k, v]) =>
        typeof v === 'number' && Number.isFinite(v) ? [[k, v]] : []
      )
    ),
    er: Object.fromEntries(
      Object.entries(run.result.energyRecharge).flatMap(([k, e]) =>
        e && Number.isFinite(e.minimum) ? [[k, e.minimum]] : []
      )
    ),
    // (each member's field time as the rotation played: the run's own, else the ER calculator's)
    ...(time !== undefined
      ? {
          field: field
            ? Object.fromEntries(
                Object.entries(field).flatMap(([k, v]) =>
                  typeof v === 'number' && Number.isFinite(v) ? [[k, v]] : []
                )
              )
            : Object.fromEntries(
                Object.entries(calculator?.members ?? {}).flatMap(([k, m]) =>
                  m && Number.isFinite(m.fieldTime)
                    ? [[k, (m.fieldTime / 100) * time]]
                    : []
                )
              ),
          rotationTime: time,
          ...(pace && { pace: { first: pace.first, loop: pace.loop } }),
        }
      : {}),
    gear: Object.fromEntries(
      Object.entries(builds).flatMap(([k, b]) =>
        b
          ? [
              [
                k,
                {
                  weapon: b.weapon.key,
                  refinement: b.weapon.refinement,
                  sets: Object.fromEntries(
                    Object.entries(b.sets).filter(([, n]) => !!n)
                  ) as Record<string, number>,
                },
              ],
            ]
          : []
      )
    ),
    ...start,
  }
}

/** Keeps a finished run's state: the last result (saved once the page shows it), or its error */
function keep(
  database: ArtCharDatabase,
  teamId: string,
  s: KqmRunState,
  start?: KqmRunStart
) {
  // (a new result: when it was found says which saved one it is)
  const next: KqmRunState =
    s.type === 'done' && s.savedAt === undefined
      ? { ...s, savedAt: Date.now() }
      : s
  const key = teamRunKey(database, teamId)
  remember(key, next)
  // a new result replaces the saved one (an error keeps it), after the page shows it: saving
  // copies the whole result
  if (
    next.type === 'done' &&
    database.teamKqmResults.get().runs[teamId]?.savedAt !== next.savedAt
  )
    setTimeout(() => {
      // (discarded or replaced meanwhile: not saved)
      if (
        lastRuns.get(key) !== next ||
        !database.teams.get(teamId) ||
        !next.roster ||
        !sameRoster(next.roster, teamRoster(database, teamId))
      )
        return
      const { savedAt, ...run } = next
      database.teamKqmResults.setRun(teamId, {
        savedAt: savedAt!,
        members: memberKeys(database, teamId),
        run: run as never,
      })
      if (start)
        database.teamKqmResults.setSummary(
          teamId,
          runSummary(database, teamId, next, savedAt!, start)
        )
    }, 0)
}

/**
 * A rotation played in place of the team's written one (KQM Compare's team B: its own, the
 * entering member's actions in it), every part given: nothing read from the team's storage
 */
export interface KqmRotation {
  text: string
  opener: string
  timing: RotationTimingSettings
}

/**
 * The written rotation, played by KQM theorycrafting itself (never with the members' own
 * constellations or gear): at the KQM constellations, with the builds' weapons and sets. For a run
 * and for the inspector's comparisons. Nothing written (or it can't be read): undefined.
 */
export function kqmReplayOf(
  database: ArtCharDatabase,
  gender: GenderKey,
  i18n: i18n,
  teamId: string,
  teamOpt: TeamOpt,
  /** Another rotation to play (one constellation's own); absent: the team's written one */
  text?: string,
  /** Another opener to play before it; absent: the team's written one */
  opener?: string,
  /** Other timing settings (frame edits, swap time); absent: the team's own */
  timing?: RotationTimingSettings
) {
  try {
    return kqmRotationReplay(
      kqmReplayArgs(
        database,
        gender,
        i18n,
        teamId,
        teamOpt,
        text,
        opener,
        timing
      )
    )
  } catch (e) {
    console.error(e)
    return undefined
  }
}

function kqmReplayArgs(
  database: ArtCharDatabase,
  gender: GenderKey,
  i18n: i18n,
  teamId: string,
  teamOpt: TeamOpt,
  text?: string,
  /** juanlab: another opener and timing to play (absent: the team's written ones) */
  opener?: string,
  timing?: RotationTimingSettings
) {
  const members = teamOptMembers(database, teamId)
  return {
    text,
    opener,
    timing,
    database,
    teamId,
    members,
    gender,
    names: members.map(({ characterKey }) => ({
      characterKey,
      name: i18n.t(
        `charNames_gen:${charKeyToLocGenderedCharKey(characterKey, gender)}`
      ),
    })),
    teamOpt,
  }
}

/**
 * The team's written rotation as its KQM builds play it; nothing written: undefined. One that can't
 * be read throws: a run without it would answer another question.
 */
export function kqmWrittenRotation(
  database: ArtCharDatabase,
  gender: GenderKey,
  i18n: i18n,
  teamId: string,
  teamOpt: TeamOpt,
  /** A rotation not saved yet (the writer's draft); absent: the tab's saved one */
  // (juanlab: Partial, KQM Compare's team B sets only what its rotation has)
  draft?:
    | string
    | Partial<
        Pick<
          ReturnType<typeof kqmRotationReplayOptions>,
          'text' | 'opener' | 'timing' | 'frameData'
        >
      >
) {
  const options = {
    ...kqmRotationReplayOptions(
      kqmReplayArgs(
        database,
        gender,
        i18n,
        teamId,
        teamOpt,
        typeof draft === 'string' ? draft : undefined
      )
    ),
    ...(typeof draft === 'object' && draft),
  }
  return options.text.trim() ? options : undefined
}

export function kqmBackgroundReplayOf(
  database: ArtCharDatabase,
  gender: GenderKey,
  i18n: i18n,
  teamId: string,
  teamOpt: TeamOpt,
  draft?: Parameters<typeof kqmWrittenRotation>[5],
  shareBuilders = false
) {
  const rotation = kqmWrittenRotation(
    database,
    gender,
    i18n,
    teamId,
    teamOpt,
    draft
  )
  return rotation && backgroundKqmReplay(rotation, shareBuilders)
}

/** What a run with `teamOpt` starts with */
const runStart = (
  database: ArtCharDatabase,
  teamId: string,
  teamOpt: TeamOpt
): KqmRunStart => ({
  settings: kqmSharedKey(database, teamId),
  rotation: runPlayedRotationKey(database, teamId),
  setupKey: kqmSetupKey(database, teamId, teamOpt),
})

/** A run's result as the tab keeps it */
function doneRun({
  result,
  teamOpt,
  start,
  ...run
}: Pick<
  KqmDoneRun,
  'result' | 'teamOpt' | 'roster' | 'enemy' | 'seconds' | 'startTime'
> & { start: KqmRunStart }): KqmDoneRun {
  const { played } = result
  return {
    ...run,
    type: 'done',
    result,
    teamOpt,
    runTeamOpt: played
      ? {
          ...teamOpt,
          attacks: played.attacks,
          rotationTime: played.rotationTime ?? teamOpt.rotationTime,
        }
      : teamOpt,
    rotation: played ? 'played' : 'entered',
    rotationKey: played ? start.rotation : undefined,
    stalls:
      played?.pace?.waits.filter((w) => w.seconds >= 0.3) ?? played?.stalls,
    setupKey: start.setupKey,
  }
}

/** The enemy a run's damage is for, as it is now */
const runEnemyNow = (database: ArtCharDatabase, teamId: string) => {
  const team = database.teams.get(teamId)
  return team && runEnemyOf(kqmEnemyTeam(team))
}

/** The results put aside last for a rotation found: Undo has them as they were, with their picks */
let putAside: KqmRunState[] = []
/**
 * A result that another takes the place of, as long as there is room for it: Undo can be used for as
 * long as the page is open, for each of a team's variants
 */
function replaced(state: KqmRunState): () => KqmRunState | undefined {
  if (state.type !== 'done') return () => state
  putAside = [state, ...putAside].slice(0, RUNS_KEPT)
  const ref = new WeakRef(state)
  return () => ref.deref()
}

/**
 * Makes a run done elsewhere (a rotation search's) the team's last one, as if the tab had run it
 * now: its rotation is the one written since. Gives back what puts the one before back.
 */
export function adoptKqmRun(
  database: ArtCharDatabase,
  teamId: string,
  { result, seconds }: Pick<KqmDoneRun, 'result' | 'seconds'>
): () => void {
  const key = teamRunKey(database, teamId)
  const runs = database.teamKqmResults
  const before = replaced(lastRun(database, teamId))
  const putRunBack = runs.keepRun(teamId)
  const summary = runs.getSummary(teamId)
  const dropped = dropJob(database, teamId)
  const teamOpt = kqmRunTeamOpt(database.teams.get(teamId)?.teamOpt)
  const start = runStart(database, teamId, teamOpt)
  keep(
    database,
    teamId,
    doneRun({
      result,
      teamOpt,
      start,
      seconds,
      roster: teamRoster(database, teamId),
      enemy: runEnemyNow(database, teamId),
      startTime: performance.now(),
    }),
    start
  )
  notifyRun(key)
  return () => {
    dropJob(database, teamId)
    const shown = before()
    // (let go meanwhile: read from the saved one again)
    if (!shown || shown.type === 'idle') lastRuns.delete(key)
    else remember(key, shown)
    putRunBack()
    runs.setSummary(teamId, summary)
    notifyRun(key)
    if (dropped?.state.isFinishing) dropped.again()
  }
}

const dpsOf = ({ result, teamOpt }: KqmDoneRun) =>
  kqmExactDps(result, teamOpt.rotationTime)

/** Runs KQM theorycrafting for a team, in the background of whichever page is shown */
export async function startKqmRun(
  database: ArtCharDatabase,
  gender: GenderKey,
  i18n: i18n,
  teamId: string,
  teamOpt: TeamOpt,
  /** States every played attack gets (e.g. Wolf's Gravestone's uptime against the enemy) */
  attackStates?: readonly RunAttackState[],
  /** A run with quick builds, which stay unless this one finds better */
  begun?: KqmDoneRun
) {
  const key = teamRunKey(database, teamId)
  const roster = teamRoster(database, teamId)
  const start = runStart(database, teamId, teamOpt)
  // (a run already going for the team is replaced)
  cancelJob(jobs.get(key))
  const startTime = begun?.startTime ?? performance.now()
  const job: KqmJob = {
    state: {
      type: 'running',
      startTime,
      ...(begun && { early: begun, isFinishing: true }),
    },
    cancelled: false,
    line: followProgress(key, startTime),
    again: () =>
      void startKqmRun(
        database,
        gender,
        i18n,
        teamId,
        teamOpt,
        attackStates,
        begun
      ),
  }
  jobs.set(key, job)
  const endRun = countRun('kqm')
  markRunning(database, teamId, Date.now())
  notifyRun(key)
  const isCancelled = () => job.cancelled
  const stopFollowing = database.teams.follow(teamId, () => {
    if (teamRoster(database, teamId) !== roster) cancelJob(job)
  })
  const end = (s?: KqmRunState) => {
    stopFollowing()
    job.line.stop()
    if (s?.type === 'error') endRun('failed', whyOf(s.failure))
    else endRun(s ? 'done' : 'stopped')
    if (jobs.get(key) !== job) return
    markRunning(database, teamId)
    if (s) keep(database, teamId, s, start)
    jobs.delete(key)
    notifyRun(key)
  }
  const enemy = runEnemyNow(database, teamId)
  const doneOf = (result: KqmResult) =>
    doneRun({
      result,
      teamOpt,
      start,
      roster,
      enemy,
      seconds: (performance.now() - job.state.startTime) / 1000,
      startTime: job.state.startTime,
    })
  const letGo = holdDatabases()
  // (the running state paints before the first problem is built; a hidden page goes on at once)
  await nextPaint()
  try {
    if (isCancelled()) return end()
    // (a version that keeps its teammates' gear: from its original's builds, the changed members
    // searched)
    const kept = keptTeammates(database, teamId)
    if (kept === 'noOriginalRun')
      return end({
        type: 'error',
        failure: {
          type: 'settings',
          message: i18n.t('page_team:teamOpt.run.keepNeedsOriginal', {
            defaultValue:
              "Run the original first: this version keeps its teammates' gear from the original's result.",
          }),
        },
      })
    const result = await runTeamKqm({
      database,
      teamId,
      gender,
      teamOpt,
      attackStates,
      ...(kept ? { ...kept, searchOnly: true } : {}),
      rotation: kqmWrittenRotation(database, gender, i18n, teamId, teamOpt),
      atLeast: begun?.result.builds,
      isCancelled,
      onStep: job.line.onStep,
      onEarly: (early) => {
        if (isCancelled() || jobs.get(key) !== job) return
        const next = doneOf(early)
        // (it looks on its own: at first it may have less than what it goes on from)
        if (begun && dpsOf(next) < dpsOf(begun)) return
        job.state = { ...job.state, early: next }
        notifyRun(key)
      },
    })
    if (isCancelled() || teamRoster(database, teamId) !== roster) return end()
    if (!result)
      return end({
        type: 'error',
        failure: {
          type: 'settings',
          message: i18n.t('page_team:teamOpt.run.allMembersKept', {
            defaultValue: 'Every member is kept: nothing to optimize.',
          }),
        },
      })
    end(doneOf(result))
  } catch (e) {
    if (e instanceof TeamOptCancelled) return end()
    const failure = loggedFailure(e)
    endRun('failed', whyOf(failure))
    // (what it went on from stays the last result)
    end(begun ? undefined : { type: 'error', failure })
  } finally {
    // (after what it found is saved: `keep`)
    setTimeout(letGo, 0)
  }
}

/** The run that is left to do where the team's last one found quick builds (`FoundRun.isUnfinished`) */
export function finishKqmRun(
  database: ArtCharDatabase,
  gender: GenderKey,
  i18n: i18n,
  teamId: string,
  attackStates?: readonly RunAttackState[]
) {
  const begun = lastRun(database, teamId)
  if (begun.type !== 'done') return
  void startKqmRun(
    database,
    gender,
    i18n,
    teamId,
    begun.teamOpt,
    attackStates,
    begun
  )
}

/**
 * A team's run in brief from its saved run (one found before runs were kept in brief), when it is
 * still for the team's KQM settings, rotation and members now; none otherwise
 */
export function savedRunSummary(
  database: ArtCharDatabase,
  teamId: string
): TeamKqmRunSummary | undefined {
  const saved = database.teamKqmResults.getRun(teamId)
  const run = saved?.run as unknown as KqmDoneRun | undefined
  const stored = database.teams.get(teamId)?.teamOpt
  if (!saved || run?.type !== 'done' || !run.result || !run.teamOpt || !stored)
    return undefined
  const members = memberKeys(database, teamId)
  if (
    !kqmRunCurrent(database, teamId, run) ||
    saved.members.length !== members.length ||
    !saved.members.every((m) => members.includes(m))
  )
    return undefined
  return runSummary(
    database,
    teamId,
    { ...run, runTeamOpt: run.runTeamOpt ?? run.teamOpt },
    saved.savedAt,
    {
      settings: kqmSharedKey(database, teamId),
      rotation: runPlayedRotationKey(database, teamId),
      setupKey: run.setupKey,
    }
  )
}

/**
 * What a KQM run of the team depends on, as one short key: its settings as its KQM tab runs them
 * (`kqmRunKey`, its attacks by their print), what it shares with its original (`kqmSharedKey`), the
 * rotation it plays, its enemy, its members with the theorycraft builds it keeps (`teamRoster`, in
 * whatever order they stand) and the artifact tiers' model. A run keeps the key it started with and is for the team while the
 * team's is the same, as both the versions list and the team's page decide (`kqmSummaryFresh`,
 * `kqmRunCurrent`).
 */
export function kqmSetupKey(
  database: ArtCharDatabase,
  teamId: string,
  teamOpt = kqmRunTeamOpt(database.teams.get(teamId)?.teamOpt),
  /** As runs kept it once: with these settings, and with the members in their order */
  once?: Record<string, unknown>,
  /** Another text for the timing its family shares */
  timing?: string
) {
  const team = database.teams.get(teamId)
  const roster = teamRoster(database, teamId)
  return hash53(
    JSON.stringify([
      kqmRunKey({
        ...teamOpt,
        attacks: {},
        ...(!once && {
          onField: onFieldByHand(
            teamOpt,
            teamOptMembers(database, teamId).map((m) => m.characterKey)
          ),
        }),
        kqm: teamOpt.kqm && {
          ...teamOpt.kqm,
          levels: ownLevels(database, teamId, teamOpt.kqm),
          ...once,
        },
      }),
      attacksPrint(teamOpt.attacks),
      kqmSharedKey(database, teamId, once, timing),
      runPlayedRotationKey(database, teamId),
      team ? runEnemyKey(kqmEnemyTeam(team)) : '',
      once ? roster : unorderedRoster(roster),
      KQM_TIER_MODEL,
    ])
  )
}

/**
 * What runs had in their keys once, besides the settings there are: every run is a full search now,
 * and one from when there was a quick one too kept that it was
 */
const ONCE = [{}, { fullSearch: true }]

const isSetupKey = (database: ArtCharDatabase, teamId: string, key: string) => {
  const isKey = (once?: Record<string, unknown>, timing?: string) =>
    key === kqmSetupKey(database, teamId, undefined, once, timing)
  if ([undefined, ...ONCE].some((once) => isKey(once))) return true
  // (a timing without settings has two texts: none is saved until a rotation is played)
  const timing = familyTiming(database, teamId)
  if (timing && timing !== NO_TIMING) return false
  return isKey(undefined, timing ? '' : NO_TIMING)
}

/**
 * Whether a KQM run is for the team as it is now (the team's page: its Share and Run with): it
 * started with the team's `kqmSetupKey`. One from before runs kept it: its settings, artifact
 * standard, rotation and enemy compared.
 */
export function kqmRunCurrent(
  database: ArtCharDatabase,
  teamId: string,
  run: Pick<
    KqmDoneRun,
    'setupKey' | 'teamOpt' | 'result' | 'rotation' | 'enemy'
  >
): boolean {
  if (run.setupKey !== undefined)
    return isSetupKey(database, teamId, run.setupKey)
  const team = database.teams.get(teamId)
  const now = kqmRunTeamOpt(team?.teamOpt)
  return (
    kqmRunKey(run.teamOpt) === kqmRunKey(now) &&
    !kqmResultStandardChanged(run.result, now.kqm) &&
    (run.rotation === 'played') === !!runPlayedRotationKey(database, teamId) &&
    !(run.enemy && team && !sameRunEnemy(run.enemy, kqmEnemyTeam(team)))
  )
}

/**
 * Whether a team's last run in brief is for the team as it is now (the versions list), as
 * `kqmRunCurrent` decides for its run. One from before runs kept their `kqmSetupKey`: its shared
 * settings, rotation and members compared.
 */
export function kqmSummaryFresh(
  database: ArtCharDatabase,
  teamId: string
): boolean {
  const summary = database.teamKqmResults.getSummary(teamId)
  if (!summary) return false
  if (summary.setupKey !== undefined)
    return isSetupKey(database, teamId, summary.setupKey)
  const members = memberKeys(database, teamId)
  return (
    ONCE.some(
      (once) => summary.settings === kqmSharedKey(database, teamId, once)
    ) &&
    summary.rotation === runPlayedRotationKey(database, teamId) &&
    summary.members.length === members.length &&
    summary.members.every((m) => members.includes(m))
  )
}

/** Stops a team's KQM run in progress, from any page */
export function cancelKqmRun(database: ArtCharDatabase, teamId: string) {
  cancelJob(jobs.get(teamRunKey(database, teamId)))
}

/** Once no KQM run of the team is in progress, and what the last one found is saved (`keep`) */
export async function kqmRunEnd(database: ArtCharDatabase, teamId: string) {
  const key = teamRunKey(database, teamId)
  if (jobs.has(key))
    await new Promise<void>((resolve) => {
      const stop = subscribeRun(key, () => {
        if (jobs.has(key)) return
        stop()
        resolve()
      })
    })
  await new Promise((resolve) => setTimeout(resolve, 0))
}

/** Whether a KQM run of the team is in progress (also while another page is shown) */
export function useKqmRunning(teamId: string) {
  const key = teamRunKey(useDatabase(), teamId)
  const subscribe = useCallback(
    (onChange: () => void) => subscribeRun(key, onChange),
    [key]
  )
  return useSyncExternalStore(subscribe, () => jobs.has(key))
}

/** A team's run as a list shows it: without its result, which takes megabytes */
export type KqmRunBrief =
  | { type: 'idle' | 'done' }
  | {
      type: 'running'
      /** The DPS of the builds found so far */
      earlyDps?: number
    }
  | { type: 'error'; failure: RunFailure }

function runBrief(database: ArtCharDatabase, teamId: string): KqmRunBrief {
  const key = teamRunKey(database, teamId)
  const state = jobs.get(key)?.state ?? lastRuns.get(key)
  if (state?.type === 'error') return state
  if (state?.type !== 'running') return { type: state?.type ?? 'idle' }
  const { early } = state
  return {
    type: 'running',
    ...(early && {
      earlyDps: early.result.after.total / (early.runTeamOpt.rotationTime || 1),
    }),
  }
}

/** A team's run in brief, for a list: ends a little after the run, whose page shows its result first */
export function useKqmRunBrief(teamId: string): KqmRunBrief {
  const database = useDatabase()
  const key = teamRunKey(database, teamId)
  const [brief, setBrief] = useState(() => runBrief(database, teamId))
  useEffect(() => {
    setBrief(runBrief(database, teamId))
    return subscribeRun(key, () => {
      const next = runBrief(database, teamId)
      if (next.type === 'done') startTransition(() => setBrief(next))
      else setBrief(next)
    })
  }, [database, teamId, key])
  return brief
}

/** A KQM mode run of the team (`runTeamKqm`): its state, start, cancel and discard */
export function useKqmRun(teamId: string) {
  const database = useDatabase()
  const key = teamRunKey(database, teamId)
  const { gender } = useDBMeta()
  const { i18n } = useTranslation('charNames_gen')
  const [state, setState] = useState<KqmRunState>(() =>
    runState(database, teamId)
  )
  const subscribeInterrupted = useCallback(
    (onChange: () => void) => {
      const stops = [subscribeRun(key, onChange), followTabId(onChange)]
      return () => {
        for (const stop of stops) stop()
      }
    },
    [key]
  )
  const interrupted = useSyncExternalStore(subscribeInterrupted, () =>
    kqmRunInterrupted(database, teamId)
  )
  const activeRoster = teamRoster(database, teamId)
  useEffect(() => {
    onPage.set(key, (onPage.get(key) ?? 0) + 1)
    return () => {
      const others = (onPage.get(key) ?? 1) - 1
      if (others) onPage.set(key, others)
      else onPage.delete(key)
    }
  }, [key])
  useEffect(() => {
    setState(runState(database, teamId))
    return subscribeRun(key, () => {
      const next = runState(database, teamId)
      // (the results are a big render: interruptible, so the page does not freeze)
      if (next.type === 'done' || (next.type === 'running' && next.early))
        startTransition(() => setState(next))
      else setState(next)
    })
  }, [database, teamId, key, activeRoster])

  const run = useCallback(
    (teamOpt: TeamOpt, attackStates?: readonly RunAttackState[]) =>
      startKqmRun(database, gender, i18n, teamId, teamOpt, attackStates),
    [database, gender, i18n, teamId]
  )
  const cancel = useCallback(() => {
    cancelJob(jobs.get(key))
  }, [key])
  const clear = useCallback(() => {
    lastRuns.delete(key)
    database.teamKqmResults.setRun(teamId, undefined)
    database.teamKqmResults.setSummary(teamId, undefined)
    notifyRun(key)
  }, [database, teamId, key])
  const dismissInterrupted = useCallback(() => {
    markRunning(database, teamId)
    notifyRun(key)
  }, [database, teamId, key])
  const previous = lastRuns.get(key)
  const lastResult = previous?.type === 'done' ? previous : undefined
  return {
    state,
    run,
    cancel,
    clear,
    lastResult,
    /** When a run of the team started that this tab lost before it ended (a reload) */
    interrupted,
    dismissInterrupted,
  }
}
