import { isFavonius } from '@genshin-optimizer/engine/energy'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  DEFICIT_TOL,
  KQM_FOUR_STAR_SCALE,
  kqmRarity,
  kqmRollValue,
  kqmTier,
  scoreOf,
} from '@genshin-optimizer/gi/solver'
import { buildId, kqmMainValues, kqmValues } from './kqmArtifacts'
import { critHints, critOf } from './kqmOwnCrit'
import type { Itself, Roughly } from './kqmOwnPlays'
import type { KqmRunProblems } from './kqmRunProblems'
import { requiredRecharge } from './kqmRunProblems'
import type { Counter, FoundBuild, KqmRunSearches } from './kqmRunSearches'
import type { KqmRunSettings } from './kqmRunSettings'
import {
  CRIT_STEPS,
  CRIT_TUNES,
  SETTLE_AGAIN,
  sharesEnergyRecharge,
} from './kqmSearchSizes'
import type { Problem, Score } from './kqmSpace'
import { better } from './kqmSpace'
import { ADOPTION_CONCURRENCY, runBounded } from './kqmTasks'
import type { KqmBuild } from './kqmTypes'

type Team = Partial<Record<CharacterKey, KqmBuild>>

/** How far behind a team short of ER still counts: its members can make up for it, at a cost */
const SHORT_GAINS = 0.02
/** The most a team gains by a roll of ER that a member no longer needs, and by all of them */
const ROLL_GAINS = 0.018
const SPARE_GAINS = 0.1

/** What a roll of Energy Recharge gives on a build's artifacts (4★ pieces' rolls give less) */
const erRolls = ({ sets, standard }: KqmBuild) => {
  const roll = kqmRollValue('enerRech_', standard)
  const { subScale } = kqmRarity(sets, kqmMainValues())
  if (subScale === 1) return [roll]
  return kqmTier(standard)
    ? [roll, roll * KQM_FOUR_STAR_SCALE]
    : [roll * subScale]
}

export interface SettledTeam {
  team: Team
  score: Score
}

/** A member's build as settled, with its score in its `problem` */
export interface SettledMember {
  build: KqmBuild
  score: Score
  problem: Problem
}

/**
 * The team's artifacts settled after a change: the teammates whose Energy Recharge it moves, and
 * the members it leaves short, searched again with their weapons (and mostly their sets) kept
 */
