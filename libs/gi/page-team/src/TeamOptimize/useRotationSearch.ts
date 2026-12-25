import type { FightEnemy, FightTeam } from '@genshin-optimizer/engine/fight'
import type {
  RotationEditKinds,
  RotationSearchResult,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  allRotationEdits,
  fightObjective,
  mainMember,
  openerPlan,
  RECENT_SHOWN,
  rotationSearchPlayer,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import { rotationWords, templatesForTeam } from '@genshin-optimizer/engine/sim'
import type { BonusStats, RunAttackState } from '@genshin-optimizer/engine/team'
import { tabStartsWithoutEnergy } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { useNumWorkers } from '@genshin-optimizer/gi/ui'
import {
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  type FightScoreOf,
  RECENT_MS,
  type RecentTry,
} from './RotationSearchRows'
import {
  type SearchRun,
  type StaleReason,
  searchBuildsKey,
} from './RotationSearchStatus'
import {
  type SearchFrom,
  useRemembered,
  useSearchMemory,
} from './rotationSearchMemory'
import {
  type FoundOpener,
  type KeptOpener,
  NoFirstBuilds,
  runRotationSearch,
  type SearchStage,
  type SearchView,
} from './rotationSearchRun'
import {
  kqmBuilds,
  kqmSearchSource,
  type RotationSearchBase,
  teamBuilds,
  teamSearchSource,
} from './rotationSearchSource'
import {
  kqmRotationId,
  playedRotationKey,
  useRotationSettings,
} from './rotationStore'
import { kqmRollGains } from './TeamSensitivity'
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
}

/** Any rotation for the team, or only changes to the one written */
export type SearchScope = 'any' | 'yours'

/** How long a search may take (s), from when it has builds to play with */
export const BUDGETS = [30, 120, 300, 900] as const

/** What the last search was set to: the next one starts from it */
let lastKinds: RotationEditKinds = allRotationEdits
let lastBudget: (typeof BUDGETS)[number] = 120

/** A search, as its dialog shows it (kept in `useSearchMemory` when the dialog closes) */
interface RememberedSearch {
  run: SearchRun
  running: boolean
  stage: SearchStage
  view: SearchView
  ended: RotationSearchResult['ended']
  error: 'noBuilds' | { message: string }
  /** The opener found for the best rotation, when it beats the one written */
  opener: FoundOpener
  /** The opener searched for the best rotation when none beat the one written */
  openerKept: KeptOpener
  /** Its fight (`fightObjective`): set as it starts, for its rows' clear times */
  fightScore: FightScoreOf
  /** Who it had on the field, and whether only the rotation written was changed */
  searched: { main: CharacterKey; scope: SearchScope }
  /** The main DPS and scope picked for the next one */
  main: CharacterKey
  scope: SearchScope
}

