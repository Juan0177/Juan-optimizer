import type {
  TeamOptEmptySlot,
  TeamOptGearComparison,
  TeamOptMemberOptions,
  TeamOptResult,
  TeamOptSession,
  TeamOptShortfall,
  TeamOptStatus,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  initStatus,
  openTeamOptSession,
  runTeamOpt,
  startTeamOptWorker,
  TeamOptCancelled,
  TeamOptRequirementsUnmet,
  TeamOptSetRulesUnmet,
  TeamOptSlotsUnfilled,
  TeamOptWorkerUnavailable,
} from '@genshin-optimizer/engine/optimizers/team'
import type { BonusStats, RunAttackState } from '@genshin-optimizer/engine/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamOpt,
  TeamOptSavedRun,
} from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { nextPaint } from '@genshin-optimizer/gi/solver'
import type { RunEnemy } from '@genshin-optimizer/gi/ui'
import { runEnemyOf, useNumWorkers } from '@genshin-optimizer/gi/ui'
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useTranslation } from 'react-i18next'
import { readAutoRankEquipment } from './autoRankEquipment'
import { teamRunRotationForRun } from './rotationReplay'
import { playedRotationKey, runPlayedRotationKey } from './rotationStore'
import { captureRunGear, useRunGear } from './runGear'
import {
  runAsPlaced,
  sameBuildRoster,
  sameRoster,
  teamRoster,
  teamRunKey,
} from './runScope'
import { damageInputsKey, inventoryRequirementsKey } from './useTeamOpt'

export type { TeamOptStatus } from '@genshin-optimizer/engine/optimizers/team'
export {
  initStatus,
  teamOptSolver,
} from '@genshin-optimizer/engine/optimizers/team'

export type TeamOptRunState =
  | { type: 'idle' }
  | {
      type: 'running'
      startTime: number
      /** It only works out the damage of the builds chosen: no search */
      evaluateOnly?: boolean
    }
  | {
      type: 'done'
      result: TeamOptResult
      roster?: string
      requirementsKey?: string
      gearKey?: string
      /** The members' levels, talents and switches it was found with (`damageInputsKey`) */
      inputsKey?: string
      seconds: number
      /** The settings it was found with (the rotation its damage is for) */
      teamOpt: TeamOpt
      /** The enemy it was found for (the team's then); absent: found before this was kept */
      enemy?: RunEnemy
      /** When it was found: which saved result it is (`database.teamOptResults`) */
      savedAt?: number
      /** Its members' other builds are being searched (`TeamOptResult.options`) */
      optionsRunning?: true
      optionsError?: string
      rotationKey?: string
      /** Ranking-only buffs for the inspector of a freshly computed result. */
      rankingBonusStats?: Partial<Record<CharacterKey, BonusStats>>
    }
  | {
      type: 'error'
      message: string
      /** The members no team build keeps to the allowed sets of (the run gave no result) */
      setRulesUnmet?: CharacterKey[]
      /** The members no team build gets to their minimums: each one they miss, and how far */
      requirementsUnmet?: Partial<Record<CharacterKey, TeamOptShortfall[]>>
      /** With either: the kept members whose builds miss their own minimums */
      keptBelow?: Partial<Record<CharacterKey, TeamOptShortfall[]>>
      /** The members with a slot no artifact they may use fills: each slot, and what fills it */
      slotsUnfilled?: Partial<Record<CharacterKey, TeamOptEmptySlot[]>>
    }

/**
 * The last result per team, so that it is still there after visiting another page (one object
 * per result: views cache their work by it). Also saved in the database, for after a reload.
 */
const lastRuns = new Map<string, TeamOptRunState>()
const remember = (key: string, state: TeamOptRunState) => {
  lastRuns.delete(key)
  if (state.type === 'idle') return
  lastRuns.set(key, state)
  if (lastRuns.size > 8) lastRuns.delete(lastRuns.keys().next().value!)
}

