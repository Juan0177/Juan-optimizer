import { clamp } from '@genshin-optimizer/common/util'
import { kqmRunner } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  type BurstEvery,
  type BurstPlan,
  fightStart,
  type RotationScore,
  type RotationSearchPlayer,
  type RotationSearchPool,
  rotationSearchPool,
  singleKeys,
} from '@genshin-optimizer/engine/optimizers/rotation'
import { keepTeamOptWorkers } from '@genshin-optimizer/engine/optimizers/team'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { openerCounted } from '@genshin-optimizer/engine/sim'
import type { BonusStats, RunAttackState } from '@genshin-optimizer/engine/team'
import { tabStartsWithoutEnergy } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { useNumWorkers } from '@genshin-optimizer/gi/ui'
import { countRun } from '@genshin-optimizer/gi/usage'
import {
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { KnownPlan } from './burstBoard'
import { burstBoards, burstEntry, isOther, isReadyPlan } from './burstBoard'
import type { BurstMemory } from './burstMemory'
import { burstStore } from './burstMemory'
import type { PlanBuilds, PlayedWith, ReadyBuilds } from './burstScenarioRun'
import {
  compareBursts,
  isReady,
  MOST_COMBINATIONS,
  NEAR_BEST,
} from './burstScenarioRun'
import type { BurstTicks, BurstWay } from './burstSelection'
import {
  lastTicked,
  planOfWay,
  plansOfWays,
  tickedWays,
  toggledTick,
  wayOfPlan,
} from './burstSelection'
import {
  isManualEr,
  playedBurstsOf,
  setBurstsOf,
  withBurstEvery,
} from './burstSettings'
import { bestStandIns } from './burstStandIn'
import { burstSettingsKey } from './foundRotation'
import type {
  FindBuilds,
  FoundRun,
  RotationPlayed,
  RotationSearchBase,
  RotationSearchSource,
  TabRotation,
} from './rotationSearchSource'
import {
  kqmBuilds,
  kqmSearchSource,
  teamBuilds,
  teamSearchSource,
} from './rotationSearchSource'
import { sharedThreads } from './rotationSearchStart'
import {
  kqmRotationId,
  playedRotationKey,
  useRotationSettings,
} from './rotationStore'
import { loggedFailure, whyOf } from './runFailure'
import { yieldToPage } from './yieldToPage'

/** What a tab's Burst scenarios are of: its rotation, its settings now, and its last run's builds */
export interface BurstScenarioInput {
  tab: 'kqm' | 'team'
  teamId: string
  text: string
  names: RotationMember[]
  /** The last run's own best builds, unless something changed since they were found */
  base?: RotationSearchBase
  teamOpt: TeamOpt
  /** What a run adds now: the states every attack gets… */
  attackStates?: RefObject<readonly RunAttackState[] | undefined>
  /** …and the bonus stats Team optimize ranks builds with */
  rankingBonusStats?: RefObject<
    Partial<Record<CharacterKey, BonusStats>> | undefined
  >
}

/** A Burst plan as the tab is to use it, with the builds found for it */
export interface UsedBurstPlan {
  rotation: RotationPlayed
  saved: TabRotation
  burstEvery: BurstEvery
  run: FoundRun
  dps: number
  /** It is the tab's rotation as it is: only its builds are new */
  isYours: boolean
}

/** A comparison: of the ways asked for, and of all others that may be the best if `isAll` */
export interface BurstsRun {
  start: number
  end?: number
  isAll: boolean
  asked: readonly BurstWay[]
}

/** A comparison under way */
interface Job extends Pick<BurstsRun, 'isAll' | 'asked'> {
  cancelled: boolean
  /** It finds builds (else it only plays plans with those there are) */
  finds: boolean
  /** It goes by what is asked for now, or stops */
  askedAgain?: () => void
}

/** How a comparison ended: nothing more to find, or stopped */
export type BurstsEnded = 'done' | 'stopped'

/** Threads that play plans, at most: each holds the game's data */
const PLAY_THREADS = 4
/** Team optimize's runs at once, at most: each holds the inventory too */
const RUNS_AT_ONCE = 3

/**
 * How many plans get builds at once: one run of Team optimize is mostly one thread's work, one of
 * the KQM tab's has its own threads busy
 */
const runsAtOnce = (tab: 'kqm' | 'team', threads: number) =>
  tab === 'team' ? clamp(Math.floor(threads / 2), 1, RUNS_AT_ONCE) : 1

const noBuilds: BurstMemory['built'] = new Map()
const noPlans: readonly BurstPlan[] = []
const noTicks: BurstTicks = {}

/** Without builds for another reason than Energy: it may have some the next time */
const isOver = ({ failure, short }: PlanBuilds) => !!failure && !short

/** The same object as long as it says the same */
function useSame<T>(value: T): T {
  const last = useRef(value)
  if (JSON.stringify(last.current) !== JSON.stringify(value))
    last.current = value
  return last.current
}

/**
 * A tab's Burst scenarios as their dialog shows them: how often each member's Burst could be used,
 * what builds were found for that (kept when the dialog closes), and the comparison under way
 */
export function useBurstScenarios({
  tab,
  teamId,
  text,
  names,
  base,
  teamOpt,
  attackStates,
  rankingBonusStats,
}: BurstScenarioInput) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [maxWorkers] = useNumWorkers()
  const team = useTeam(teamId)
  const {
    opener: first,
    timing,
    frameData,
  } = useRotationSettings(tab === 'team' ? teamId : kqmRotationId(teamId))
  const saved = useMemo<TabRotation>(
    () => ({ opener: first, timing, frameData }),
    [first, timing, frameData]
  )
  const opener = useMemo(
    () =>
      first.trim()
        ? { text: first, counted: openerCounted(timing) }
        : undefined,
    [first, timing]
  )
  const members = useMemo(() => names.map((n) => n.characterKey), [names])
  const manualEr = isManualEr(tab, teamOpt)
  /** The tab's settings on Automatic ER, whichever it has: each plan needs its own */
  const live = useMemo(
    () => withBurstEvery(tab, teamOpt, members),
    [tab, teamOpt, members]
  )
  const start = useMemo(
    () =>
      fightStart(
        timing,
        tabStartsWithoutEnergy(database, teamId, tab === 'kqm', live)
      ),
    [database, teamId, tab, live, timing]
  )

  /** The last run's builds, when they are for this rotation, on Automatic ER */
  const current =
    !manualEr &&
    base?.rotationKey &&
    base.rotationKey === playedRotationKey(text, first, timing, frameData)
      ? base
      : undefined
  const own = useMemo<PlanBuilds | undefined>(() => {
    if (!current) return undefined
    const args = { database, gender, teamId, names, saved }
    const source =
      current.tab === 'kqm'
        ? kqmSearchSource({
            ...args,
            teamOpt: current.teamOpt,
            result: current.result,
          })
        : teamSearchSource({
            ...args,
            teamOpt: current.teamOpt,
            result: current.result,
          })
    return {
      er: source.er,
      ...(source.short && { short: source.short }),
      shown: source.shown,
      every: playedBurstsOf(current.tab, current.teamOpt),
      result: current.result,
      source,
    }
  }, [current, database, gender, teamId, names, saved])

  const set = useSame(setBurstsOf(tab, live))
  const boards = useMemo(
    () =>
      burstBoards({
        text,
        names,
        opener: opener ?? { text: '' },
        edits: timing.edits,
        set,
        own,
      }),
    [text, names, opener, timing, set, own]
  )
  // (`team`, `teamOpt`: the settings it reads are saved there)
  const settings = useMemo(
    () => burstSettingsKey(database, teamId, tab, saved),
    [database, teamId, tab, saved, team, teamOpt]
  )
  const store = useMemo(() => burstStore(tab, teamId), [tab, teamId])
  const kept = useSyncExternalStore(store.subscribe, store.get, store.get)
  const memory = useMemo(() => forSettings(kept, settings), [kept, settings])
  const board = boards.boardOf(memory)
  const known = useMemo(() => boards.knownOf(memory), [boards, memory])
  const best = known.find(isReadyPlan)

  const [asIs] = board.plans
  const builtOf = useCallback(
    (own: BurstPlan) => boards.builtOf(memory, own),
    [boards, memory]
  )
  const isOpen = useCallback(
    (own: BurstPlan) => {
      const builds = builtOf(own)
      return !builds || isOver(builds)
    },
    [builtOf]
  )

  /** What the player looks at; undefined: the best so far */
  const [look, setLook] = useState<BurstWay>()
  const looked = look && planOfWay(board, look)
  const plan = looked ?? best?.plan ?? asIs
  const [ticks, setTicks] = useState(noTicks)
  /** Ways the ticks make that were taken out of them (`BurstPlan.key`) */
  const [leftOut, setLeftOut] = useState<readonly string[]>([])

  const [now, setNow] = useState(noPlans)
  const [run, setRun] = useState<BurstsRun>()
  const [running, setRunning] = useState(false)
  const [ended, setEnded] = useState<BurstsEnded>()
  /** What plans need and do with the builds the rotation has now */
  const [quick, setQuick] =
    useState<ReadonlyMap<string, RotationScore | undefined>>()

  const job = useRef<Job>()
  const pool = useRef<RotationSearchPool>()
  const plays = useRef<{
    source: RotationSearchSource
    player: RotationSearchPlayer
    scores: Map<string, Promise<RotationScore | undefined>>
  }>()

  const cancel = useCallback(() => {
    const own = job.current
    job.current = undefined
    if (!own) return
    own.cancelled = true
    own.askedAgain?.()
  }, [])

  /** Changes what the comparison is asked for */
  const askFor = (asked: readonly BurstWay[]) => {
    const own = job.current
    setRun((r) => r && { ...r, isAll: r.isAll || !!own?.isAll, asked })
    if (!own?.finds) return
    own.asked = asked
    own.askedAgain?.()
  }
  const begin = (
    isAll: boolean,
    asked: readonly BurstWay[],
    near = NEAR_BEST
  ) => {
    const before = job.current
    if (before?.finds) {
      // (it goes on, with these first)
      before.isAll ||= isAll
      askFor([...asked, ...before.asked])
      return
    }
    cancel()
    const own: Job = {
      cancelled: false,
      finds: isAll || asked.length > 0,
      isAll,
      asked,
    }
    job.current = own
    const isCancelled = () => own.cancelled
    const live =
      <T extends unknown[]>(tell: (...args: T) => void) =>
      (...args: T) => {
        if (job.current === own) tell(...args)
      }
    const memoryNow = () => forSettings(store.get(), settings)
    const boardNow = () => boards.boardOf(memoryNow())
    const builtNow = (plan: BurstPlan) => boards.builtOf(memoryNow(), plan)
    let last: { of: unknown[]; plans: readonly BurstPlan[] } | undefined
    /** What it is asked for, made anew only when that or the board changes */
    const askedNow = () => {
      if (!own.finds) return noPlans
      const board = boardNow()
      if (last?.of[0] !== board || last.of[1] !== own.asked)
        last = {
          of: [board, own.asked],
          // (none is compared with nothing: the rotation as it is has its builds first)
          plans: [board.plans[0], ...plansOfWays(board, own.asked)],
        }
      return last.plans
    }
    const { beside, builds } = sharedThreads(tab, PLAY_THREADS, maxWorkers)
    const takesTurns = !beside.threads
    const atOnce = takesTurns ? 1 : runsAtOnce(tab, builds)
    /** How many plans share the threads: a few asked for have more of them each */
    const sharing = () =>
      own.isAll
        ? atOnce
        : clamp(askedNow().filter((p) => !builtNow(p)).length, 1, atOnce)
    if (own.finds && tab === 'team') keepTeamOptWorkers(atOnce)
    const runner =
      own.finds && tab === 'kqm' ? kqmRunner(database, !takesTurns) : undefined
    if (own.finds) {
      store.makeRoom(boards.keyOf(asIs), isOver)
      setRun({ start: Date.now(), isAll, asked })
      setRunning(true)
      setEnded(undefined)
    }
    const endRun = own.finds ? countRun('burst-scenarios') : undefined

    const find = (plan: BurstPlan, options: Parameters<FindBuilds>[1]) => {
      const args = {
        database,
        gender,
        teamId,
        names,
        teamOpt: withBurstEvery(
          tab,
          latest.current.live,
          members,
          plan.burstEvery
        ),
        saved: {
          ...saved,
          timing: { ...saved.timing, edits: plan.edits ?? {} },
        },
        attackStates: () => attackStates?.current ?? undefined,
      }
      const find = runner
        ? kqmBuilds({ ...args, runner })
        : teamBuilds({
            ...args,
            rankingBonusStats: () => rankingBonusStats?.current ?? undefined,
            maxWorkers: {
              alone: maxWorkers,
              beside: Math.max(1, Math.floor(builds / sharing())),
            },
          })
      return find({ text: plan.text, opener }, options)
    }
    const play = async (some: readonly BurstPlan[], from: PlayedWith) => {
      pool.current ??= rotationSearchPool(database)
      pool.current.limit(PLAY_THREADS)
      if (plays.current?.source !== from.source) {
        plays.current?.player.release()
        plays.current = {
          source: from.source,
          player: pool.current.player(from.source.setup),
          scores: new Map(),
        }
      }
      const { player, scores } = plays.current
      // (the builds' own plan is set on the calculator they came with)
      const asBefore = Object.fromEntries(
        boardNow()
          .rows.filter((r) => from.plan.choices[r.member.characterKey])
          .map(({ member }) => [member.characterKey, member.now])
      )
      const played = await Promise.all(
        some.map(({ key, text, burstEvery, edits }) => {
          let score = scores.get(key)
          if (!score) {
            score = player.play({
              text,
              opener: opener ?? { text: '' },
              burstEvery: { ...asBefore, ...burstEvery },
              edits: edits ?? {},
              likely: true,
            })
            scores.set(key, score)
          }
          return score
        })
      )
      if (takesTurns) pool.current?.limit(0, true)
      return played
    }

    compareBursts({
      plans: () => boardNow().plans,
      combinations: (of) => boardNow().combinations(of),
      built: builtNow,
      keep: (plan, builds) =>
        store.keep(
          settings,
          boards.keyOf(plan),
          burstEntry(boardNow(), plan, builds)
        ),
      find,
      play,
      settle: async (playSome) => {
        if (store.get().settled?.text === text) return
        const instead = await bestStandIns(text, names, boardNow(), playSome)
        if (!isCancelled()) store.set({ settled: { text, instead } })
      },
      asked: askedNow,
      onlyAsked: () => !own.isAll,
      most: MOST_COMBINATIONS,
      near,
      atOnce,
      takesTurns,
      pause: yieldToPage,
      isCancelled,
      onNow: live(setNow),
      onPlayed: live((scores, { plan }) => !plan.key && setQuick(scores)),
      onStart: (askedAgain) => {
        own.askedAgain = askedAgain
      },
    })
      .catch((error) => {
        const failure = loggedFailure(error)
        endRun?.('failed', whyOf(failure))
        return false
      })
      .then(
        live((isDone: boolean) => {
          job.current = undefined
          if (!own.finds) return
          endRun?.(isDone ? 'done' : 'stopped')
          setRunning(false)
          setRun((r) => r && { ...r, end: Date.now() })
          setEnded(isDone ? 'done' : 'stopped')
        })
      )
      .finally(() => {
        endRun?.('stopped')
        runner?.release()
        if (!job.current?.finds) keepTeamOptWorkers(1)
      })
  }
  const latest = useRef({ begin, live })
  latest.current = { begin, live }

  useEffect(() => {
    setQuick(undefined)
    setRunning(false)
    setNow(noPlans)
    setRun(undefined)
    setEnded(undefined)
    // (what each change needs with the builds there are)
    latest.current.begin(false, [])
    return cancel
  }, [boards, settings, cancel])
  useEffect(
    () => () => {
      plays.current?.player.release()
      plays.current = undefined
      pool.current?.release()
      pool.current = undefined
    },
    []
  )

  const compared = known.some((k) => k.builds !== own)
  /** The ways the last comparison was asked for */
  const askedWays = run?.asked
  const asked = useMemo(
    () => (askedWays ? plansOfWays(board, askedWays) : noPlans),
    [askedWays, board]
  )
  const ticked = useMemo(
    () => tickedWays(board, ticks, boards.keyOf),
    [board, ticks, boards]
  )
  /** Those of them to find builds for */
  const selected = useMemo(() => {
    const coming = running ? [...asked, ...now].map((own) => own.key) : []
    const open = ticked.filter(
      (own) =>
        isOpen(own) && !leftOut.includes(own.key) && !coming.includes(own.key)
    )
    // (the rotation as it is gets its builds with any of them)
    const changes = open.filter((own) => own.key)
    return changes.length ? changes : open
  }, [ticked, leftOut, running, asked, now, isOpen])
  const dropAsked = (isDropped: (own: BurstPlan) => boolean) => {
    if (!run) return
    const left = run.asked.filter((way) => {
      const own = planOfWay(board, way)
      return !!own && !isDropped(own)
    })
    if (left.length < run.asked.length) askFor(left)
  }
  const setNoTicks = () => {
    setTicks(noTicks)
    setLeftOut([])
  }

  const singles = board.plans
  const total = board.rows.reduce(
    (n, { cells }) =>
      n * (1 + new Set(cells.flatMap((c) => c.plan?.key || [])).size),
    1
  )
  const combined = known.filter((k) => singleKeys(k.plan).length > 1).length
  /** What is left of a comparison of everything */
  const rest = {
    singles: singles.filter((own) => !builtOf(own)).length,
    combinations: Math.max(
      0,
      total - (singles.length - memory.others.length) - combined
    ),
  }
  const isSelection = !!run && !run.isAll
  const goal = isSelection ? [asIs, ...asked.filter((own) => own.key)] : singles
  return {
    board,
    known,
    best,
    builtOf,
    /** The rotation as it is, and its builds */
    asIs,
    asIsBuilds: builtOf(asIs),
    /** What the player looks at: what they picked, else the best so far */
    plan,
    isPicked: !!looked,
    /** Shows one of the plans, or the best so far */
    pick: (own: BurstPlan | undefined) => {
      setLook(
        own && (isOther(own) ? { other: own.text } : { choices: own.choices })
      )
      if (!selected.length) setNoTicks()
    },
    /** How often each Burst may be used in the ways to compare, as ticked in the table */
    ticks,
    tick: (k: CharacterKey, cadence: number) => {
      const next = toggledTick(ticks, k, cadence)
      const every = lastTicked(next)
      setTicks(next)
      setLook(every && { every })
      if (!every) setLeftOut([])
    },
    clearTicks: () => {
      setNoTicks()
      setLook(undefined)
    },
    /** The ways ticked that have no builds yet */
    selected,
    /** The player looks at one of the ways ticked, not at one of the list */
    isSelecting: selected.length > 0 && !!look && 'every' in look,
    /** Takes a way out of those ticked, or of those asked for */
    leaveOut: (own: BurstPlan) => {
      const isTicked = selected.some((p) => p.key === own.key)
      const others = selected.filter((p) => p.key !== own.key)
      if (!isTicked) dropAsked((p) => p.key === own.key)
      else if (others.length) setLeftOut([...leftOut, own.key])
      else setNoTicks()
      if (own.key === plan.key)
        setLook(
          others.length ? wayOfPlan(others[others.length - 1]) : undefined
        )
    },
    /** The ways asked for that have no builds yet */
    waiting: run ? asked.filter((own) => own.key && !builtOf(own)) : noPlans,
    /** What everyone needs of Energy Recharge in a plan with the builds the rotation has (%) */
    quickEr: (own: BurstPlan) => quick?.get(own.key)?.er,
    /** The plans builds are being found for */
    now,
    run,
    running,
    ended,
    compared,
    progress: {
      /** What the comparison goes for: the ways asked for, or every change of one Burst */
      ways: goal.length,
      found: goal.filter((own) => builtOf(own)).length,
      combined: isSelection ? 0 : combined,
      /** Combinations without builds yet */
      left: isSelection ? 0 : rest.combinations,
    },
    rest,
    /** Finds builds for the ways ticked, else for the one looked at */
    compare: () => {
      const ways = selected.length
        ? selected.map(wayOfPlan)
        : look && isOpen(plan)
          ? [look]
          : []
      if (!ways.length) return
      latest.current.begin(false, ways)
      setLook(ways.length > 1 ? undefined : ways[0])
      setNoTicks()
    },
    /** …for every way that may be the best */
    compareAll: () => {
      latest.current.begin(true, [])
      setLook(undefined)
      setNoTicks()
    },
    /** The next best combinations, however far behind they are expected */
    compareMore: () => {
      latest.current.begin(true, [], 1)
      setLook(undefined)
      setNoTicks()
    },
    /** What a comparison that was stopped was for; none: the rotation as it is */
    resume: () =>
      latest.current.begin(!!run?.isAll, run ? run.asked : [wayOfPlan(asIs)]),
    stop: () => {
      cancel()
      setRunning(false)
      setNow(noPlans)
      setRun((r) => r && { ...r, end: Date.now() })
      setEnded('stopped')
    },
    setInstead: (k: CharacterKey, instead: string) => {
      const { cells } = board.rows.find((r) => r.member.characterKey === k)!
      const had = cells.filter((c) => c.plan && builtOf(c.plan))
      store.set({ instead: { ...store.get().instead, [k]: instead } })
      if (running || lastTicked(ticks)) return
      // (what it had builds for is ticked again with this, the one looked at last)
      const next = forSettings(store.get(), settings)
      const { wayOf } = boards.boardOf(next)
      const again = had.flatMap(({ cadence }) => {
        const own = wayOf({ [k]: cadence })
        return own && !boards.builtOf(next, own) ? [cadence] : []
      })
      if (!again.length) return
      const shown = plan.choices[k]?.cadence
      again.sort((a, b) => Number(a === shown) - Number(b === shown))
      setTicks({ [k]: again })
      setLook({ every: { [k]: again[again.length - 1] } })
    },
    /** Compares another rotation too */
    addOther: (own: string) => {
      const { others } = store.get()
      if (!others.includes(own)) store.set({ others: [...others, own] })
      const way = { other: own }
      setLook(way)
      const next = planOfWay(board, way)
      if (next && isOpen(next)) latest.current.begin(false, [way])
    },
    removeOther: (own: string) => {
      store.set({ others: store.get().others.filter((o) => o !== own) })
      dropAsked((p) => isOther(p) && p.text === own)
      if (look && 'other' in look && look.other === own) setLook(undefined)
    },
    /** What plays best in Bursts' places, where that was tried and nothing else was picked */
    standIns:
      memory.settled?.text === text ? memory.settled.instead : undefined,
    manualEr,
    opener,
    fightStart: start,
    usedOf: ({ plan, builds }: KnownPlan): UsedBurstPlan | undefined =>
      isReady(builds) && builds.run
        ? used(plan, builds, builds.run)
        : undefined,
  }

  function used(
    { key, text, edits, burstEvery }: BurstPlan,
    { shown }: ReadyBuilds,
    run: FoundRun
  ): UsedBurstPlan {
    return {
      rotation: { text, opener },
      saved: { ...saved, timing: { ...timing, edits: edits ?? {} } },
      burstEvery,
      run,
      dps: shown.dps,
      isYours: !key,
    }
  }
}

/** A memory without builds that were found with other settings */
const forSettings = (memory: BurstMemory, settings: string): BurstMemory =>
  memory.settings === settings || !memory.built.size
    ? memory
    : { ...memory, built: noBuilds }
