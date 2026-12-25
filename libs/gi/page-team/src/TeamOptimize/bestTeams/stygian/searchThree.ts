// juanlab: three teams for Stygian Onslaught, the search: short runs while there is time, full ones of the best three
import type {
  StygianBoss,
  StygianDifficultyKey,
} from '@genshin-optimizer/engine/fight'
import {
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
import type { ChosenConstellations } from '../memberSource'
import type { RollChoice } from '../rollChoice'
import { rollChoiceStandard } from '../rollChoice'
import type { RotationLibrary } from '../rotationLibrary'
import type { Stage } from '../searchClock'
import { createSearchClock } from '../searchClock'
import { createTeamRunner } from '../teamRunner'
import { asks } from './asks'
import type { KnownTeam } from './knownTeams'
import { createKnownTeams } from './knownTeams'
import { nextTeam } from './nextTeam'
import { neutralEnemy, playClasses } from './season'
import { wornWeapons } from './sharing'
import { rowSeconds } from './teamFight'
import { createTeamRuns, SearchStopped } from './teamRuns'
import { createTriedTeams } from './triedTeams'
import type { ThreeOutcome, ThreeProgress, Trio } from './types'

/** Seconds a search may take, and where a full run as long as the longest of late may take it */
export const THREE_BUDGET = { seconds: 480, overrun: 520 }
/** Candidates of each main to start from, and when no team known is expected to help */
export const FIRST_LIMIT = 12
export const DEEP_LIMIT = 40
/** Candidates of an ask that join those known */
export const ASK_LIMIT = 4
/** How far down the asks' lists a team is looked for, once nothing known helps */
export const ASK_DEPTHS = [4, 12, 40]
/** Teams of each main estimated whatever the time */
export const SEED = 2
/** The full runs whose time the estimates leave */
export const FULLS_KEPT = 6
/** The most full runs a search makes */
export const FULLS_MAX = 9
/**
 * A run is given up after so many times its usual length, but no sooner than these seconds: a few
 * teams' artifacts take the engine minutes to settle, against 1 to 16 s for the other estimates
 */
export const RUN_LIMIT = { times: 5, seconds: 30 }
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
  library: RotationLibrary
  gender: GenderKey
  i18n: i18n
  onProgress?: (p: ThreeProgress) => void
  isCancelled?: () => boolean
  /** Tests: what to call instead of the real ones, and the clock (milliseconds) */
  run?: typeof optimizeTeamKqm
  choose?: typeof candidateTeams
  rollsOf?: typeof searchMainRolls
  secondsOf?: typeof rowSeconds
  now?: () => number
}

/**
 * The best three teams for the bosses, one each, that share no character, weapon or artifact: most
 * bosses beaten in time first, then the lowest sum of times. All of it on copies of the database,
 * taken now: the user's is never written, and may change meanwhile. Keeps to `THREE_BUDGET`, but for
 * the first teams of each main and the first full run of each boss. Never throws for a team that
 * cannot be calculated
 */
export async function findThreeTeams({
  database,
  mains: chosenMains,
  pool,
  bosses,
  difficulty,
  roll,
  constellations,
  library,
  gender,
  i18n,
  onProgress,
  isCancelled = () => false,
  run = optimizeTeamKqm,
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

  const known = createKnownTeams(
    async (main, companions, limit) => {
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
          chosen: constellations,
          signal: stop.signal,
        })
        return candidates
      } catch (e) {
        throw stop.signal.aborted ? new SearchStopped() : e
      }
    },
    [...new Set([...pool, ...mains])]
  )
  /** (each run with a limit of its own: what is still queued of one given up is never made) */
  const runInTime: typeof optimizeTeamKqm = (args) => {
    const usual = clock.expected(args.skipRankings ? 'estimate' : 'full')
    const until =
      clock.elapsed() + Math.max(RUN_LIMIT.seconds, RUN_LIMIT.times * usual)
    return run({
      ...args,
      isCancelled: () => isCancelled() || clock.elapsed() > until,
    })
  }
  const standards = new Map<CharacterKey, KqmStandard>()
  const runs = createTeamRuns({
    runner: createTeamRunner({
      run: runInTime,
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
      gender,
      i18n,
    },
    standards,
    worn,
    bosses,
    difficulty,
    isCancelled,
    elapsed: clock.elapsed,
  })

  const tried = createTriedTeams(bosses, snapshot.weapons.values, worn)
  /** Mains whose own list is known */
  const listed = new Set<CharacterKey>()
  let budgetCut = false
  const outcome = (interrupted: boolean): ThreeOutcome => {
    const trio = tried.best()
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

  /** Seconds left for the short runs, the full ones and their timing kept */
  const timeLeft = () =>
    THREE_BUDGET.seconds -
    clock.elapsed() -
    FULLS_KEPT * (clock.expected('full') + runs.timing())
  let estimatesFrom = 0
  const estimate = async (team: KnownTeam) => {
    const done = tried.count()
    // (with all that goes with a run: choosing, timing)
    const pace = done
      ? (clock.elapsed() - estimatesFrom) / done
      : clock.expected('estimate')
    const more = Math.max(0, Math.floor(timeLeft() / pace))
    const planned = Math.max(SEED * mains.length, done + more)
    await report('estimate', done, planned, team.candidate.members)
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
      await known.list(main, [], FIRST_LIMIT)
      listed.add(main)
    }
    estimatesFrom = clock.elapsed()
  }

  /** The first teams of each main that give a figure, in turns, whatever the time */
  const seed = async () => {
    for (let turn = 0; turn < SEED; turn++)
      for (const main of mains)
        for (const team of await known.list(main, [], FIRST_LIMIT)) {
          if (tried.has(team.id)) continue
          await estimate(team)
          if (tried.hasRow(team.id)) break
        }
  }

  /** A team not tried among the best of what is asked for now, further and further down */
  const fromAsks = async (trio: Trio | undefined) => {
    for (const depth of ASK_DEPTHS)
      for (const { main, without } of asks(trio, mains, tried.teams())) {
        if (timeLeft() <= 0) return undefined
        const list = await known.list(main, without, depth)
        const team = list.find((t) => !tried.has(t.id))
        if (team) return team
      }
    return undefined
  }
  /** Short runs of the teams expected to make the trio better, as long as there is time */
  const explore = async () => {
    let deep = false
    while (timeLeft() > 0) {
      const trio = tried.best()
      for (const { main, without } of asks(trio, mains, tried.teams()))
        await known.list(main, without, ASK_LIMIT)
      const id = nextTeam(
        tried.scored(),
        known.all().filter((t) => !tried.has(t.id)),
        trio,
        bosses.length
      )
      if (id === undefined && !deep) {
        deep = true
        for (const main of mains) await known.list(main, [], DEEP_LIMIT)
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
   * best trio has all of its own
   */
  const settle = async () => {
    for (let done = 0; ; done++) {
      const trio = tried.best()
      if (!trio) return
      const { settled, takenFor } = tried.deal(trio)
      const left = trio.teams.flatMap((team, boss) =>
        team && !settled[boss] ? [{ id: team.id, boss }] : []
      )
      const [next] = left
      if (!next) return
      if (done >= FULLS_MAX || (done >= trio.covered && !clock.fits())) {
        budgetCut = true
        return
      }
      const { candidate } = known.get(next.id)!
      await report('full', done, done + left.length, candidate.members)
      const full = await runs.full(candidate, next.boss, takenFor(next.boss))
      tried.calculated(next.id, next.boss, full)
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