function inventoryResultFits(
  database: ArtCharDatabase,
  teamId: string,
  {
    result,
    roster,
    gearKey,
  }: Pick<TeamOptSavedRun, 'roster' | 'gearKey'> & {
    result: Pick<TeamOptSavedRun['result'], 'builds' | 'weapons'>
  }
) {
  // (a run's builds: its members not on a theorycraft build, which it keeps as they are)
  const members = teamOptMembers(database, teamId)
    .filter((m) => !m.isTc)
    .map((m) => m.characterKey)
  return (
    sameBuildRoster(result.builds, members) &&
    (roster === undefined ||
      sameRoster(roster, teamRoster(database, teamId))) &&
    (gearKey !== undefined ||
      (Object.values(result.builds).every((build) =>
        Object.values(build).every((id) => !id || database.arts.get(id))
      ) &&
        Object.values(result.weapons).every(
          (id) => !id || database.weapons.get(id)
        )))
  )
}

// Fingerprinted runs can explain missing gear. Older runs still require every piece.
// (one for another line-up stays saved: the team it was found for can come back, with Undo)
function savedRun(
  database: ArtCharDatabase,
  teamId: string
): TeamOptRunState | undefined {
  const saved = database.teamOptResults.getRun(teamId)
  if (!saved) {
    if (database.teamOptResults.get().runs[teamId])
      database.teamOptResults.setRun(teamId, undefined)
    return undefined
  }
  if (!inventoryResultFits(database, teamId, saved)) return undefined
  const {
    result,
    roster,
    requirementsKey,
    gearKey,
    inputsKey,
    rotationKey,
    seconds,
    teamOpt,
    enemy,
    savedAt,
  } = saved
  return {
    type: 'done',
    result: result as unknown as TeamOptResult,
    seconds,
    teamOpt,
    ...(enemy ? { enemy } : {}),
    savedAt,
    roster,
    requirementsKey,
    gearKey,
    inputsKey,
    rotationKey,
    rankingBonusStats: (result as unknown as TeamOptResult).rankingBonusStats,
  }
}

/** The team's last result: of this visit, else the saved one */
function lastRun(database: ArtCharDatabase, teamId: string): TeamOptRunState {
  const key = teamRunKey(database, teamId)
  const cached = lastRuns.get(key)
  if (cached?.type === 'done' && !inventoryResultFits(database, teamId, cached))
    lastRuns.delete(key)
  if (!lastRuns.has(key)) {
    const saved = savedRun(database, teamId)
    if (saved) remember(key, saved)
  }
  return lastRuns.get(key) ?? { type: 'idle' }
}

// A result's builds keep their identity while equipment rankings stream in.
const sessions = new Map<
  string,
  {
    builds: TeamOptResult['builds']
    weapons: TeamOptResult['weapons']
    gender: string
    maxWorkers: number
    inputsKey: string
    requirementsKey: string
    gearKey?: string
    session: Promise<TeamOptSession | undefined>
  }
>()

