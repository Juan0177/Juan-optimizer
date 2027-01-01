import type {
  BurstPaces,
  RotationEditKinds,
  RotationSearchResult,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  allRotationEdits,
  fightStart,
  likelyMain,
  mainMember,
  openerTiming,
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
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import type {
  FoundRotation,
  RotationPlayed,
  RotationSearchBase,
  RunFailure,
  SearchFight,
  SearchOutcome,
  SearchStage,
  SearchView,
  TabRotation,
  TriedNow,
} from '@genshin-optimizer/gi/rotation-search'
import {
  fixedBursts,
  kqmSearchSource,
  LONGEST_ROTATION,
  loggedFailure,
  NoFirstBuilds,
  searchSettings,
  startRotationSearch,
  teamSearchSource,
  whyOf,
  yieldToPage,
} from '@genshin-optimizer/gi/rotation-search'
import { holdDatabases, useNumWorkers } from '@genshin-optimizer/gi/ui'
import { countRun } from '@genshin-optimizer/gi/usage'
import {
  type RefObject,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { searchSettingsKey } from './foundRotation'
import {
  type SearchRun,
  type StaleReason,
  searchBuildsKey,
} from './RotationSearchStatus'
import { withOpenerCounted } from './RotationTiming'
import {
  type SearchFrom,
  type SearchMemory,
  searchMemory,
  useRemembered,
  useSearchMemory,
} from './rotationSearchMemory'
import {
  kqmRotationId,
  playedRotationKey,
  useRotationSettings,
} from './rotationStore'
import type { BUDGETS, LENGTHS, TeamChoices } from './searchChoices'
import {
  chooseForSearches,
  keepAsOwn,
  takenOver,
  useSearchChoices,
} from './searchChoices'
import {
  chosenIn,
  isUsualFight,
  setTeamFight,
  withChoices,
} from './teamChoices'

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

/** A rotation of the list as the tab is to use it */
export interface UsedRotation {
  rotation: FoundRotation
  /** The tab's rotation settings the search played with */
  saved: TabRotation
  /** Its builds are still for the tab's settings: the tab takes them too */
  withBuilds: boolean
}

/** What the last search could change of a rotation written: the next one starts from it */
let lastKinds: RotationEditKinds = allRotationEdits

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
  searched: {
    main: CharacterKey
    scope: SearchScope
    /** The longest one it looked for (s); none: any length */
    longest?: number
    /** How often it was told members use their Bursts; none: it was not */
    bursts?: BurstPaces
    saved: TabRotation
  }
  /** The main DPS, scope and Bursts picked for the next one */
  main: CharacterKey
  scope: SearchScope
  bursts: BurstPaces
  /** Where the tab has no first rotation: whether those found are to be counted (as by default) */
  countsFirst: boolean
}

/** The builds of what these many searches found are kept: megabytes for each rotation */
const WITH_BUILDS = 3
/** The searches that have them, the last one first */
let withBuilds: SearchMemory<RememberedSearch>[] = []

/** Keeps the builds a search finds; the ones before the last few keep only their rotations */
function keepBuilds(memory: SearchMemory<RememberedSearch>) {
  withBuilds = [memory, ...withBuilds.filter((m) => m !== memory)]
  const isShown = ({ values, setters }: SearchMemory<RememberedSearch>) =>
    !!values.running || Object.keys(setters).length > 0
  const old = withBuilds.slice(WITH_BUILDS).filter((m) => !isShown(m))
  withBuilds = withBuilds.filter((m) => !old.includes(m))
  const bare = ({ run: _, ...rotation }: FoundRotation) => rotation
  for (const { values } of old)
    if (values.view)
      values.view = {
        ...values.view,
        found: values.view.found.map(bare),
        yours: values.view.yours && bare(values.view.yours),
      }
}

/** Keeps a KQM search run elsewhere (a version's) as its tab's last one: the dialog shows it there */
export function rememberSearch(
  database: ArtCharDatabase,
  {
    teamId,
    text,
    saved,
    main,
    counted,
    run,
    outcome: { ended, ...view },
  }: {
    teamId: string
    /** The rotation it started from, `saved` its first rotation and timing */
    text: string
    saved: TabRotation
    main: CharacterKey
    counted: boolean
    run: SearchRun
    outcome: SearchOutcome
  }
) {
  const memory = searchMemory<RememberedSearch>('kqm', teamId)
  if (memory.values.running) return
  memory.from = {
    seed: text,
    opener: saved.opener.trim(),
    settings: searchSettingsKey(database, teamId, 'kqm', saved),
    counted,
    builds: '',
  }
  memory.values = {
    ...memory.values,
    run,
    view,
    ended,
    main,
    searched: { main, scope: 'any', longest: LONGEST_ROTATION, saved },
    error: undefined,
  }
  keepBuilds(memory)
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
  const rid = team ? teamId : kqmRotationId(teamId)
  const choices = useSearchChoices()
  const { last } = choices
  const teamOpt = useMemo(
    () => searchSettings(tab, tabTeamOpt),
    [tab, tabTeamOpt]
  )
  const memory = useSearchMemory<RememberedSearch>(tab, teamId)
  const [countsFirst = last.isCounted ?? true, setCountsFirst] = useRemembered(
    memory,
    'countsFirst'
  )
  const stored = useRotationSettings(rid)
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
  /** The settings that are the team's, as it has them now… */
  const calculator = (team ? teamOpt : teamOpt.kqm)?.energyCalculator
  const has = useMemo(
    () => chosenIn({ calculator, zeroEnergy, timing: tabTiming }),
    [calculator, zeroEnergy, tabTiming]
  )
  /** …and the last search's where none were chosen for it: it takes them with its next search */
  const taken = useMemo(
    () => takenOver(choices, rid, has, isUsualFight(calculator)),
    [choices, rid, has, calculator]
  )
  const shown = useMemo<TeamChoices>(() => ({ ...has, ...taken }), [has, taken])
  const shownTiming = useMemo(
    () => withChoices(tabTiming, taken, hasOpener && last.isCounted),
    [tabTiming, taken, hasOpener, last.isCounted]
  )
  const shownCounted =
    firstRotations(shownTiming) !== undefined &&
    (hasOpener ? openerCounted(shownTiming) : countsFirst)
  const startOf = useMemo(
    () =>
      fightStart(
        openerTiming(shownTiming, { text: opener, counted: shownCounted }),
        !shown.isFull
      ),
    [shownTiming, opener, shownCounted, shown.isFull]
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
  const [pickedBursts, setBursts] = useRemembered(memory, 'bursts')
  const { budget = 120, length = LONGEST_ROTATION } = last
  const [kinds, setKindsNow] = useState(lastKinds)
  /** The rotations just played, newest first, shown while it searches */
  const [recent, setRecent] = useState<TriedNow[]>([])

  const ownMain = useMemo(
    () => mainMember(rotationWords(text, names)),
    [text, names]
  )
  // (one picked or searched with before may have left the team since)
  const memberOf = (key?: CharacterKey) =>
    names.find((n) => n.characterKey === key)
  const searchedMain = memberOf(searched?.main)
  const main =
    memberOf(pickedMain)?.characterKey ??
    (view?.found.some((r) => r.text === text)
      ? searchedMain?.characterKey
      : undefined) ??
    likelyMain(text, names)
  // (another main DPS's rotation is another rotation)
  const canKeep = !!ownMain && ownMain === main
  const scope: SearchScope = canKeep ? (pickedScope ?? 'any') : 'any'
  const fixed = useMemo(() => fixedBursts(tab, teamOpt), [tab, teamOpt])
  const bursts = useMemo<BurstPaces>(
    () =>
      Object.fromEntries(
        names.flatMap(({ characterKey: key }) => {
          const pace = pickedBursts?.[key]
          return pace && fixed?.[key] === undefined ? [[key, pace]] : []
        })
      ),
    [names, pickedBursts, fixed]
  )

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

  /** What the team takes over before its search can start */
  const [waitsFor, setWaitsFor] = useState<TeamChoices>()
  const start = () => {
    chooseForSearches({
      ...shown,
      length,
      budget,
      ...(shown.rotations && { isCounted: shownCounted }),
    })
    if (shown.rotations && !hasOpener) setCountsFirst(shownCounted)
    keepAsOwn(rid, ['mode', 'isFull', 'rotations', 'skill'])
    if (!Object.keys(taken).length) return startNow()
    setTeamFight(database, teamId, tab, taken)
    if (shownTiming !== tabTiming) onTiming(shownTiming)
    setWaitsFor(shown)
  }
  const startNow = () => {
    setWaitsFor(undefined)
    cancel()
    const token = { stopped: false, cancelled: false }
    memory.token = token
    memory.from = fromNow()
    /**
     * (one that a later search replaced says nothing more; what one says never holds up what is
     * pressed or typed meanwhile)
     */
    const live =
      <T extends unknown[]>(tell: (...args: T) => void) =>
      (...args: T) => {
        if (memory.token === token) startTransition(() => tell(...args))
      }
    setView(undefined)
    setEnded(undefined)
    setError(undefined)
    setStage(undefined)
    setRecent([])
    const longest = scope === 'yours' ? undefined : length || undefined
    const paces =
      scope === 'any' && Object.keys(bursts).length ? bursts : undefined
    setSearched({ main, scope, longest, bursts: paces, saved })
    setRun({ start: Date.now() })
    setRunning(true)
    keepBuilds(memory)
    const endRun = countRun('rotation-search')
    const letGo = holdDatabases()
    startRotationSearch({
      database,
      gender,
      tab,
      teamId,
      names,
      teamOpt,
      text,
      counted,
      saved,
      maxWorkers,
      attackStates: () => attackStates?.current ?? undefined,
      rankingBonusStats: () => rankingBonusStats?.current ?? undefined,
      fight: fight?.current ?? undefined,
      main,
      only: scope === 'yours' ? kinds : undefined,
      longest,
      bursts: paces,
      source,
      buildSeconds: current?.seconds,
      seconds: budget,
      isStopped: () => token.stopped,
      isCancelled: () => token.cancelled,
      // (told to stop, it only finishes)
      onStage: live((next) => {
        if (!token.stopped) setStage(next)
      }),
      onStarted: live(() => setRun({ start: Date.now(), budget })),
      onView: live(setView),
      onTried: live(setRecent),
    })
      .finally(letGo)
      .then(
        live(({ ended, ...found }) => {
          endRun(ended === 'cancelled' ? 'stopped' : 'done')
          setView(found)
          setEnded(ended)
        })
      )
      .catch(
        live((e: unknown) => {
          const isKnown = e instanceof NoFirstBuilds
          if (!isKnown && token.cancelled) return
          const failure = isKnown ? e.failure : loggedFailure(e)
          endRun('failed', whyOf(failure))
          setError(failure)
        })
      )
      .finally(() => endRun('stopped'))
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
  const otherMain =
    !running &&
    view?.found.length &&
    searchedMain &&
    searchedMain.characterKey !== main
      ? { before: searchedMain.name, now: memberOf(main)?.name ?? main }
      : undefined
  const isOther = stale === 'settings'
  const usedOf = useCallback(
    (rotation: FoundRotation): UsedRotation => ({
      rotation,
      saved: isOther || !searched ? saved : searched.saved,
      withBuilds: !!rotation.run && !isOther,
    }),
    [isOther, searched, saved]
  )

  const setBudget = useCallback(
    (seconds: number) =>
      chooseForSearches({ budget: seconds as (typeof BUDGETS)[number] }),
    []
  )
  const setLength = useCallback(
    (seconds: number) =>
      chooseForSearches({ length: seconds as (typeof LENGTHS)[number] }),
    []
  )
  const setKinds = useCallback((next: RotationEditKinds) => {
    lastKinds = next
    setKindsNow(next)
  }, [])
  const setCounted = (isCounted: boolean) => {
    chooseForSearches({ isCounted })
    if (hasOpener) onTiming(withOpenerCounted(shownTiming, isCounted))
    else setCountsFirst(isCounted)
  }
  const setTiming = (next: RotationTimingSettings) => {
    const { rotations, skill } = chosenIn({ timing: next, zeroEnergy })
    if (rotations !== shown.rotations) {
      chooseForSearches({ rotations })
      keepAsOwn(rid, ['rotations'])
    }
    if (skill !== shown.skill) {
      chooseForSearches({ skill })
      keepAsOwn(rid, ['skill'])
    }
    onTiming(next)
  }
  // (the settings column stays put while a search reports progress)
  const own = { start, startNow, setTiming, setCounted }
  const latest = useRef(own)
  latest.current = own
  const isReady =
    !!waitsFor &&
    (Object.keys(has) as (keyof TeamChoices)[]).every(
      (key) => has[key] === waitsFor[key]
    )
  useEffect(() => {
    if (isReady) latest.current.startNow()
  }, [isReady])
  return {
    settings: {
      main,
      scope,
      canKeep,
      timing: shownTiming,
      counted: shownCounted,
      mode: shown.mode,
      isFull: shown.isFull,
      budget,
      length,
      bursts,
      fixedBursts: fixed,
      kinds,
    },
    setMain,
    setScope,
    setBursts,
    /** Counts and plays rotations otherwise, in the tab too */
    setTiming: useCallback(
      (next: RotationTimingSettings) => latest.current.setTiming(next),
      []
    ),
    setCounted: useCallback(
      (isCounted: boolean) => latest.current.setCounted(isCounted),
      []
    ),
    setBudget,
    setLength,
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
    /** It had another main DPS than the one picked now */
    otherMain,
    /** Whether the tab has a rotation now, its first rotation too */
    inUse,
    usedOf,
  }
}
