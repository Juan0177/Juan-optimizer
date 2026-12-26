import type { FightEnemy, FightTeam } from '@genshin-optimizer/engine/fight'
import {
  kqmBuildThreads,
  kqmBuildThreadsAuto,
  kqmRunner,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  RotationEditKinds,
  RotationSearchResult,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  allRotationEdits,
  climbThread,
  fightObjective,
  fightStart,
  mainMember,
  openerTiming,
  rotationSearchPool,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import {
  firstRotations,
  openerCounted,
  rotationWords,
} from '@genshin-optimizer/engine/sim'
import type { BonusStats, RunAttackState } from '@genshin-optimizer/engine/team'
import { tabStartsWithoutEnergy } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { useNumWorkers } from '@genshin-optimizer/gi/ui'
import {
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { searchSettingsKey } from './foundRotation'
import { likelyMain } from './likelyMain'
import {
  type SearchRun,
  type StaleReason,
  searchBuildsKey,
} from './RotationSearchStatus'
import { withOpenerCounted } from './RotationTiming'
import {
  type SearchFrom,
  useRemembered,
  useSearchMemory,
} from './rotationSearchMemory'
import { NoFirstBuilds, runRotationSearch } from './rotationSearchRun'
import {
  kqmBuilds,
  kqmSearchSource,
  type RotationPlayed,
  type RotationSearchBase,
  type TabRotation,
  teamBuilds,
  teamSearchSource,
} from './rotationSearchSource'
import type {
  FoundRotation,
  SearchStage,
  SearchView,
  TriedNow,
} from './rotationSearchView'
import {
  kqmRotationId,
  playedRotationKey,
  useRotationSettings,
} from './rotationStore'
import type { RunFailure } from './runFailure'
import { runFailureOf } from './runFailure'
import { yieldToPage } from './yieldToPage'

/** The fight against the tab's enemy shown: what a search scores rotations' clear times with */
export interface SearchFight {
  enemy: FightEnemy
  team: FightTeam
}

/** What a search is for: a tab's team, its rotation if one is written, and its last run's builds */
export interface RotationSearchInput {
  tab: RotationSearchBase['tab']
  teamId: string
  /** The rotation written; empty: none is */
  text: string
  names: RotationMember[]
  /** The builds the tab shows, unless something changed since they were found */
  base?: RotationSearchBase
  /** The tab's settings now: those its builds are found with */
  teamOpt: TeamOpt
  /** What a run adds now: the states every attack gets (Wolf's Gravestone's uptime)… */
  attackStates?: RefObject<readonly RunAttackState[] | undefined>
  /** …and the bonus stats Team optimize ranks builds with */
  rankingBonusStats?: RefObject<
    Partial<Record<CharacterKey, BonusStats>> | undefined
  >
  /** The fight against the tab's enemy shown: a search ranks rotations by their clear time */
  fight?: RefObject<SearchFight | undefined>
  /** The writer's own rotation settings, when it is opened from there */
  savedOverride?: {
    opener: string
    timing: RotationTimingSettings
    frameData: FrameData
  }
  /** Counts and plays rotations otherwise, in the tab too (in the writer, when opened from there) */
  onTiming: (timing: RotationTimingSettings) => void
}

/** Any rotation for the team, or only changes to the one written */
export type SearchScope = 'any' | 'yours'

/** How long a search may take (s), from when it has builds to play with */
export const BUDGETS = [30, 120, 300, 900] as const

/** A rotation of the list as the tab is to use it */
export interface UsedRotation {
  rotation: FoundRotation
  /** The tab's rotation settings the search played with */
  saved: TabRotation
  /** Its builds are still for the tab's settings: the tab takes them too */
  withBuilds: boolean
}

/** What the last search was set to: the next one starts from it */
let lastKinds: RotationEditKinds = allRotationEdits
let lastBudget: (typeof BUDGETS)[number] = 120

/** How long a fight lasts where the tab's ER calculator doesn't say (s), as it starts out */
const FIGHT_SECONDS = 90

/** A search, as its dialog shows it (kept in `useSearchMemory` when the dialog closes) */
interface RememberedSearch {
  run: SearchRun
  running: boolean
  stage: SearchStage
  view: SearchView
  ended: RotationSearchResult['ended']
  /** Why it found none */
  error: RunFailure
  /** Who it had on the field, whether only the rotation written was changed, and its settings */
  searched: { main: CharacterKey; scope: SearchScope; saved: TabRotation }
  /** The main DPS and scope picked for the next one */
  main: CharacterKey
  scope: SearchScope
  /** Where the tab has no first rotation: whether those found are to be counted (as by default) */
  countsFirst: boolean
}

/**
 * The settings a tab's builds are found with: a KQM tab that never chose has Automatic ER, which
 * a rotation used there turns on (`kqmEnergyUpdate`)
 */
export const searchSettings = (
  tab: RotationSearchBase['tab'],
  teamOpt: TeamOpt
): TeamOpt =>
  tab === 'kqm' && !teamOpt.kqm?.energySource
    ? {
        ...teamOpt,
        kqm: {
          ...(teamOpt.kqm ?? defaultTeamOptKqm),
          energySource: 'calculator',
        },
      }
    : teamOpt

/** Cores and memory (GB, as the browser rounds it) it takes to do two things at once */
const BOTH_CORES = 6
const BOTH_MEMORY = 8
/** The threads Team optimize's builds are found with beside a search's plays, at least */
const TEAM_THREADS = 4

/**
 * How a search's threads are shared while builds are found: the KQM run's few have their own cores,
 * Team optimize's take what `plays` leaves; where there is not room for both, nothing is played
 * meanwhile
 */
function sharedThreads(
  tab: RotationSearchBase['tab'],
  plays: number,
  most: number
) {
  const { hardwareConcurrency: cores = 4, deviceMemory: memory = BOTH_MEMORY } =
    navigator as Navigator & { deviceMemory?: number }
  const free = Math.max(1, cores - 1)
  if (cores < BOTH_CORES || memory < BOTH_MEMORY)
    return { beside: { threads: 0, letGo: true }, builds: Math.min(most, free) }
  const builds =
    tab === 'kqm'
      ? (kqmBuildThreads() ?? kqmBuildThreadsAuto())
      : Math.min(most, Math.max(TEAM_THREADS, free - plays))
  return {
    beside: { threads: Math.max(1, Math.min(plays, free - builds)) },
    builds,
  }
}

/**
 * A tab's rotation search as its dialog shows it: its settings, the search running or the last one
 * (kept when the dialog closes), and what changed in the tab since
 */
export function useRotationSearch({
  tab,
  teamId,
  text,
  names,
  base,
  teamOpt: tabTeamOpt,
  attackStates,
  rankingBonusStats,
  fight,
  savedOverride,
  onTiming,
}: RotationSearchInput) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [maxWorkers] = useNumWorkers()
  // (its enemy and game mode are changed in the dialog too)
  useTeam(teamId)
  const team = tab === 'team'
  const teamOpt = useMemo(
    () => searchSettings(tab, tabTeamOpt),
    [tab, tabTeamOpt]
  )
  const memory = useSearchMemory<RememberedSearch>(tab, teamId)
  const [countsFirst = true, setCountsFirst] = useRemembered(
    memory,
    'countsFirst'
  )
  const stored = useRotationSettings(team ? teamId : kqmRotationId(teamId))
  const { opener, timing: tabTiming, frameData } = savedOverride ?? stored
  const hasOpener = !!opener.trim()
  /** The first rotation is counted: as the tab's own is, where it has one */
  const counted =
    firstRotations(tabTiming) !== undefined &&
    (hasOpener ? openerCounted(tabTiming) : countsFirst)
  const timing = useMemo(
    () => openerTiming(tabTiming, { text: opener, counted }),
    [tabTiming, opener, counted]
  )
  const saved = useMemo<TabRotation>(
    () => ({ opener, timing, frameData }),
    [opener, timing, frameData]
  )
  const zeroEnergy = tabStartsWithoutEnergy(database, teamId, !team, teamOpt)
  const startOf = useMemo(
    () => fightStart(timing, zeroEnergy),
    [timing, zeroEnergy]
  )

  const [run, setRun] = useRemembered(memory, 'run')
  const [running, setRunning] = useRemembered(memory, 'running')
  const [stage, setStage] = useRemembered(memory, 'stage')
  const [view, setView] = useRemembered(memory, 'view')
  const [ended, setEnded] = useRemembered(memory, 'ended')
  const [error, setError] = useRemembered(memory, 'error')
  const [searched, setSearched] = useRemembered(memory, 'searched')
  const [pickedMain, setMain] = useRemembered(memory, 'main')
  const [pickedScope, setScope] = useRemembered(memory, 'scope')
  const [budget, setBudgetNow] = useState(lastBudget)
  const [kinds, setKindsNow] = useState(lastKinds)
  /** The rotations just played, newest first, shown while it searches */
  const [recent, setRecent] = useState<TriedNow[]>([])

  const ownMain = useMemo(
    () => mainMember(rotationWords(text, names)),
    [text, names]
  )
  const main =
    pickedMain && names.some((n) => n.characterKey === pickedMain)
      ? pickedMain
      : likelyMain(text, names)
  // (another main DPS's rotation is another rotation)
  const canKeep = !!ownMain && ownMain === main
  const scope: SearchScope = canKeep ? (pickedScope ?? 'any') : 'any'

  /** The builds shown, when they are for the rotation as it is written now */
  const current =
    base?.rotationKey &&
    base.rotationKey === playedRotationKey(text, opener, tabTiming, frameData)
      ? base
      : undefined
  /** The last run's builds, when they are for the rotation written */
  const source = useMemo(() => {
    const args = { database, gender, teamId, names, saved }
    if (current?.tab === 'kqm')
      return kqmSearchSource({
        ...args,
        teamOpt: current.teamOpt,
        result: current.result,
      })
    if (current?.tab === 'team')
      return teamSearchSource({
        ...args,
        teamOpt: current.teamOpt,
        liveTeamOpt: teamOpt,
        result: current.result,
      })
    return undefined
  }, [current, teamOpt, database, gender, teamId, names, saved])
  // (what Energy Recharge costs the builds takes a long step: worked out while the dialog waits,
  // not after Search; kept with the result)
  useEffect(() => {
    if (!source || typeof window === 'undefined') return undefined
    const work = () => void source.prices(yieldToPage).catch(() => undefined)
    if (!window.requestIdleCallback) {
      const id = window.setTimeout(work, 500)
      return () => clearTimeout(id)
    }
    const id = window.requestIdleCallback(work, { timeout: 2000 })
    return () => window.cancelIdleCallback(id)
  }, [source])

  const cancel = useCallback(() => {
    if (memory.token) memory.token.cancelled = true
  }, [memory])
  useEffect(() => cancel, [cancel])
  const stop = useCallback(() => {
    const { token, values } = memory
    const isTrying =
      values.stage?.phase === 'search' || values.stage?.phase === 'starting'
    if (!token || token.stopped || !isTrying) return cancel()
    token.stopped = true
    setStage({ phase: 'finishing' })
  }, [memory, cancel, setStage])

  /** What a search would start from now */
  const fromNow = (): SearchFrom => ({
    seed: text,
    opener: opener.trim(),
    settings: searchSettingsKey(database, teamId, tab, saved),
    counted,
    builds: base ? searchBuildsKey(base) : '',
  })

  const start = () => {
    cancel()
    const token = { stopped: false, cancelled: false }
    memory.token = token
    memory.from = fromNow()
    /** (one that a later search replaced says nothing more) */
    const live =
      <T extends unknown[]>(tell: (...args: T) => void) =>
      (...args: T) => {
        if (memory.token === token) tell(...args)
      }
    setView(undefined)
    setEnded(undefined)
    setError(undefined)
    setStage(undefined)
    setRecent([])
    setSearched({ main, scope, saved })
    setRun({ start: Date.now() })
    setRunning(true)
    const pool = rotationSearchPool(database)
    const thread = climbThread()
    const { beside, builds } = sharedThreads(tab, pool.threads(), maxWorkers)
    const args = {
      database,
      gender,
      teamId,
      names,
      teamOpt,
      saved,
      attackStates: () => attackStates?.current ?? undefined,
    }
    const runner = team ? undefined : kqmRunner(database, !beside.letGo)
    const shown = fight?.current
    const calculator = team
      ? teamOpt.energyCalculator
      : teamOpt.kqm?.energyCalculator
    runRotationSearch({
      pool,
      thread,
      names,
      main,
      written: text.trim()
        ? {
            text,
            opener: { text: opener.trim(), counted },
          }
        : undefined,
      only: scope === 'yours' ? kinds : undefined,
      start: startOf,
      fightSeconds: calculator?.clearTime ?? FIGHT_SECONDS,
      source,
      buildSeconds: current?.seconds,
      findBuilds: runner
        ? kqmBuilds({ ...args, runner })
        : teamBuilds({
            ...args,
            rankingBonusStats: () => rankingBonusStats?.current ?? undefined,
            maxWorkers: { alone: maxWorkers, beside: builds },
          }),
      beside,
      fight: shown
        ? fightObjective(
            shown.enemy,
            shown.team,
            firstRotations(timing) !== undefined
          )
        : undefined,
      seconds: budget,
      pause: yieldToPage,
      isStopped: () => token.stopped,
      isCancelled: () => token.cancelled,
      // (told to stop, it only finishes)
      onStage: live((next) => token.stopped || setStage(next)),
      onStarted: live(() => setRun({ start: Date.now(), budget })),
      onView: live(setView),
      onTried: live(setRecent),
    })
      .finally(() => {
        pool.release()
        thread.release()
        runner?.release()
      })
      .then(
        live(({ ended, ...found }) => {
          setView(found)
          setEnded(ended)
        })
      )
      .catch(
        live((e: unknown) => {
          if (e instanceof NoFirstBuilds) setError(e.failure)
          else if (!token.cancelled) {
            console.error(e)
            setError(runFailureOf(e))
          }
        })
      )
      .finally(
        live(() => {
          setRun((r) => r && { ...r, end: Date.now() })
          setRunning(false)
          setStage(undefined)
          setRecent([])
        })
      )
  }

  const inUse = useCallback(
    (r: RotationPlayed) => {
      const own = r.opener?.text ?? ''
      return (
        r.text === text &&
        own === opener.trim() &&
        (!own || !!r.opener?.counted === counted)
      )
    },
    [text, opener, counted]
  )

  // (a search kept from before the tab changed: shown, and said to be from before)
  const { from } = memory
  let stale: StaleReason | undefined
  if (run && !running && from) {
    const now = fromNow()
    if (from.settings !== now.settings || from.counted !== now.counted)
      stale = 'settings'
    else if (from.seed !== now.seed || from.opener !== now.opener)
      stale = view?.found.some(inUse) ? 'used' : 'rotation'
    else if (from.builds !== now.builds) stale = 'builds'
  }
  const staleFrom = useMemo(
    () =>
      stale === 'rotation' && from?.seed.trim()
        ? rotationWords(from.seed, names)
        : undefined,
    [stale, from, names]
  )
  const isOther = stale === 'settings'
  const usedOf = useCallback(
    (rotation: FoundRotation): UsedRotation => ({
      rotation,
      saved: isOther || !searched ? saved : searched.saved,
      withBuilds: !!rotation.run && !isOther,
    }),
    [isOther, searched, saved]
  )

  const setBudget = useCallback((seconds: number) => {
    lastBudget = seconds as (typeof BUDGETS)[number]
    setBudgetNow(lastBudget)
  }, [])
  const setKinds = useCallback((next: RotationEditKinds) => {
    lastKinds = next
    setKindsNow(next)
  }, [])
  const setCounted = (isCounted: boolean) =>
    hasOpener
      ? onTiming(withOpenerCounted(tabTiming, isCounted))
      : setCountsFirst(isCounted)
  // (the settings column stays put while a search reports progress)
  const latest = useRef({ start, onTiming, setCounted })
  latest.current = { start, onTiming, setCounted }
  return {
    settings: {
      main,
      scope,
      canKeep,
      timing: tabTiming,
      counted,
      budget,
      kinds,
    },
    setMain,
    setScope,
    /** Counts and plays rotations otherwise, in the tab too */
    setTiming: useCallback(
      (next: RotationTimingSettings) => latest.current.onTiming(next),
      []
    ),
    setCounted: useCallback(
      (isCounted: boolean) => latest.current.setCounted(isCounted),
      []
    ),
    setBudget,
    setKinds,
    start: useCallback(() => latest.current.start(), []),
    /**
     * Stops the search once the best one's builds are found; again, or with nothing tried yet, at
     * once
     */
    stop,
    /** Stops it at once */
    cancel,
    source,
    /** Energy Recharge requirements are typed in: what a rotation needs is not priced */
    manualEr: team
      ? teamOpt.energySource === 'manual'
      : teamOpt.kqm?.energySource !== 'calculator',
    opener,
    /** How the tab's fight begins */
    fightStart: startOf,
    run,
    running: !!running,
    stage,
    recent,
    view,
    ended,
    error,
    searched,
    stale,
    staleFrom,
    /** Whether the tab has a rotation now, its first rotation too */
    inUse,
    usedOf,
  }
}