export function createKqmRunSettling(
  { calculator, calculatorOn, optimized, own = [] }: KqmRunSettings,
  { builds, filtersFor, keptMembers, refitted }: KqmRunProblems,
  {
    descent,
    lastChange,
    ownPlays,
    problemFor,
    searchArtifacts,
    settled,
  }: KqmRunSearches
) {
  const members = optimized.map((m) => m.characterKey)

  /**
   * The teammates whose requirements change when `ck` holds `weapon` instead of its weapon in
   * `state` (an energy weapon: Favonius particles, a weapon's energy in the ER calculator or in
   * KQM's weapon window), and those with one for Energy Recharge that either weapon shares
   */
  const affectedBy = async (
    ck: CharacterKey,
    build: KqmBuild,
    state: Team,
    judged: { roughly?: Roughly; itself?: Itself }
  ) => {
    const { weapon, sets } = build
    const own = state[ck]
    const shares =
      sharesEnergyRecharge(weapon.key) ||
      (!!own && sharesEnergyRecharge(own.weapon.key))
    // (another refinement of the same weapon is another weapon: Favonius R1 and R5 proc unlike;
    // and a Favonius holder's own CRIT counts, whatever else it wears)
    if (
      !own ||
      (!shares &&
        !isFavonius(weapon.key) &&
        judged.itself !== 'build' &&
        own.weapon.key === weapon.key &&
        own.weapon.refinement === weapon.refinement &&
        ownPlays.playAlike(ck, own, build, judged.roughly))
    )
      return []
    const candidate = {
      ...state,
      [ck]: isFavonius(weapon.key) ? build : { ...own, weapon, sets },
    }
    const [now, then] = await Promise.all([
      ownPlays.of(state),
      ownPlays.of(candidate, judged),
    ])
    const before = filtersFor(state, calculatorOn(state, now))
    const after = filtersFor(candidate, calculatorOn(candidate, then))
    return members.filter(
      (j) =>
        j !== ck &&
        (JSON.stringify(before[j]) !== JSON.stringify(after[j]) ||
          (shares && requiredRecharge(after[j]) > 100))
    )
  }

  /**
   * The rolls of Energy Recharge that each member has to spare at what `problem` asks for with
   * `build` (none for whoever is short of it, or not in it)
   */
  const spareRolls = (problem: Problem, build: KqmBuild, state: Team) => {
    const { cons } = problem.run(kqmValues(build))
    return new Map(
      problem.members.flatMap((j, i): [CharacterKey, number[]][] => {
        const own = state[j]
        const min = problem.mins[i]
        const spare = cons[i] - min
        if (
          !own ||
          problem.paths[i].at(-1) !== 'enerRech_' ||
          !(spare >= -DEFICIT_TOL * Math.abs(min))
        )
          return []
        return [
          [j, erRolls(own).map((roll) => Math.floor(spare / roll + 1e-9))],
        ]
      })
    )
  }

  /**
   * `build` for `ck` in `state`, with the teammates whose requirements its weapon changes searched
   * again (their weapons and sets kept): their artifacts then use the ER it frees, or make up
   * what it no longer gives. Their new builds, and the team's score with them (a rough build's as
   * its own play made of it before); undefined when it changes nobody's requirement by a roll, or
   * cannot win.
   */
  const settleTeammates = async (
    ck: CharacterKey,
    build: KqmBuild,
    state: Team,
    {
      counter,
      rough,
      itself,
      found,
      than,
    }: {
      counter?: Counter
      rough?: boolean
      itself?: Itself
      /** `build` as it was found, the teammates as they were */
      found?: Pick<FoundBuild, 'problem' | 'score'>
      /** Only where the team can come to more than this */
      than?: Score
    } = {}
  ): Promise<{ team: Team; score: Score } | undefined> => {
    const roughly: Roughly | undefined = rough
      ? { [ck]: { weapon: true, sets: true } }
      : undefined
    const asOwn = { roughly, itself, ownSets: true } as const
    let affected = await affectedBy(ck, build, state, asOwn)
    if (!affected.length) return undefined
    const next = { ...state, [ck]: build }
    const now = found && (await problemFor(ck, state[ck]!.weapon, state))
    if (now) {
      const had = spareRolls(now, state[ck]!, state)
      const has = spareRolls(found.problem, build, state)
      affected = affected.filter(
        (j) => has.get(j)?.join() !== had.get(j)?.join() || !has.has(j)
      )
      if (!affected.length) return undefined
      const spare = affected.reduce((sum, j) => {
        const { mains, rolls } = state[j]!
        const most =
          mains.sands === 'enerRech_'
            ? Number.POSITIVE_INFINITY
            : (rolls.enerRech_ ?? 0)
        return sum + Math.min(most, has.get(j)?.at(-1) ?? 0)
      }, 0)
      const gains = Math.max(
        affected.every((j) => has.has(j)) ? 0 : SHORT_GAINS,
        Math.min(SPARE_GAINS, ROLL_GAINS * spare)
      )
      if (
        than &&
        than.deficit <= DEFICIT_TOL &&
        found.score.total * (1 + gains) < than.total
      )
        return undefined
    }
    const team: Team = {}
    let score: Score | undefined
    for (const j of affected) {
      const own = next[j]!
      const problem = await problemFor(j, own.weapon, next, asOwn)
      if (!problem) continue
      const current = scoreOf(problem, kqmValues(own))
      const [top] = await searchArtifacts(j, own.weapon, next, {
        setsList: [own.sets],
        setsKept: 1,
        counter,
        ...asOwn,
      })
      if (top && better(top.score, current)) {
        next[j] = top.build
        team[j] = top.build
        score = top.score
      } else score = current
    }
    if (!score) return undefined
    const factor = (rough && ownPlays.factor(ck, build, state)) || 1
    return { team, score: { ...score, total: score.total * factor } }
  }

  /**
   * The whole team's score in `state`. With the ER calculator one member's problem holds every
   * member's requirements, so one (`prefer`, usually cached) scores the team
   */
  const teamScore = async (
    state: Team,
    prefer?: CharacterKey
  ): Promise<Score | undefined> => {
    if (calculator.value) {
      const ck =
        (prefer && state[prefer] ? prefer : undefined) ??
        members.find((k) => state[k])
      if (!ck) return undefined
      const build = state[ck]!
      const problem = await problemFor(ck, build.weapon, state)
      return problem && scoreOf(problem, kqmValues(build))
    }
    const scores = await Promise.all(
      members.map(async (j) => {
        const build = state[j]
        const problem = build && (await problemFor(j, build.weapon, state))
        return problem && scoreOf(problem, kqmValues(build))
      })
    )
    let total = 0
    let deficit = 0
    for (const s of scores) {
      if (!s) return undefined
      deficit += s.deficit
      total = Math.max(total, s.total)
    }
    return { total, deficit }
  }

  /** The members who miss an ER requirement in `problem` at `build` (by more than `DEFICIT_TOL`) */
  const shortIn = (problem: Problem, build: KqmBuild) => {
    const { cons } = problem.run(kqmValues(build))
    return problem.members.filter((_, i) => {
      const min = problem.mins[i]
      return (
        problem.paths[i]?.at(-1) === 'enerRech_' &&
        !(cons[i] >= min) &&
        (min - (cons[i] || 0)) / Math.max(Math.abs(min), 1e-9) > DEFICIT_TOL
      )
    })
  }

  /** Members missing an ER requirement in `state` */
  const shortErMembers = async (
    state: Team,
    prefer?: CharacterKey
  ): Promise<CharacterKey[]> => {
    const short = new Set<CharacterKey>()
    const asked = calculator.value
      ? [
          (prefer && state[prefer] ? prefer : undefined) ??
            members.find((k) => state[k])!,
        ]
      : members
    for (const j of asked) {
      const build = state[j]
      const problem = build && (await problemFor(j, build.weapon, state))
      if (build && problem)
        // (juanlab: an own member's build stays as it is)
        for (const k of shortIn(problem, build))
          if (!own.includes(k)) short.add(k)
    }
    return [...short]
  }

  /** Whether `ck` itself misses its ER requirement as it is settled */
  const ownErShort = (ck: CharacterKey, { build, problem }: SettledMember) =>
    shortIn(problem, build).includes(ck)

  /** `ck`'s artifacts searched again in `state` */
  const settleMember = async (
    ck: CharacterKey,
    state: Team,
    fixedSets: boolean
  ): Promise<SettledMember | undefined> => {
    const own = state[ck]!
    const problem = await problemFor(ck, own.weapon, state)
    if (!problem) return undefined
    const current = scoreOf(problem, kqmValues(own))
    const [top] = await searchArtifacts(
      ck,
      own.weapon,
      state,
      fixedSets ? { setsList: [own.sets], setsKept: 1 } : undefined
    )
    return top && better(top.score, current)
      ? top
      : { build: own, score: current, problem }
  }

  /** Settles `ck` keeping its sets first, opening all sets only if `ck` still misses its own ER */
  const settleMemberOrSets = async (ck: CharacterKey, state: Team) => {
    let best = await settleMember(ck, state, true)
    if (best && ownErShort(ck, best)) {
      const free = await settleMember(ck, state, false)
      if (free && better(free.score, best.score)) best = free
    }
    return best
  }

  /** Re-settles short members after a Favonius holder's CRIT shifts team ER targets */
  const settleFavDeficits = async (
    next: Team,
    prefer?: CharacterKey
  ): Promise<Score | undefined> => {
    let last = prefer
    let score = await teamScore(next, last)
    if (
      !score ||
      score.deficit <= DEFICIT_TOL ||
      !members.some((k) => isFavonius(next[k]?.weapon.key))
    )
      return score
    for (
      let pass = 0;
      score.deficit > DEFICIT_TOL && pass < SETTLE_AGAIN;
      pass++
    ) {
      const short = await shortErMembers(next, last)
      if (!short.length) break
      let moved = false
      for (const k of short) {
        const before = buildId(next[k]!)
        const found = await settleMember(k, next, true)
        if (found && buildId(found.build) !== before) {
          next[k] = found.build
          last = k
          moved = true
        }
      }
      if (!moved) break
      score = await teamScore(next, last)
      if (!score) return undefined
    }
    return score
  }

  /** These builds taken on, where they are others than now */
  const take = (team: Team) => {
    for (const ck of members) {
      const build = team[ck]
      if (!build || buildId(build) === buildId(builds[ck]!)) continue
      builds[ck] = build
      lastChange[ck] = ++descent.changes
      delete settled[ck]
    }
  }
  /** A run that refits or keeps some members changes only the others */
  const mayChange = (ck: CharacterKey) =>
    (!refitted || refitted.has(ck)) && !keptMembers.has(ck)

  /**
   * A Favonius holder with more CRIT Rate on its artifacts, each with just enough to spare the team
   * a roll of Energy Recharge more: the first, the last and some between. And with the least of the
   * first step down.
   */
  const critSteps = async (ck: CharacterKey, state: Team, freely?: boolean) => {
    const own = state[ck]!
    const problem = await problemFor(ck, own.weapon, state)
    if (!problem) return []
    const { cons } = problem.run(kqmValues(own))
    const roll = kqmRollValue('enerRech_', own.standard)
    /** The rolls of Energy Recharge the team can do without (below 0: it lacks some) */
    const spareWith = (build: KqmBuild) => {
      const filters = filtersFor({ ...state, [ck]: build })
      return problem.members.reduce((sum, member, i) => {
        const { mains, rolls } = state[member] ?? {}
        if (!mains || problem.paths[i].at(-1) !== 'enerRech_') return sum
        const spare = cons[i] - requiredRecharge(filters[member]) / 100
        // (no more than it has: the rest is no use to it, unless a set or its sands gives some)
        return (
          sum +
          Math.min(
            Math.floor(spare / roll + 1e-9),
            freely || mains.sands === 'enerRech_'
              ? Number.POSITIVE_INFINITY
              : (rolls?.enerRech_ ?? 0)
          )
        )
      }, 0)
    }
    const now = spareWith(own)
    const crit = critOf(own)
    const hints = critHints(own)
    const higher = hints.filter((h) => h.crit > crit + 1e-9)
    const more: KqmBuild[] = []
    let most = now
    for (const { hint } of higher) {
      const spare = spareWith(hint)
      if (spare <= most) continue
      most = spare
      more.push(hint)
    }
    // (with other sets a teammate can need less than a roll fewer: all the CRIT it can have)
    const top = higher.at(-1)?.hint
    if (freely && top && !more.includes(top)) more.push(top)
    let less: KqmBuild | undefined
    let fewer = now
    for (const { hint } of hints
      .filter((h) => h.crit < crit - 1e-9)
      .reverse()) {
      const spare = spareWith(hint)
      if (less && spare < fewer) break
      if (spare >= now) continue
      fewer = spare
      less = hint
    }
    const last = more.length - 1
    const tried = more.filter(
      (_, i) =>
        last < CRIT_STEPS ||
        Array.from({ length: CRIT_STEPS }, (_, n) =>
          Math.round((n * last) / (CRIT_STEPS - 1))
        ).includes(i)
    )
    return less ? [less, ...tried] : tried
  }

  /** `ck` with no less CRIT Rate than `hint`, the teammates settled for the Energy it gives them */
  const withCritOf = async (
    ck: CharacterKey,
    hint: KqmBuild,
    state: Team,
    freely?: boolean
  ): Promise<SettledTeam | undefined> => {
    const next: Team = { ...state, [ck]: hint }
    const [top] = await searchArtifacts(ck, hint.weapon, next, {
      setsList: [hint.sets],
      setsKept: 1,
      keepCrit: true,
    })
    if (!top) return undefined
    next[ck] = top.build
    let last = ck
    const before = filtersFor(state)
    const after = filtersFor(next)
    for (const j of members) {
      if (
        j === ck ||
        !mayChange(j) ||
        requiredRecharge(after[j]) === requiredRecharge(before[j])
      )
        continue
      const found = await settleMember(j, next, !freely)
      if (!found) continue
      next[j] = found.build
      last = j
    }
    const score = await settleFavDeficits(next, last)
    return score && { team: next, score }
  }

  /**
   * `state` with more or less CRIT Rate on its Favonius holders, for the Energy Recharge that it
   * spares the team or takes: a holder's own search does not see what a teammate gains or could
   * make up for, and no teammate's search changes it. Undefined: none is better.
   */
  const withCritTuned = async (
    state: Team,
    { freely }: { freely?: boolean } = {}
  ): Promise<SettledTeam | undefined> => {
    const now = calculator.value && (await teamScore(state))
    if (!now) return undefined
    let tuned: SettledTeam | undefined
    for (let n = 0; n < CRIT_TUNES; n++) {
      const team = tuned?.team ?? state
      const tasks: (() => ReturnType<typeof withCritOf>)[] = []
      for (const ck of members)
        if (isFavonius(team[ck]!.weapon.key) && mayChange(ck))
          for (const hint of await critSteps(ck, team, freely))
            tasks.push(() => withCritOf(ck, hint, team, freely))
      let best = tuned
      for (const found of await runBounded(tasks, ADOPTION_CONCURRENCY))
        if (found && better(found.score, best?.score ?? now)) best = found
      if (best === tuned) break
      tuned = best
    }
    return tuned
  }
  /** The team's builds with it; whether that is another team */
  const tuneCrit = async () => {
    const tuned = await withCritTuned(builds)
    if (tuned) take(tuned.team)
    return !!tuned
  }

  /**
   * The members short of their ER target as the rotation plays now (gear taken on can change it)
   * take more of it on their own artifacts, their weapon and sets kept, or a Favonius holder more
   * CRIT Rate: the round's first member would make up for it otherwise, with whatever weapon spares
   * the team some Energy. The members still short after it.
   */
  const settleShort = async (): Promise<CharacterKey[]> => {
    if (!calculator.value) return []
    let short = await shortErMembers(builds)
    // (a Favonius holder's own CRIT moves every target: they are looked at again after it)
    for (let again = 0; short.length && again <= SETTLE_AGAIN; again++) {
      const before = descent.changes
      for (const ck of short) {
        const found = mayChange(ck) && (await settleMember(ck, builds, true))
        if (found) take({ [ck]: found.build })
      }
      if (descent.changes === before) break
      short = await shortErMembers(builds)
    }
    if (!short.length) return short
    await tuneCrit()
    return shortErMembers(builds)
  }

  return {
    ownErShort,
    settleFavDeficits,
    settleMember,
    settleMemberOrSets,
    settleShort,
    settleTeammates,
    shortErMembers,
    take,
    teamScore,
    tuneCrit,
    withCritTuned,
  }
}

export type KqmRunSettling = ReturnType<typeof createKqmRunSettling>