/** Who is on the field in a team's rotation, else in the likeliest one for it */
export const likelyMain = (
  text: string,
  names: readonly RotationMember[]
): CharacterKey =>
  mainMember(rotationWords(text, names)) ??
  templatesForTeam(names.map((n) => n.characterKey))[0]?.characterKey ??
  names[0].characterKey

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
}: RotationSearchInput) {
  const { i18n } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [maxWorkers] = useNumWorkers()
  const team = tab === 'team'
  const teamOpt = useMemo(
    () => searchSettings(tab, tabTeamOpt),
    [tab, tabTeamOpt]
  )
  const stored = useRotationSettings(team ? teamId : kqmRotationId(teamId))
  const { opener, timing, frameData } = savedOverride ?? stored

  const memory = useSearchMemory<RememberedSearch>(`${tab}:${teamId}`)
  const [run, setRun] = useRemembered(memory, 'run')
  const [running, setRunning] = useRemembered(memory, 'running')
  const [stage, setStage] = useRemembered(memory, 'stage')
  const [view, setView] = useRemembered(memory, 'view')
  const [ended, setEnded] = useRemembered(memory, 'ended')
  const [error, setError] = useRemembered(memory, 'error')
  const [found, setFound] = useRemembered(memory, 'opener')
  const [kept, setKept] = useRemembered(memory, 'openerKept')
  const [fightScore, setFightScore] = useRemembered(memory, 'fightScore')
  const [searched, setSearched] = useRemembered(memory, 'searched')
  const [pickedMain, setMain] = useRemembered(memory, 'main')
  const [pickedScope, setScope] = useRemembered(memory, 'scope')
  const [budget, setBudgetNow] = useState(lastBudget)
  const [kinds, setKindsNow] = useState(lastKinds)
  const [threads, setThreads] = useState(0)
  /** The rotations (or openers) just played, newest first, shown while it searches */
  const [recent, setRecent] = useState<RecentTry[]>([])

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
    base.rotationKey === playedRotationKey(text, opener, timing, frameData)
      ? base
      : undefined
  const { source, findBuilds } = useMemo(() => {
    const args = {
      database,
      gender,
      teamId,
      names,
      saved: { opener, timing, frameData },
      attackStates: () => attackStates?.current ?? undefined,
    }
    if (tab === 'kqm') {
      const own = current?.tab === 'kqm' ? current : undefined
      return {
        source:
          own &&
          kqmSearchSource({
            ...args,
            i18n,
            teamOpt: own.teamOpt,
            result: own.result,
            gains: kqmRollGains(own.result),
          }),
        findBuilds: kqmBuilds({ ...args, i18n, teamOpt }),
      }
    }
    const own = current?.tab === 'team' ? current : undefined
    const teamArgs = {
      ...args,
      rankingBonusStats: () => rankingBonusStats?.current ?? undefined,
      maxWorkers,
    }
    return {
      source:
        own &&
        teamSearchSource({
          ...teamArgs,
          teamOpt: own.teamOpt,
          liveTeamOpt: teamOpt,
          result: own.result,
        }),
      findBuilds: teamBuilds({ ...teamArgs, teamOpt }),
    }
  }, [
    tab,
    current,
    teamOpt,
    database,
    gender,
    i18n,
    teamId,
    names,
    opener,
    timing,
    frameData,
    attackStates,
    rankingBonusStats,
    maxWorkers,
  ])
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

  const stop = useCallback(() => {
    if (memory.token) memory.token.cancelled = true
  }, [memory])
  useEffect(() => stop, [stop])

  /**
   * Openers are searched for too, and how they play (`openerPlan`): one is written, the fight
   * starts with no energy, or the rotations are counted from the start
   */
  const openers = openerPlan(
    timing,
    opener,
    tabStartsWithoutEnergy(database, teamId, !team, teamOpt)
  )
  /** What a search would start from now */
  const fromNow = useMemo<SearchFrom>(
    () => ({
      seed: text,
      opener,
      settings: JSON.stringify([timing, frameData]),
      builds: base ? searchBuildsKey(base) : '',
    }),
    [text, opener, timing, frameData, base]
  )

  const start = () => {
    stop()
    const token = { cancelled: false }
    memory.token = token
    memory.from = fromNow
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
    setFound(undefined)
    setKept(undefined)
    setRecent([])
    setThreads(0)
    setSearched({ main, scope })
    setRun({ start: Date.now() })
    setRunning(true)
    const shown = fight?.current
    const score = shown ? fightObjective(shown.enemy, shown.team) : undefined
    setFightScore(() => score)
    let tries: RecentTry[] = []
    let triedAt = 0
    runRotationSearch({
      playerWith: (setup) => rotationSearchPlayer(database, setup),
      names,
      main,
      written: text.trim() ? text : undefined,
      only: scope === 'yours' ? kinds : undefined,
      source,
      buildSeconds: current?.seconds,
      findBuilds,
      fight: score,
      openers,
      seconds: budget,
      pause: yieldToPage,
      isCancelled: () => token.cancelled,
      onStage: live((next) => {
        setStage(next)
        if (next.phase !== 'search') setRecent([])
      }),
      onStarted: live(() => setRun({ start: Date.now(), budget })),
      onView: live(setView),
      onTried: live((tried) =>
        setRecent(tried.map(({ estimate: dps, ...r }) => ({ ...r, dps })))
      ),
      onThreads: live(setThreads),
      onOpenerTrying: live((tried, dps) => {
        tries = [{ text: tried, dps, first: true }, ...tries].slice(
          0,
          RECENT_SHOWN
        )
        const now = Date.now()
        if (now - triedAt < RECENT_MS) return
        triedAt = now
        setRecent(tries)
      }),
    })
      .then(
        live(({ ended, opener, openerKept, ...found }) => {
          setView(found)
          setEnded(ended)
          setFound(opener)
          setKept(openerKept)
        })
      )
      .catch(
        live((e: unknown) => {
          if (e instanceof NoFirstBuilds) setError('noBuilds')
          else if (!token.cancelled) {
            console.error(e)
            setError({ message: String((e as Error)?.message ?? e) })
          }
        })
      )
      .finally(
        live(() => {
          setThreads(0)
          setRun((r) => r && { ...r, end: Date.now() })
          setRunning(false)
          setStage(undefined)
          setRecent([])
        })
      )
  }

  // (a search kept from before the tab changed: shown, and said to be from before)
  const { from } = memory
  const stale: StaleReason | undefined =
    !run || running || !from
      ? undefined
      : from.seed !== fromNow.seed || from.opener !== fromNow.opener
        ? text !== from.seed && view?.found.some((r) => r.text === text)
          ? 'used'
          : 'rotation'
        : from.builds !== fromNow.builds
          ? 'builds'
          : from.settings !== fromNow.settings
            ? 'settings'
            : undefined
  const staleFrom = useMemo(
    () =>
      stale === 'rotation' && from?.seed.trim()
        ? rotationWords(from.seed, names)
        : undefined,
    [stale, from, names]
  )

  const setBudget = useCallback((seconds: number) => {
    lastBudget = seconds as (typeof BUDGETS)[number]
    setBudgetNow(lastBudget)
  }, [])
  const setKinds = useCallback((next: RotationEditKinds) => {
    lastKinds = next
    setKindsNow(next)
  }, [])
  // (the settings column stays put while a search reports progress)
  const latest = useRef(start)
  latest.current = start
  return {
    settings: { main, scope, canKeep, budget, kinds },
    setMain,
    setScope,
    setBudget,
    setKinds,
    start: useCallback(() => latest.current(), []),
    stop,
    /** The builds of the last run, when they are for the rotation written */
    source,
    /** Energy Recharge requirements are typed in: what a rotation needs is not priced */
    manualEr: team
      ? teamOpt.energySource === 'manual'
      : teamOpt.kqm?.energySource !== 'calculator',
    openers,
    opener,
    run,
    running: !!running,
    stage,
    threads,
    recent,
    view,
    ended,
    error,
    searched,
    found,
    kept,
    fightScore,
    stale,
    staleFrom,
  }
}
