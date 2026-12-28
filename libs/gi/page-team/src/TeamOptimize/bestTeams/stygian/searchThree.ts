// juanlab: three teams for Stygian Onslaught, the search: short runs while there is time, full ones of the best three
import type {
  StygianBoss,
  StygianDifficultyKey,
} from '@genshin-optimizer/engine/fight'
import {
  compareTeamKqm,
  optimizeTeamKqm,
  releaseKqmBuilders,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { KqmStandard } from '@genshin-optimizer/gi/solver'
import {
  kqmStandardOf,
  nextPaint,
  releaseKqmWorkers,
} from '@genshin-optimizer/gi/solver'
import type { i18n } from 'i18next'
import { candidateTeams } from '../candidates'
import { searchSnapshot } from '../candidateTeam'
import { searchMainRolls } from '../mainRolls'
import type { ChosenConstellations, SourceMode } from '../memberSource'
import { memberSource } from '../memberSource'
import type { RollChoice } from '../rollChoice'
import { rollChoiceStandard } from '../rollChoice'
import type { RotationLibrary } from '../rotationLibrary'
import type { Stage } from '../searchClock'
import { createSearchClock } from '../searchClock'
import { FULL_OVER_ESTIMATE } from '../searchSizes'
import { createTeamRunner } from '../teamRunner'
import type { WeaponSettings } from '../weaponSettings'
import type { Ask } from './asks'
import { asks } from './asks'
import type { KnownTeam } from './knownTeams'
import { createKnownTeams } from './knownTeams'
import { nextTeam } from './nextTeam'
import { asksForTeam, canBeat, neutralEnemy, playClasses } from './season'
import { wornWeapons } from './sharing'
import { rowSeconds } from './teamFight'
import { createTeamRuns, SearchStopped } from './teamRuns'
import { createTriedTeams } from './triedTeams'
import type { ThreeOutcome, ThreeProgress, Trio } from './types'

/** Seconds a search may take, and where a full run as long as the longest of late may take it */
export const THREE_BUDGET = { seconds: 480, overrun: 520 }
/** No run goes on past these seconds, whatever is missing: for a machine far slower than usual */
export const THREE_END = 900
/** Candidates of each main to start from, and when no team known is expected to help */
export const FIRST_LIMIT = 12
export const DEEP_LIMIT = 40
/** Candidates of an ask that join those known */
export const ASK_LIMIT = 4
/** How far down the asks' lists a team is looked for, once nothing known helps */
export const ASK_DEPTHS = [4, 12, 40]
/** Teams of each main estimated even when that takes the full runs' time */
export const SEED = 2
/** The full runs whose time the estimates leave */
export const FULLS_KEPT = 6
/** The most full runs a search makes each time it settles its teams, but for those that complete a trio when none is */
export const FULLS_MAX = 9
/**
 * A run is given up after so many times its usual length, but no sooner than these seconds: a few
 * teams' artifacts take the engine minutes to settle, against 1 to 16 s for the other estimates and up
 * to 40 for the full runs
 */
export const RUN_LIMIT = { times: 5, estimate: 30, full: 90 }
/** How often a cancel is looked for while the candidates are chosen */
const POLL_MS = 100

export interface FindThreeTeamsArgs {
  database: ArtCharDatabase
  /** Each team has one of these on the field; the others may be in it too */
  mains: readonly CharacterKey[]
  pool: readonly CharacterKey[]
  bosses: readonly StygianBoss[]
  difficulty: StygianDifficultyKey
  /** "As the main": each team by its own main's rolls */
  roll: RollChoice
  /** Chosen for characters without a real build (one with it keeps its own) */
  constellations?: ChosenConstellations
  /** What the teams are made of; absent: 'mixed' */
  mode?: SourceMode
  /** Which weapons new TC builds may have; absent: KQM's defaults */
  weapons?: WeaponSettings
  library: RotationLibrary
  gender: GenderKey
  i18n: i18n
  onProgress?: (p: ThreeProgress) => void
  isCancelled?: () => boolean
  /** Tests: what to call instead of the real ones, and the clock (milliseconds) */
  run?: typeof optimizeTeamKqm
  compare?: typeof compareTeamKqm
  choose?: typeof candidateTeams
  rollsOf?: typeof searchMainRolls
  secondsOf?: typeof rowSeconds
  now?: () => number
}

/**
 * The best three teams for the bosses, one each, that share no character, owned weapon or artifact, in
 * the order of `bestTrio`. All of it on copies of the database,
 * taken now: the user's is never written, and may change meanwhile. Keeps to `THREE_BUDGET`, but for
 * the first teams of each main and the full runs of the first trio, which `THREE_END` stops: when some
 * are possible, it ends with three teams calculated together, though a better trio may be hoped for (its teams are then
 * among the alternatives). Never throws for a team that cannot be calculated
 */
export async function findThreeTeams({
  database,
  mains: chosenMains,
  pool,
  bosses,
  difficulty,
  roll,
  constellations,
  mode,
  weapons,
  library,
  gender,
  i18n,
  onProgress,
  isCancelled = () => false,
  run = optimizeTeamKqm,
  compare = compareTeamKqm,
  choose = candidateTeams,
  rollsOf = searchMainRolls,
  secondsOf = rowSeconds,
  now = () => performance.now(),
}: FindThreeTeamsArgs): Promise<ThreeOutcome> {
  const clock = createSearchClock(now, THREE_BUDGET)
  const mains = [...new Set(chosenMains)]
  const snapshot = searchSnapshot(database, '', false)
  const worn = wornWeapons(snapshot, mains)

  /** One for the whole search */
  const stop = new AbortController()
  const throwIfStopped = () => {
    if (stop.signal.aborted || isCancelled()) throw new SearchStopped()
  }

  /** The bosses (indexes) only some teams can beat: their teams are listed apart */
  const picky = bosses.flatMap((b, i) => (asksForTeam(b.id) ? [i] : []))
  const isPicky = (boss: number) => picky.includes(boss)
  const known = createKnownTeams(
    async (main, companions, limit, boss) => {
      throwIfStopped()
      try {
        const { candidates } = await choose({
          database: snapshot,
          openTeamId: '',
          main,
          library,
          names: { i18n, gender },
          pool: companions,
          locked: [],
          limit,
          ...(boss !== undefined && {
            suits: (members) => canBeat(bosses[boss]!.id, members),
          }),
          chosen: constellations,
          mode,
          signal: stop.signal,
        })
        return candidates
      } catch (e) {
        throw stop.signal.aborted ? new SearchStopped() : e
      }
    },
    [...new Set([...pool, ...mains])].filter(
      (k) => memberSource(snapshot, k, '', mode).kind !== 'none'
    ),
    (members) => bosses.map((b) => canBeat(b.id, members))
  )
  /** The teams an ask looks for: for a boss only some can beat, those */
  const listFor = ({ boss, main, without }: Ask, limit: number) =>
    known.list(main, without, limit, isPicky(boss) ? boss : undefined)
  /** The best candidates of a main, and those for each boss only some can beat */
  const listAll = async (main: CharacterKey, limit: number) => {
    await known.list(main, [], limit)
    for (const boss of picky) await known.list(main, [], limit, boss)
  }
  /** Whether a run of the latest estimate was */
  let givenUp = false
  /** (each run with a limit of its own: what is still queued of one given up is never made) */
  const runInTime: typeof optimizeTeamKqm = async (args) => {
    const stage = args.skipRankings ? 'estimate' : 'full'
    // (a full run of real builds takes a second: it says nothing of the others)
    const usual =
      stage === 'full'
        ? Math.max(
            clock.expected('full'),
            FULL_OVER_ESTIMATE * clock.expected('estimate')
          )
        : clock.expected('estimate')
    const until = Math.min(
      THREE_END,
      clock.elapsed() + Math.max(RUN_LIMIT[stage], RUN_LIMIT.times * usual)
    )
    let isOver = false
    try {
      return await run({
        ...args,
        isCancelled: () => {
          const isLate = clock.elapsed() > until
          // (what is left of it may still ask while another runs)
          if (isLate && !isOver) givenUp = true
          return isLate || isCancelled()
        },
      })
    } finally {
      isOver = true
    }
  }
  const isEnd = () => clock.elapsed() >= THREE_END
  /** (one takes less than a short run: the same limit) */
  const compareInTime: typeof compareTeamKqm = (args) => {
    const until = Math.min(THREE_END, clock.elapsed() + RUN_LIMIT.estimate)
    return compare({
      ...args,
      isCancelled: () => clock.elapsed() > until || isCancelled(),
    })
  }
  const standards = new Map<CharacterKey, KqmStandard>()
  const runs = createTeamRuns({
    runner: createTeamRunner({
      run: runInTime,
      compare: compareInTime,
      isCancelled,
      isOpen: () => false,
      clock,
    }),
    secondsOf,
    shared: {
      snapshot,
      work: snapshot.clone() as ArtCharDatabase,
      openTeamId: '',
      kqmTab: false,
      constellations,
      mode,
      weapons,
      skipUncharged: true,
      gameMode: 'stygian',
      gender,
      i18n,
    },
    standards,
    worn,
    bosses,
    difficulty,
    isCancelled,
    elapsed: clock.elapsed,
    isEnd,
  })

  const tried = createTriedTeams(bosses, snapshot.weapons.values, worn)
  /** Mains whose own list is known */
  const listed = new Set<CharacterKey>()
  let budgetCut = false
  const outcome = (interrupted: boolean): ThreeOutcome => {
    const hoped = tried.best()
    // (a trio not wholly calculated cannot be saved)
    const trio =
      hoped && tried.unsettled(hoped).length
        ? (tried.bestSettled(hoped.covered) ?? hoped)
        : hoped
    return {
      rows: tried.rowsOf(trio, true),
      beaten: trio?.beaten ?? 0,
      total: trio?.total,
      difficulty,
      worn,
      tried: tried.withRow(),
      interrupted,
      budgetCut,
      without: mains.filter(
        (main) =>
          listed.has(main) &&
          known
            .all()
            .every(
              (t) => t.main !== main || (tried.has(t.id) && !tried.hasRow(t.id))
            )
      ),
    }
  }

  const shown: Partial<Record<Stage, { done: number; total: number }>> = {}
  /** Before a run. The plan changes with the pace, but the part of it that is done never goes back */
  const report = async (
    stage: Stage,
    done: number,
    planned: number,
    members: CharacterKey[]
  ) => {
    const last = shown[stage]
    const most = last?.done
      ? Math.floor((done * last.total) / last.done)
      : planned
    const total = Math.max(Math.min(planned, most), done + 1)
    shown[stage] = { done, total }
    onProgress?.({
      stage,
      done,
      total,
      members,
      rows: tried.rowsOf(tried.best()),
    })
    await nextPaint()
    throwIfStopped()
  }

  /** Full runs made */
  let fulls = 0
  /** Those whose time the short runs leave */
  let kept = FULLS_KEPT
  let estimatesFrom = 0
  /** Seconds a full run takes, with its timing and the choice of its build */
  const fullTakes = () => clock.expected('full') + runs.afterFull()
  /** Seconds left for the short runs, those of the full ones kept */
  const timeLeft = () =>
    THREE_BUDGET.seconds - clock.elapsed() - kept * fullTakes()
  const estimate = async (team: KnownTeam) => {
    const done = tried.count()
    // (with all that goes with a run: choosing, timing)
    const pace = done
      ? (clock.elapsed() - estimatesFrom) / done
      : clock.expected('estimate')
    const more = Math.max(0, Math.floor(timeLeft() / pace))
    const planned = Math.max(SEED * mains.length, done + more)
    await report('estimate', done, planned, team.candidate.members)
    givenUp = false
    tried.estimated(team, await runs.estimate(team.candidate))
  }

  /** What each main's teams are made with, and its best candidates */
  const prepare = async () => {
    const enemy = neutralEnemy(
      difficulty,
      !!playClasses(bosses)[0]?.freezeImmune
    )
    for (const main of mains) {
      throwIfStopped()
      const rolls =
        roll.kind === 'main'
          ? await rollsOf({
              database: snapshot,
              openTeamId: '',
              kqmTab: false,
              main,
              library,
              enemy,
              gameMode: 'stygian',
              gender,
              i18n,
            })
          : undefined
      standards.set(
        main,
        roll.kind === 'main' && !rolls
          ? kqmStandardOf('good')
          : rollChoiceStandard(roll, rolls)
      )
    }
    for (const main of mains) {
      await listAll(main, FIRST_LIMIT)
      listed.add(main)
    }
    estimatesFrom = clock.elapsed()
  }

  /** Late, once each boss has a team: the time left is for the full runs */
  const isSeeded = () =>
    clock.elapsed() >= THREE_BUDGET.seconds &&
    tried.best()?.covered === bosses.length
  /**
   * The first teams of each main, in turns, though it takes the full runs' time. One that fails is made
   * up for by the next as long as there is time, unless it was given up: it took long enough
   */
  const seed = async () => {
    for (let turn = 0; turn < SEED; turn++)
      for (const main of mains)
        for (const team of await known.list(main, [], FIRST_LIMIT)) {
          if (tried.has(team.id)) continue
          if (isEnd() || isSeeded()) return
          await estimate(team)
          if (tried.hasRow(team.id) || givenUp || timeLeft() <= 0) break
        }
  }

  /** A full run of a trio's team against its boss, without the weapons the other two hold */
  const calculate = async (trio: Trio, boss: number) => {
    const { id } = trio.teams[boss]!
    const { candidate } = known.get(id)!
    const taken = tried.deal(trio).takenFor(boss)
    fulls++
    tried.calculated(id, boss, await runs.full(candidate, boss, taken))
  }

  /** A team not tried among the best of what is asked for now, further and further down */
  const fromAsks = async (trio: Trio | undefined) => {
    for (const depth of ASK_DEPTHS)
      for (const ask of asks(trio, mains, tried.teams(), isPicky)) {
        if (timeLeft() <= 0) return undefined
        const list = await listFor(ask, depth)
        const team = list.find((t) => !tried.has(t.id))
        if (team) return team
      }
    return undefined
  }
  /** Mains whose long list is known */
  let deep = 0
  /** Short runs of the teams expected to make the trio better, as long as there is time */
  const explore = async () => {
    while (timeLeft() > 0) {
      const trio = tried.best()
      for (const ask of asks(trio, mains, tried.teams(), isPicky))
        await listFor(ask, ASK_LIMIT)
      const id = nextTeam(
        tried.scored(),
        known.all().filter((t) => !tried.has(t.id)),
        trio,
        bosses.length
      )
      if (id === undefined && deep < mains.length) {
        // (a main at a time: each list takes seconds, and one may be enough to go on)
        await listAll(mains[deep++]!, DEEP_LIMIT)
        continue
      }
      const team = id === undefined ? await fromAsks(trio) : known.get(id)
      if (team) await estimate(team)
      else if (timeLeft() > 0) return
    }
    budgetCut = true
  }

  /**
   * Full runs, each against its own boss and without the weapons the other two teams hold, until the
   * best trio has all of its own. With no time for that, or few runs left, at least a trio for as many
   * bosses is completed: the one that needs the fewest. A full run of it that fails may leave none
   * at `FULLS_MAX`: one more trio is then completed, once
   */
  const settle = async () => {
    const limit = fulls + FULLS_MAX
    let most = limit
    for (;;) {
      const hoped = tried.best()
      if (!hoped || !tried.unsettled(hoped).length) return
      const isLate =
        !clock.fits() || clock.elapsed() + fullTakes() > THREE_BUDGET.overrun
      let trio = hoped
      if (tried.bestSettled(hoped.covered)) {
        if (isLate) {
          budgetCut = true
          return
        }
        if (fulls >= most) return
      } else {
        if (isEnd()) {
          budgetCut = true
          return
        }
        const soonest = tried.soonestSettled(hoped.covered)!
        const needed = tried.unsettled(soonest).length
        if (fulls >= most) {
          if (most > limit) return
          most += needed
        }
        if (isLate || fulls + needed >= most) trio = soonest
      }
      const left = tried.unsettled(trio)
      const boss = left[0]!
      const { candidate } = known.get(trio.teams[boss]!.id)!
      await report('full', fulls, fulls + left.length, candidate.members)
      await calculate(trio, boss)
    }
  }

  const poll = setInterval(() => {
    if (isCancelled()) stop.abort()
  }, POLL_MS)
  try {
    await prepare()
    await seed()
    await explore()
    await settle()
    // (what a full run takes is only known now, from the short runs it is often thought much longer:
    // the time those kept for them did not take goes to more teams, also for a boss without one)
    kept = bosses.length
    while (
      (budgetCut || (tried.best()?.covered ?? 0) < bosses.length) &&
      timeLeft() > 0
    ) {
      const before = tried.count()
      budgetCut = false
      await explore()
      await settle()
      if (tried.count() === before) break
    }
    return outcome(false)
  } catch (e) {
    if (e instanceof SearchStopped) return outcome(true)
    throw e
  } finally {
    clearInterval(poll)
    // (its builds and its copies of the database are of no use to another run)
    releaseKqmBuilders(0)
    releaseKqmWorkers(0)
  }
}
