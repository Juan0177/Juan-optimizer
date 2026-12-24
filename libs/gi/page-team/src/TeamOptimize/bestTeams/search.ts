// juanlab: find the best teams, the search: a short KQM run of every candidate, a full one of the best
import type {
  KqmBuild,
  KqmResult,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  kqmBuildWorkers,
  kqmWeapons,
  optimizeTeamKqm,
  releaseKqmBuilders,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { TeamOptCancelled } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { KqmStandard } from '@genshin-optimizer/gi/solver'
import {
  kqmStandardId,
  kqmStandardOf,
  nextPaint,
  releaseKqmWorkers,
} from '@genshin-optimizer/gi/solver'
import type { i18n } from 'i18next'
import { candidateTeams } from './candidates'
import type { CandidateTeam, SearchSetting } from './candidateTeam'
import { prepareTeam, searchSnapshot } from './candidateTeam'
import { firstFull, nextFull } from './finalists'
import type { RotationLibrary } from './rotationLibrary'
import type { Stage } from './searchClock'
import { createSearchClock } from './searchClock'
import type { BestTeamRow } from './searchRows'
import { byRank, rowOf } from './searchRows'
import {
  CANDIDATES_MAX,
  CANDIDATES_MIN,
  ESTIMATE_RUN,
  FULL_RUN,
} from './searchSizes'

export type { BestTeamRow } from './searchRows'

type Candidate = Awaited<
  ReturnType<typeof candidateTeams>
>['candidates'][number]

export interface BestTeamsProgress {
  /** What runs now: a first full run comes among the estimates, to time them by */
  stage: Stage
  /**
   * The stage's runs, made and planned. The plan changes with the machine's pace, but the part of it
   * that is done never goes back
   */
  done: number
  total: number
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
    /** Not tried: too low a score, no time left, or the search stopped */
    notTried: number
    /** Of those, the ones there was no time to estimate */
    outOfTime: number
  }
  interrupted: boolean
  /** The time limit made it estimate or calculate fewer teams than it would have */
  budgetCut: boolean
  /** Teams with only an estimate that may still reach the top 3 (`nextFull`) */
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

/** A shared TC build's key: it never crosses standards or constellations */
export const tcCacheKey = (
  characterKey: CharacterKey,
  standard: KqmStandard,
  constellation: number
): string => `${characterKey}|C${constellation}|${kqmStandardId(standard)}`

/** Of the candidates tried first, every so many one with an adapted rotation */
const ADAPTED_EVERY = 5
/** How often a cancel is looked for while the candidates are chosen */
const POLL_MS = 100

/**
 * The order the candidates are tried in, should time run out: the open team, then by score, with
 * the adapted rotations (all scored below) taking the places kept for them as they go
 */
function tryingOrder(
  candidates: readonly Candidate[],
  isOpen: (c: Candidate) => boolean
): Candidate[] {
  const others = candidates.filter((c) => !isOpen(c))
  const adapted = others.filter((c) => c.rotation.kind === 'adapted')
  const ready = others.filter((c) => c.rotation.kind !== 'adapted')
  const out = candidates.filter(isOpen)
  while (ready.length || adapted.length)
    out.push(
      ...ready.splice(0, ADAPTED_EVERY - 1),
      ...adapted.splice(0, ready.length ? 1 : adapted.length)
    )
  return out
}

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
 * `SEARCH_BUDGET_SECONDS`, but for the full runs its top 3 needs. Never throws for a team that
 * cannot be calculated: it is counted.
 */
export async function findBestTeams({
  database,
  openTeamId,
  kqmTab,
  main,
  pool,
  locked,
  standard: chosenStandard,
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
    notTried: 0,
    outOfTime: 0,
  }
  let order: Candidate[] = []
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
        order.filter((c) => !rows.has(c) && !dropped.has(c)).length,
    },
    interrupted,
    budgetCut,
    close: finalists().close,
    rollKey,
  })

  const teams = new Map<Candidate, CandidateTeam>()
  // (every team shares the search's standard: a member's constellation is the only other thing)
  const cache = new Map<string, KqmBuild>()
  const cacheKeyOf = (team: CandidateTeam, k: CharacterKey) =>
    tcCacheKey(k, standard, team.teamOpt.kqm?.constellations?.[k] ?? 0)
  /** The builds found for its TC members, but those with a weapon this team does not allow them */
  const knownBuilds = (team: CandidateTeam) =>
    Object.fromEntries(
      team.tc.flatMap((k) => {
        const build = cache.get(cacheKeyOf(team, k))
        const allowed =
          build &&
          kqmWeapons(k, team.teamOpt.kqm).some(
            (w) =>
              w.key === build.weapon.key &&
              w.refinement === build.weapon.refinement
          )
        return allowed ? [[k, build]] : []
      })
    ) as KqmResult['builds']

  /** One run of a team, its row kept. True: cancelled, all left as it was */
  const calculate = async (
    candidate: Candidate,
    stage: Stage
  ): Promise<boolean> => {
    // (a row its full run then fails to give is no figure to choose a team by)
    const drop = (why: 'conflicts' | 'noWeapon' | 'failed') => {
      rows.delete(candidate)
      dropped.add(candidate)
      left[why]++
      return false
    }
    const taken = clock.run(stage)
    let player: ReturnType<CandidateTeam['player']> | undefined
    try {
      let team = teams.get(candidate)
      if (!team) {
        const { members, rotation } = candidate
        const made = await prepareTeam(setting, members, rotation)
        if (typeof made === 'string') return drop(made)
        teams.set(candidate, (team = made))
      }
      if (isCancelled()) return true
      player = team.player(stage)
      const result = await run({
        builders: kqmBuildWorkers,
        database: setting.work,
        teamId: team.teamId,
        gender,
        teamOpt: team.teamOpt,
        own: team.own,
        replay: player.replay,
        isCancelled,
        // (a full run is never started from builds: it would skip its rankings)
        ...(stage === 'full'
          ? FULL_RUN
          : { ...ESTIMATE_RUN, from: knownBuilds(team) }),
      })
      const row =
        result &&
        rowOf(setting.work, team, gender, standard, result, {
          members: candidate.members,
          rotation: candidate.rotation,
          // (real builds are only scored, as Team optimize does: that is their full run)
          stage: team.tc.length ? stage : 'full',
          current: isOpen(candidate),
        })
      if (!row) return drop('failed')
      if (stage === 'full' || team.tc.length) taken()
      rows.set(candidate, row)
      for (const k of team.tc) {
        const build = row.result.builds[k]
        if (build) cache.set(cacheKeyOf(team, k), build)
      }
      return false
    } catch (e) {
      if (e instanceof TeamOptCancelled || isCancelled()) return true
      console.error(e)
      return drop('failed')
    } finally {
      player?.close()
    }
  }
  const shown: Partial<Record<Stage, { done: number; total: number }>> = {}
  const report = (
    stage: Stage,
    done: number,
    planned: number,
    members?: CharacterKey[]
  ) => {
    const last = shown[stage]
    const most = last?.done
      ? Math.floor((done * last.total) / last.done)
      : planned
    // (one is being run, unless it is the last word)
    const total = Math.max(Math.min(planned, most), members ? done + 1 : done)
    shown[stage] = { done, total }
    onProgress?.({ stage, done, total, members, rows: ranked() })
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
        pool,
        locked,
        limit: CANDIDATES_MAX,
      },
      isCancelled
    )
    if (!found) return outcome(true)
    left.noRotation = found.noRotation
    left.conflicts = found.conflicts
    left.notTried = found.notTried
    order = tryingOrder(found.candidates, isOpen)

    // 1. a short run of each, within its share of the time and leaving that of the top 3's
    let tried = 0
    let made = 0
    /** A full run, reported first. True: cancelled */
    const runFull = async (candidate: Candidate) => {
      const waiting = [...rows.values()].filter((r) => r.stage === 'estimate')
      const planned =
        made + Math.min(clock.sizes(tried).finalists, waiting.length)
      report('full', made, planned, candidate.members)
      await nextPaint()
      if (isCancelled() || (await calculate(candidate, 'full'))) return true
      made++
      return false
    }
    for (const candidate of order) {
      // (after the least there is of them, the best one's full run tells how long those take)
      if (tried >= CANDIDATES_MIN && !made) {
        const first = firstFull(rows)
        if (first && (await runFull(first[0]))) return outcome(true)
      }
      const planned = Math.min(order.length, clock.sizes(tried).candidates)
      if (tried >= planned) break
      report('estimate', tried, planned, candidate.members)
      await nextPaint()
      if (isCancelled() || (await calculate(candidate, 'estimate')))
        return outcome(true)
      tried++
    }
    const unestimated = order.slice(tried)
    left.outOfTime = unestimated.length
    budgetCut = unestimated.length > 0

    // 2. a full run of those that make the list or may reach its top 3 (`nextFull`)
    for (;;) {
      const { next, needed } = finalists()
      const candidate = next?.[0] ?? (needed ? unestimated.shift() : undefined)
      if (!candidate) break
      left.outOfTime = unestimated.length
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