/** Runs Team Optimize for a team: one solver run per member and round (see `optimizeTeam`) */
export function useTeamOptRun(teamId: string) {
  const database = useDatabase()
  const key = teamRunKey(database, teamId)
  const { gender } = useDBMeta()
  const { i18n } = useTranslation('charNames_gen')
  const [maxWorkers] = useNumWorkers()
  const [found, setStateRaw] = useState<TeamOptRunState>(() =>
    lastRun(database, teamId)
  )
  const activeRoster = teamRoster(database, teamId)
  const state = useMemo(
    () => (found.type === 'done' ? runAsPlaced(found, activeRoster) : found),
    [found, activeRoster]
  )
  const mounted = useRef(true)
  const setState = useCallback(
    /** `save`: a result's update (its other builds) saved too */
    (state: TeamOptRunState, save = false) => {
      // (a new result: when it was found says which saved one it is)
      const next: TeamOptRunState =
        state.type === 'done' && state.savedAt === undefined
          ? { ...state, savedAt: Date.now() }
          : state
      // a run in progress is not worth keeping: leaving the page cancels it
      if (next.type !== 'running') remember(key, next)
      const previous = database.teamOptResults.get().runs[teamId]
      // a new result replaces the saved one (an error keeps it; the saved one shown again after
      // a cancel stays as it is, with what was computed for it since)
      if (
        next.type === 'done' &&
        (save ||
          database.teamOptResults.get().runs[teamId]?.savedAt !== next.savedAt)
      )
        database.teamOptResults.setRun(teamId, {
          savedAt: next.savedAt!,
          seconds: next.seconds,
          roster: next.roster,
          requirementsKey: next.requirementsKey,
          gearKey: next.gearKey,
          inputsKey: next.inputsKey,
          rotationKey: next.rotationKey,
          sensitivity:
            previous?.savedAt === next.savedAt
              ? previous?.sensitivity
              : undefined,
          teamOpt: next.teamOpt,
          ...(next.enemy ? { enemy: next.enemy } : {}),
          result: next.result as never,
        })
      if (mounted.current) setStateRaw(next)
    },
    [database, teamId, key]
  )
  const requirementsKey = useSyncExternalStore(
    useCallback(
      (onChange) => database.optConfigs.followAny(onChange),
      [database]
    ),
    () => inventoryRequirementsKey(database, teamId)
  )
  const inputsKey = useSyncExternalStore(
    useCallback(
      (onChange) => {
        const off = [
          database.chars.followAny(onChange),
          database.buildTcs.followAny(onChange),
          database.teamChars.followAny(onChange),
          database.teams.follow(teamId, onChange),
        ]
        return () => {
          for (const f of off) f()
        }
      },
      [database, teamId]
    ),
    () => damageInputsKey(database, teamId)
  )
  const { gearKey, gearChanged } = useRunGear(
    database,
    teamId,
    state.type === 'done' ? state : undefined
  )
  // A roster edit cancels the active job and rechecks the cached result.
  useEffect(
    () => setStateRaw(lastRun(database, teamId)),
    [database, teamId, activeRoster]
  )
  const status = useRef<TeamOptStatus>(initStatus())
  const cancelRef = useRef<() => void>(() => {})
  /** The latest run: an earlier one (its other builds stopped) leaves the state to it */
  const latestRun = useRef(0)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      cancelRef.current()
    }
  }, [])

  const run = useCallback(
    async (
      /** States every attack gets (e.g. Wolf's Gravestone's uptime against the enemy) */
      attackStates?: readonly RunAttackState[],
      /** Bonus stats added while builds are ranked (the fight's averaged state buffs) */
      rankingBonusStats?: Partial<Record<CharacterKey, BonusStats>>,
      evaluateOnly = false
    ) => {
      // (a result's other builds still being searched stop: this run replaces it)
      cancelRef.current()
      const id = ++latestRun.current
      const mine = () => latestRun.current === id
      let cancelled = false
      const roster = teamRoster(database, teamId)
      let stopSolver: (() => void) | undefined
      let stopWorker: (() => void) | undefined
      const stop = () => {
        cancelled = true
        stopWorker?.()
        stopSolver?.()
      }
      cancelRef.current = stop
      const stopFollowing = database.teams.follow(teamId, () => {
        if (teamRoster(database, teamId) !== roster) stop()
      })
      let shown: (TeamOptRunState & { type: 'done' }) | undefined
      const autoRank = readAutoRankEquipment()
      const rankedMembers = new Set<CharacterKey>()
      const settle = (
        found: TeamOptRunState & { type: 'done' },
        optionsError?: string,
        completed = false
      ) => {
        const { optionsRunning: _, ...done } = found
        const next: TeamOptRunState & { type: 'done' } = {
          ...done,
          ...(optionsError ? { optionsError } : {}),
          result: completed
            ? {
                ...done.result,
                rankingsComplete:
                  rankedMembers.size === done.result.optimized.length,
              }
            : done.result,
        }
        if (mine()) startTransition(() => setState(next, true))
        else {
          const last = lastRuns.get(key)
          if (last?.type === 'done' && last.savedAt === next.savedAt)
            remember(key, next)
        }
      }
      const startTime = performance.now()
      Object.assign(status.current, initStatus(), { step: undefined })
      setState({ type: 'running', startTime, evaluateOnly })
      try {
        await nextPaint()
        if (cancelled) throw new TeamOptCancelled()
        const team = database.teams.get(teamId)
        const teamOpt = team?.teamOpt ?? initTeamOpt()
        const requirementsKey = inventoryRequirementsKey(database, teamId)
        const inputsKey = damageInputsKey(database, teamId)
        const runGear = captureRunGear(database, teamId)
        const enemy = team && runEnemyOf(team)
        const show = (
          next: TeamOptRunState & { type: 'done' },
          save = false
        ) => {
          if (!mine() || cancelled || teamRoster(database, teamId) !== roster)
            return
          const found: TeamOptRunState & { type: 'done' } = {
            ...next,
            savedAt: shown?.savedAt ?? Date.now(),
          }
          shown = found
          if (save) {
            startTransition(() => setState(found, true))
          } else {
            remember(key, found)
            startTransition(() => {
              if (mounted.current) setStateRaw(found)
            })
          }
        }
        const addOptions = (
          ck: CharacterKey,
          ranked: TeamOptMemberOptions,
          weapons: boolean
        ) => {
          if (!shown) return
          if (weapons) rankedMembers.add(ck)
          const prior = shown.result.options?.[ck]
          show({
            ...shown,
            optionsRunning: true,
            result: {
              ...shown.result,
              rankedMembers: [...rankedMembers],
              options: {
                ...shown.result.options,
                [ck]: {
                  ...ranked,
                  weapons: weapons
                    ? ranked.weapons
                    : (prior?.weapons ?? ranked.weapons),
                },
              },
            },
          })
        }
        const inventory = evaluateOnly
          ? teamOptMembers(database, teamId).filter((member) => !member.isTc)
          : undefined
        const job = {
          teamId,
          gender,
          teamOpt,
          ...(inventory && {
            refreshFrom: {
              builds: Object.fromEntries(
                inventory.map((m) => [m.characterKey, m.artifactIds])
              ),
              weapons: Object.fromEntries(
                inventory
                  .filter((m) => database.weapons.get(m.weaponId))
                  .map((m) => [m.characterKey, m.weaponId])
              ),
              optimized: [],
            },
          }),
          rotation: teamRunRotationForRun(database, gender, i18n, teamId),
          ranking: autoRank,
          attackStates,
          rankingBonusStats,
          maxWorkers,
          lowImpact: window.matchMedia?.('(pointer: coarse)').matches ?? false,
        }
        const updates = {
          onResult: (result: TeamOptResult) => {
            const rotation = result.writtenRotation
            const willRank = autoRank && result.optimized.length > 0
            show(
              {
                type: 'done',
                roster,
                requirementsKey,
                gearKey: runGear(result),
                inputsKey,
                rotationKey:
                  rotation &&
                  playedRotationKey(
                    rotation.text,
                    rotation.opener,
                    rotation.timing,
                    rotation.frameData
                  ),
                result: { ...result, rankingBonusStats },
                seconds: (performance.now() - startTime) / 1000,
                teamOpt,
                rankingBonusStats,
                ...(enemy ? { enemy } : {}),
                ...(willRank ? { optionsRunning: true } : {}),
              },
              true
            )
          },
          onOptions: (ck: CharacterKey, ranked: TeamOptMemberOptions) =>
            addOptions(ck, ranked, true),
          onSetOptions: (ck: CharacterKey, ranked: TeamOptMemberOptions) =>
            addOptions(ck, ranked, false),
          onGearComparisons: (gearComparisons: TeamOptGearComparison[]) => {
            if (shown)
              show({
                ...shown,
                optionsRunning: true,
                result: { ...shown.result, gearComparisons },
              })
          },
        }
        try {
          const worker = startTeamOptWorker(database, job, {
            ...updates,
            onProgress: (next) => {
              if (!cancelled && mine()) Object.assign(status.current, next)
            },
          })
          stopWorker = worker.stop
          await worker.done
        } catch (error) {
          if (!(error instanceof TeamOptWorkerUnavailable) || cancelled)
            throw error
          await runTeamOpt(
            database,
            job,
            status.current,
            updates,
            () => cancelled,
            (next) => {
              stopSolver = next
            }
          )
        }
        if (shown?.optionsRunning) settle(shown, undefined, !cancelled)
      } catch (e) {
        if (shown) {
          const optionsError =
            !cancelled && !(e instanceof TeamOptCancelled)
              ? e instanceof Error
                ? e.message
                : String(e)
              : undefined
          settle(shown, optionsError, false)
          return
        }
        if (!mine()) return
        if (cancelled || e instanceof TeamOptCancelled)
          setState(lastRun(database, teamId))
        else if (e instanceof TeamOptSetRulesUnmet)
          setState({
            type: 'error',
            message: e.message,
            setRulesUnmet: e.characterKeys,
            keptBelow: e.kept,
          })
        else if (e instanceof TeamOptRequirementsUnmet)
          setState({
            type: 'error',
            message: e.message,
            requirementsUnmet: e.shortfalls,
            keptBelow: e.kept,
          })
        else if (e instanceof TeamOptSlotsUnfilled)
          setState({
            type: 'error',
            message: e.message,
            slotsUnfilled: e.slots,
          })
        else {
          const message = (e as Error)?.message ?? `${e}`
          // juanlab: the run's own message in the site's language (it is thrown in English)
          setState({
            type: 'error',
            message:
              message === 'The team could not be computed.'
                ? i18n.t('page_team:teamOpt.run.noTeam', {
                    defaultValue: message,
                  })
                : message,
          })
        }
      } finally {
        stopFollowing()
        if (mine()) cancelRef.current = () => {}
      }
    },
    [database, teamId, gender, i18n, maxWorkers, setState, key]
  )

  /**
   * A result's team to try other equipment on: the run's own, else rebuilt from the saved result
   * (its builds and weapons, no rounds)
   */
  const sessionOf = useCallback(
    (run: TeamOptRunState & { type: 'done' }) => {
      const cached = sessions.get(key)
      const builds = run.result.builds
      if (
        cached?.builds === builds &&
        cached.weapons === run.result.weapons &&
        cached.gender === gender &&
        cached.maxWorkers === maxWorkers &&
        cached.inputsKey === inputsKey &&
        cached.gearKey === gearKey &&
        cached.requirementsKey === requirementsKey
      )
        return cached.session
      const session = openTeamOptSession(
        database,
        {
          teamId,
          gender,
          teamOpt: run.teamOpt,
          rankingBonusStats: run.rankingBonusStats,
          maxWorkers,
        },
        run.result
      ).catch(() => undefined)
      sessions.delete(key)
      sessions.set(key, {
        builds,
        weapons: run.result.weapons,
        inputsKey,
        gearKey,
        requirementsKey,
        gender,
        maxWorkers,
        session,
      })
      if (sessions.size > 3) sessions.delete(sessions.keys().next().value!)
      return session
    },
    [
      database,
      teamId,
      gender,
      maxWorkers,
      key,
      inputsKey,
      gearKey,
      requirementsKey,
    ]
  )

  const rankEquipment = useCallback(
    async (run: Extract<TeamOptRunState, { type: 'done' }>) => {
      if (
        run.optionsRunning ||
        run.result.rankingsComplete ||
        !run.result.optimized.length
      )
        return
      cancelRef.current()
      const id = ++latestRun.current
      const roster = teamRoster(database, teamId)
      const active = () =>
        latestRun.current === id && teamRoster(database, teamId) === roster
      let cancelled = false
      let stop: (() => void) | undefined
      const cancel = () => {
        cancelled = true
        stop?.()
      }
      cancelRef.current = cancel
      const unfollow = database.teams.follow(teamId, () => {
        if (!active()) cancel()
      })
      let found = run.result
      const rankedMembers = new Set(found.rankedMembers)
      setStateRaw({ ...run, optionsRunning: true, optionsError: undefined })
      const publish = (result: TeamOptResult) => {
        if (!active() || cancelled) return
        found = result
        startTransition(() => {
          if (mounted.current)
            setStateRaw({ ...run, result, optionsRunning: true })
        })
      }
      const options = (
        ck: CharacterKey,
        ranked: TeamOptMemberOptions,
        weapons: boolean
      ) => {
        if (weapons) rankedMembers.add(ck)
        const prior = found.options?.[ck]
        publish({
          ...found,
          rankedMembers: [...rankedMembers],
          options: {
            ...found.options,
            [ck]: {
              ...ranked,
              weapons: weapons
                ? ranked.weapons
                : (prior?.weapons ?? ranked.weapons),
            },
          },
        })
      }
      const {
        builds,
        weapons,
        optimized,
        writtenRotation,
        attacks,
        attackStates,
      } = run.result
      const job = {
        teamId,
        gender,
        teamOpt: attacks ? { ...run.teamOpt, attacks } : run.teamOpt,
        rotation: writtenRotation,
        attackStates,
        rankingBonusStats: run.rankingBonusStats,
        maxWorkers,
        lowImpact: window.matchMedia?.('(pointer: coarse)').matches ?? false,
        rankFrom: { builds, weapons, optimized },
      }
      const updates = {
        onProgress: () => {},
        onResult: () => {},
        onOptions: (ck: CharacterKey, ranked: TeamOptMemberOptions) =>
          options(ck, ranked, true),
        onSetOptions: (ck: CharacterKey, ranked: TeamOptMemberOptions) =>
          options(ck, ranked, false),
        onGearComparisons: (gearComparisons: TeamOptGearComparison[]) =>
          publish({ ...found, gearComparisons }),
      }
      let optionsError: string | undefined
      try {
        try {
          const worker = startTeamOptWorker(database, job, updates)
          stop = worker.stop
          await worker.done
        } catch (error) {
          if (!(error instanceof TeamOptWorkerUnavailable) || cancelled)
            throw error
          await runTeamOpt(
            database,
            job,
            initStatus(),
            updates,
            () => cancelled,
            (abort) => {
              stop = abort
            }
          )
        }
        if (!cancelled)
          found = {
            ...found,
            rankingsComplete: rankedMembers.size === optimized.length,
          }
      } catch (error) {
        if (!cancelled)
          optionsError = error instanceof Error ? error.message : String(error)
      } finally {
        unfollow()
        if (active()) {
          setState({ ...run, result: found, optionsError }, true)
          cancelRef.current = () => {}
        }
      }
    },
    [database, gender, maxWorkers, setState, teamId]
  )

  /**
   * Makes a run done elsewhere (a rotation search's) the team's last result, as if the tab had run
   * it now: its rotation is the one written since. Gives back what puts the one before back.
   */
  const adopt = useCallback(
    ({
      result,
      seconds,
      rankingBonusStats,
    }: Pick<
      TeamOptRunState & { type: 'done' },
      'result' | 'seconds' | 'rankingBonusStats'
    >) => {
      const before = lastRun(database, teamId)
      const saved = database.teamOptResults.getRun(teamId)
      ++latestRun.current
      cancelRef.current()
      const team = database.teams.get(teamId)
      setState({
        type: 'done',
        roster: teamRoster(database, teamId),
        requirementsKey: inventoryRequirementsKey(database, teamId),
        gearKey: captureRunGear(database, teamId)(result),
        inputsKey: damageInputsKey(database, teamId),
        rotationKey: runPlayedRotationKey(database, teamId, false),
        result: { ...result, rankingBonusStats },
        seconds,
        teamOpt: team?.teamOpt ?? initTeamOpt(),
        rankingBonusStats,
        ...(team && { enemy: runEnemyOf(team) }),
      })
      return () => {
        setState(before)
        database.teamOptResults.setRun(teamId, saved)
      }
    },
    [database, teamId, setState]
  )

  const cancel = useCallback(() => cancelRef.current(), [])
  const clear = useCallback(() => {
    ++latestRun.current
    cancelRef.current()
    sessions.delete(key)
    database.teamOptResults.setRun(teamId, undefined)
    setState({ type: 'idle' })
  }, [database, teamId, setState, key])
  return {
    state,
    status: status.current,
    run,
    adopt,
    cancel,
    clear,
    requirementsKey,
    gearKey,
    gearChanged,
    inputsKey,
    sessionOf,
    rankEquipment,
  }
}
