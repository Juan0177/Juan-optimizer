// juanlab: find the best teams, the search: a short KQM run of every candidate, a full one of the best
import {
  optimizeTeamKqm,
  releaseKqmBuilders,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { KqmStandard } from '@genshin-optimizer/gi/solver'
import {
  kqmStandardOf,
  nextPaint,
  releaseKqmWorkers,
} from '@genshin-optimizer/gi/solver'
import type { i18n } from 'i18next'
import { candidateTeams } from './candidates'
import type { SearchSetting } from './candidateTeam'
import { searchSnapshot } from './candidateTeam'
import { firstFull, nextFull } from './finalists'
import type { ChosenConstellations, SourceMode } from './memberSource'
import { memberSource } from './memberSource'
import type { RotationLibrary } from './rotationLibrary'
import type { Stage } from './searchClock'
import { createSearchClock } from './searchClock'
import type { BestTeamRow } from './searchRows'
import { byRank } from './searchRows'
import { CANDIDATES_MAX, CANDIDATES_MIN, SHORT_PLAN } from './searchSizes'
import type { Candidate } from './teamRunner'
import { createTeamRunner } from './teamRunner'
import { tryingOrder } from './tryingOrder'
import type { WeaponSettings } from './weaponSettings'

export type { BestTeamRow } from './searchRows'
export type { Candidate } from './teamRunner'
export { tcCacheKey } from './teamRunner'

export interface BestTeamsProgress {
  /** What runs now: a first full run comes among the estimates, to time them by */
  stage: Stage
  /**
   * The stage's runs, made and planned. The plan changes with the machine's pace, but the part of it
   * that is done never goes back
   */
  done: number
  total: number
  /** A full run made among the estimates: how far those are, which go on after it */
  among?: { done: number; total: number }
  /** The team being run (none: between two) */
  members?: CharacterKey[]
  /** Those found so far, in order */
  rows: BestTeamRow[]
}

export interface BestTeamsOutcome {
  /** In order (`byRank`): the full runs first, then the teams with only an estimate */
  rows: BestTeamRow[]
  /** Teams a run was made of and gave a figure */
  tried: number
  /** The possible teams that gave none */
  left: {
    /** None can be played */
    noRotation: number
    /** Two real builds share a piece or a weapon */
    conflicts: number
    /** Its run failed */
    failed: number
    /** A TC member no weapon is left for */
    noWeapon: number
    /** The free pieces do not make a build for a member */
    noPieces: number
    /** Not tried: too low a score, no time left, or the search stopped */
    notTried: number
    /** Of those, the ones there was no time to estimate */
    outOfTime: number
  }
  interrupted: boolean
  /** The time limit made it estimate or calculate fewer teams than it would have */
  budgetCut: boolean
  /** Teams with only an estimate that may still reach the top 5 (`nextFull`) */
  close: number
  rollKey: string
}

export interface FindBestTeamsArgs {
  database: ArtCharDatabase
  openTeamId: string
  /** Opened from KQM Theorycrafting (its enemy, switches, extra buffs, rotation), else Team optimize */
  kqmTab: boolean
  main: CharacterKey
  pool: readonly CharacterKey[]
  locked: readonly CharacterKey[]
  /** Chosen in the roll selector; never derived here */
  standard: KqmStandard
  /** Chosen for characters without a real build (one with it keeps its own) */
  constellations?: ChosenConstellations
  /** What the teams are made of; absent: 'mixed' */
  mode?: SourceMode
  /** Which weapons new TC builds may have, over the open tab's settings */
  weapons?: WeaponSettings
  rollKey: string
  library: RotationLibrary
  gender: GenderKey
  i18n: i18n
  onProgress?: (p: BestTeamsProgress) => void
  isCancelled?: () => boolean
  /** Tests: the KQM run to call instead of `optimizeTeamKqm` */
  run?: typeof optimizeTeamKqm
  /** Tests: the candidates' choice, and the clock (milliseconds) */
  choose?: typeof candidateTeams
  now?: () => number
}

/** How often a cancel is looked for while the candidates are chosen */
const POLL_MS = 100

/** The candidates, given up on when the search is cancelled (undefined) */
async function chosenCandidates(
  choose: typeof candidateTeams,
  args: Omit<Parameters<typeof candidateTeams>[0], 'signal'>,
  isCancelled: () => boolean
) {
  const controller = new AbortController()
  const poll = setInterval(() => {
    if (isCancelled()) controller.abort()
  }, POLL_MS)
  try {
    return await choose({ ...args, signal: controller.signal })
  } catch (e) {
    if (controller.signal.aborted) return undefined
    throw e
  } finally {
    clearInterval(poll)
  }
}

/**
 * The best teams of `main` with three from `pool`, by the team's damage per second. All of it on
 * copies of the database, taken now: the user's is never written, and may change meanwhile. Keeps to
 * `SEARCH_BUDGET_SECONDS`, but for the full runs its top 5 needs and a last one longer than usual
 * (`OVERRUN_SECONDS`). Never throws for a team that cannot be calculated: it is counted.
 */
export async function findBestTeams({
  database,
  openTeamId,
  kqmTab,
  main,
  pool,
  locked,
  standard: chosenStandard,
  constellations,
  mode,
  weapons,
  rollKey,
  library,
  gender,
  i18n,
  onProgress,
  isCancelled = () => false,
  run = optimizeTeamKqm,
  choose = candidateTeams,
  now = () => performance.now(),
}: FindBestTeamsArgs): Promise<BestTeamsOutcome> {
  const clock = createSearchClock(now)
  const standard = kqmStandardOf(chosenStandard)
  const snapshot = searchSnapshot(database, openTeamId, kqmTab)
  const setting: SearchSetting = {
    snapshot,
    work: snapshot.clone() as ArtCharDatabase,
    openTeamId,
    kqmTab,
    standard,
    constellations,
    mode,
    weapons,
    gender,
    i18n,
  }
  const openMembers = teamOptMembers(snapshot, openTeamId).map(
    (m) => m.characterKey
  )
  const isOpen = ({ members }: Pick<Candidate, 'members'>) =>
    members.length === openMembers.length &&
    members.every((k) => openMembers.includes(k))

  const left = {
    noRotation: 0,
    conflicts: 0,
    failed: 0,
    noWeapon: 0,
    noPieces: 0,
    notTried: 0,
    outOfTime: 0,
  }
  let candidates: Candidate[] = []
  const rows = new Map<Candidate, BestTeamRow>()
  const dropped = new Set<Candidate>()
  let budgetCut = false
  let shortSeen = false
  const finalists = () => nextFull(rows, isOpen, shortSeen)
  const ranked = () => [...rows.values()].sort(byRank)
  const outcome = (interrupted: boolean): BestTeamsOutcome => ({
    rows: ranked(),
    tried: rows.size,
    left: {
      ...left,
      notTried:
        left.notTried +
        candidates.filter((c) => !rows.has(c) && !dropped.has(c)).length,
    },
    interrupted,
    budgetCut,
    close: finalists().close,
    rollKey,
  })

  const runner = createTeamRunner({ run, isCancelled, isOpen, clock })
  /** One run of a team, its row kept. True: cancelled, all left as it was */
  const calculate = async (
    candidate: Candidate,
    stage: Stage
  ): Promise<boolean> => {
    const made = await runner.calculate(setting, candidate, stage)
    if (made.kind === 'cancelled') return true
    if (made.kind === 'row') rows.set(candidate, made.row)
    else {
      // (a row its full run then fails to give is no figure to choose a team by)
      rows.delete(candidate)
      dropped.add(candidate)
      left[made.why]++
    }
    return false
  }
  const shown: Partial<Record<Stage, { done: number; total: number }>> = {}
  const report = (
    stage: Stage,
    done: number,
    planned: number,
    members?: CharacterKey[],
    among?: BestTeamsProgress['among']
  ) => {
    const last = shown[stage]
    const most = last?.done
      ? Math.floor((done * last.total) / last.done)
      : planned
    // (one is being run, unless it is the last word)
    const total = Math.max(Math.min(planned, most), members ? done + 1 : done)
    shown[stage] = { done, total }
    onProgress?.({
      stage,
      done,
      total,
      ...(among && { among }),
      members,
      rows: ranked(),
    })
  }

  try {
    const found = await chosenCandidates(
      choose,
      {
        database: snapshot,
        openTeamId,
        main,
        library,
        names: { i18n, gender },
        pool: pool.filter(
          (k) => memberSource(snapshot, k, openTeamId, mode).kind !== 'none'
        ),
        locked,
        limit: CANDIDATES_MAX,
        chosen: constellations,
        mode,
      },
      isCancelled
    )
    if (!found) return outcome(true)
    left.noRotation = found.noRotation
    left.conflicts = found.conflicts
    left.notTried = found.notTried
    candidates = found.candidates
    const order = tryingOrder(candidates, isOpen)

    // 1. a short run of each, within its share of the time and leaving that of the top 5's
    let tried = 0
    let made = 0
    /** A full run, reported first. True: cancelled */
    const runFull = async (
      candidate: Candidate,
      among?: BestTeamsProgress['among']
    ) => {
      const waiting = [...rows.values()].filter((r) => r.stage === 'estimate')
      const planned =
        made + Math.min(clock.sizes(tried).finalists, waiting.length)
      report('full', made, planned, candidate.members, among)
      await nextPaint()
      if (isCancelled() || (await calculate(candidate, 'full'))) return true
      made++
      return false
    }
    while (order.left()) {
      // (after the least there is of them, the best one's full run tells how long those take)
      if (tried >= CANDIDATES_MIN && !made) {
        const first = firstFull(rows)
        if (first && (await runFull(first[0], shown.estimate)))
          return outcome(true)
      }
      const plan = clock.sizes(tried).candidates
      const candidate = tried < plan && order.next(plan < SHORT_PLAN)
      if (!candidate) break
      const planned = Math.min(candidates.length, plan)
      report('estimate', tried, planned, candidate.members)
      await nextPaint()
      if (isCancelled() || (await calculate(candidate, 'estimate')))
        return outcome(true)
      tried++
    }
    left.outOfTime = order.left()
    budgetCut = left.outOfTime > 0

    // 2. a full run of those that make the list or may reach its top 5 (`nextFull`)
    for (;;) {
      const { next, needed } = finalists()
      const candidate = next?.[0] ?? (needed ? order.next(true) : undefined)
      if (!candidate) break
      left.outOfTime = order.left()
      if (!needed && !clock.fits()) {
        budgetCut = true
        break
      }
      if (next?.[1].erShort.length) shortSeen = true
      if (await runFull(candidate)) return outcome(true)
    }
    report('full', made, made)
    return outcome(false)
  } finally {
    // (its builds and its copies of the database are of no use to another run)
    releaseKqmBuilders(0)
    releaseKqmWorkers(0)
  }
}
