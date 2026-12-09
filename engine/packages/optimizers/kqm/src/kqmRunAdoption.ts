import { isFavonius } from '@genshin-optimizer/engine/energy'
import { evaluateTeamNodes } from '@genshin-optimizer/engine/optimizers/team'
import { constValue, teamRotationNodes } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  DEFICIT_TOL,
  KQM_TIER_MODEL,
  scoreOf,
} from '@genshin-optimizer/gi/solver'
import type { KqmRunRequest } from './kqm'
import { buildId, kqmSetsId, kqmValues, optionOrder } from './kqmArtifacts'
import type { KqmRunProblems } from './kqmRunProblems'
import { playedKey } from './kqmRunProblems'
import type { KqmRunSearches } from './kqmRunSearches'
import type { KqmRunSettings } from './kqmRunSettings'
import { HANDOFF_WEAPONS, PAIR_SETS, PAIR_WEAPONS } from './kqmSearchSizes'
import { kqmEnergyRequirement } from './kqmSettings'
import type { Score } from './kqmSpace'
import { better, gainOver } from './kqmSpace'
import { kqmOwnSettings } from './kqmTeam'
import type { KqmBuild, KqmResult, KqmWeapon } from './kqmTypes'
import { KQM_ONE_COPY } from './kqmWeaponSources'

/** A build a member's own step missed, with the teammates' builds that go with it */
type Missed = {
  ck: CharacterKey
  build: KqmBuild
  gain: number
  team?: Partial<Record<CharacterKey, KqmBuild>>
}

/**
 * The missed build that gains most (`gainOver`), the first one on a tie: searches finish in any
 * order, so they are judged in the order they started
 */
export const bestMissed = (found: readonly (Missed | undefined)[]) =>
  found.reduce<Missed | undefined>(
    (best, m) => (m && (!best || m.gain > best.gain) ? m : best),
    undefined
  )

/** Runs async tasks with bounded concurrency, preserving task start order in the result array. */
const ADOPTION_CONCURRENCY = 2
export async function runBounded<T>(
  tasks: readonly (() => Promise<T>)[],
  limit: number
): Promise<T[]> {
  const out = new Array<T>(tasks.length)
  let next = 0
  const worker = async () => {
    while (next < tasks.length) {
      const i = next++
      out[i] = await tasks[i]()
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, tasks.length) }, worker)
  )
  return out
}

/**
 * What the run settles before its result: the passes for builds a member's own step missed (best,
 * pair, hand-off and Favonius builds), the warm-up, replaying the rotation for the chosen builds
 * and settling them on it, and the result
 */
export function createKqmRunAdoption(
  runSettings: KqmRunSettings,
  runProblems: KqmRunProblems,
  runSearches: KqmRunSearches,
  {
    database,
    gender,
    teamId,
    teamOpt,
  }: {
    database: KqmRunRequest['database']
    gender: KqmRunRequest['gender']
    teamId: KqmRunRequest['teamId']
    teamOpt: KqmRunRequest['teamOpt']
  }
) {
  const {
    attacksNow,
    calculator,
    calculatorFor,
    isRefit,
    kqm,
    optimized,
    played,
    replay,
    rotationTimeNow,
  } = runSettings
  const {
    bonusStats,
    builds,
    characters,
    conditionalOverrides,
    conditionals,
    constellations,
    filtersFor,
    gearOf,
    rankedMembers,
    rootOut,
    ruleConditionals,
    spaces,
    steps,
    weaponsFor,
    work,
    workFor,
    workKey,
  } = runProblems
  const {
    descent,
    emit,
    lastChange,
    lastReplayed,
    narrowed,
    playBuilds,
    problemFor,
    quick,
    rankings,
    sacrificialPlays,
    screenedOut,
    searchArtifacts,
    setSearches,
    settleTeammates,
    settled,
  } = runSearches

  /**
   * A ranked option better than its member's build (its member's search missed it: the sets it
   * screened left it out), the best such one over the team
   */
  const missedBest = async () => {
    let found:
      | {
          ck: CharacterKey
          build: KqmBuild
          gain: number
          team?: Partial<Record<CharacterKey, KqmBuild>>
        }
      | undefined
    for (const { characterKey: ck } of rankedMembers) {
      const own = builds[ck]!
      const problem = await problemFor(ck, own.weapon, builds)
      const ranking = rankings[ck]
      if (!problem || !ranking) continue
      const score = scoreOf(problem, kqmValues(own))
      const allowed = weaponsFor(ck, builds)
      for (const option of [...ranking.sets, ...ranking.weapons]) {
        // (unmet: it misses a requirement this build meets; compared only: not one to build)
        if (option.unmet || option.compare) continue
        if (!allowed.some((w) => w.key === option.weapon.key)) continue
        const gain = option.total / score.total - 1
        if (gain > 1e-9 && (!found || gain > found.gain)) {
          const { weapon, sets, mains, rolls, standard, layout, team } = option
          found = {
            ck,
            build: {
              weapon,
              sets,
              mains,
              rolls,
              ...(standard && { standard }),
              ...(layout && { layout }),
            },
            gain,
            team,
          }
        }
      }
    }
    return found
  }

  /**
   * A weapon and sets that only win together (see `PAIR_WEAPONS`): each member's best few ranked
   * weapons with its best few ranked sets, the pairs not ranked yet, searched in the workers; the
   * best one over the team that beats its member's build
   */
  const missedPair = async () => {
    const tasks: (() => Promise<Missed | undefined>)[] = []
    for (const { characterKey: ck } of rankedMembers) {
      const own = builds[ck]!
      const problem = await problemFor(ck, own.weapon, builds)
      const ranking = rankings[ck]
      if (!problem || !ranking) continue
      const score = scoreOf(problem, kqmValues(own))
      const allowed = weaponsFor(ck, builds)
      const weapons = [
        ...new Map(
          ranking.weapons
            .filter(
              (o) =>
                !o.unmet &&
                !o.compare &&
                allowed.some((w) => w.key === o.weapon.key)
            )
            .map((o) => [`${o.weapon.key}@${o.weapon.refinement}`, o.weapon])
        ).values(),
      ].slice(0, PAIR_WEAPONS)
      const setsList = [
        ...new Map(
          ranking.sets
            .filter((o) => !o.unmet)
            .map((o) => [kqmSetsId(o.sets), o.sets])
        ).values(),
      ].slice(0, PAIR_SETS)
      for (const weapon of weapons) {
        // (the build's weapon with any set, and any weapon with the build's sets: ranked already)
        if (weapon.key === own.weapon.key) continue
        const pairs = setsList.filter(
          (sets) => kqmSetsId(sets) !== kqmSetsId(own.sets)
        )
        if (!pairs.length) continue
        tasks.push(async () => {
          const results = await searchArtifacts(ck, weapon, builds, {
            setsList: pairs,
            setsKept: pairs.length,
          })
          let found: Missed | undefined
          for (const { build, score: found1 } of results) {
            // (with the teammates whose ER requirement its weapon changes searched again)
            const withTeam = await settleTeammates(ck, build, builds)
            const s = withTeam?.score ?? found1
            if (!better(s, score)) continue
            const gain = gainOver(s, score)
            if (!found || gain > found.gain)
              found = { ck, build, gain, team: withTeam?.team }
          }
          return found
        })
      }
    }
    return bestMissed(await runBounded(tasks, ADOPTION_CONCURRENCY))
  }

  /**
   * A 4-piece set handed to a teammate: the teammate wears it (its weapon kept,
   * its artifacts searched with it), then the member who wore it searches its own sets again
   * (its weapon kept). A set whose effect the team shares and does not stack (Heart of the
   * Furnace's) is worth most on whoever keeps it up, but one member's step never moves it: taking
   * it alone doubles it, giving it up alone loses it. The best such pair over the team that beats
   * the team's builds.
   */
  const missedHandoff = async () => {
    const tasks: (() => Promise<Missed | undefined>)[] = []
    for (const { characterKey: from } of optimized) {
      const own = builds[from]!
      const [[set, count] = []] = Object.entries(own.sets)
      if (count !== 4) continue
      const problem = await problemFor(from, own.weapon, builds)
      if (!problem) continue
      const score = scoreOf(problem, kqmValues(own))
      for (const { characterKey: to } of optimized) {
        if (to === from) continue
        const theirs = builds[to]!
        if (theirs.sets[set as ArtifactSetKey] === 4) continue
        if (!spaces.get(to)?.four.includes(set as ArtifactSetKey)) continue
        tasks.push(async (): Promise<Missed | undefined> => {
          const [taken] = await searchArtifacts(to, theirs.weapon, builds, {
            setsList: [own.sets],
            setsKept: 1,
          })
          if (!taken) return undefined
          const next = { ...builds, [to]: taken.build }
          const [top] = await searchArtifacts(from, own.weapon, next)
          if (!top || !better(top.score, score)) return undefined
          return {
            ck: from,
            build: top.build,
            gain: gainOver(top.score, score),
            team: { [to]: taken.build },
          }
        })
      }
    }
    return bestMissed(await runBounded(tasks, ADOPTION_CONCURRENCY))
  }

  /**
   * The whole team's score in `state`: every member's requirements (their deficits added up),
   * then the team's damage
   */
  const teamScore = async (
    state: Partial<Record<CharacterKey, KqmBuild>>
  ): Promise<Score | undefined> => {
    let total = 0
    let deficit = 0
    for (const { characterKey: j } of optimized) {
      const build = state[j]
      const problem = build && (await problemFor(j, build.weapon, state))
      if (!build || !problem) return undefined
      const s = scoreOf(problem, kqmValues(build))
      deficit += s.deficit
      total = Math.max(total, s.total)
    }
    return { total, deficit }
  }

  /**
   * A weapon handed over: `to` takes `given` (its build with the weapon), `from` takes `weapon`,
   * and everyone else's artifacts are searched again for the Energy Recharge that moves
   */
  const playHandOver = async (
    from: CharacterKey,
    to: CharacterKey,
    given: KqmBuild,
    weapon: KqmWeapon
  ) => {
    const next = { ...builds, [to]: given }
    const [mine] = await searchArtifacts(from, weapon, next)
    if (!mine) return undefined
    next[from] = mine.build
    // (the others' artifacts for the Energy Recharge the move frees or takes away)
    const team: Partial<Record<CharacterKey, KqmBuild>> = {}
    for (const { characterKey: j } of optimized) {
      if (j === from) continue
      const theirs = next[j]!
      const problem = await problemFor(j, theirs.weapon, next)
      if (!problem) continue
      const [top] = await searchArtifacts(j, theirs.weapon, next, {
        setsList: [theirs.sets],
        setsKept: 1,
      })
      if (top && better(top.score, scoreOf(problem, kqmValues(theirs))))
        next[j] = top.build
      team[j] = next[j]!
    }
    const score = await teamScore(next)
    return score && { build: mine.build, team, score }
  }

  /**
   * A weapon handed over (see `playHandOver`), `from` taking one of `others`: the best of them that
   * beats `current` (requirements first, then damage)
   */
  const handOver = async (
    from: CharacterKey,
    to: CharacterKey,
    given: KqmBuild,
    others: KqmWeapon[],
    current: Score
  ) => {
    let found:
      | {
          ck: CharacterKey
          build: KqmBuild
          gain: number
          team?: Partial<Record<CharacterKey, KqmBuild>>
        }
      | undefined
    for (const weapon of others) {
      const move = await playHandOver(from, to, given, weapon)
      if (!move || !better(move.score, current)) continue
      const gain = gainOver(move.score, current)
      if (!found || gain > found.gain)
        found = { ck: from, build: move.build, gain, team: move.team }
    }
    return found
  }

  /** A member's best ranked weapons other than `excluded` that it may take, for a hand-over */
  const otherWeapons = (
    from: CharacterKey,
    excluded: (key: WeaponKey) => boolean
  ) => {
    const allowed = weaponsFor(from, builds)
    return [
      ...new Map(
        [...(rankings[from]?.weapons ?? [])]
          .sort((a, b) => b.total - a.total)
          .filter(
            (o) =>
              !o.compare &&
              !excluded(o.weapon.key) &&
              allowed.some((w) => w.key === o.weapon.key)
          )
          .map((o) => [`${o.weapon.key}@${o.weapon.refinement}`, o.weapon])
      ).values(),
    ].slice(0, HANDOFF_WEAPONS)
  }

  /**
   * A Favonius handed to a teammate: the teammate takes its own Favonius, the member who held one
   * takes one of its best other weapons, and everyone's artifacts are searched again for the
   * Energy Recharge that moves. The particles of a Favonius lower every teammate's requirement,
   * so one member's step keeps it where it is even when it belongs on a support: a carry holding
   * it alone meets the team's requirements, giving it up alone misses them. The best such move
   * over the team that beats the team's builds (requirements first, then damage).
   */
  const missedFavonius = async () => {
    const current = await teamScore(builds)
    if (!current) return undefined
    let found: Awaited<ReturnType<typeof handOver>>
    for (const { characterKey: from } of optimized) {
      if (!isFavonius(builds[from]!.weapon.key)) continue
      const others = otherWeapons(from, isFavonius)
      if (!others.length) continue
      for (const { characterKey: to } of optimized) {
        if (to === from || isFavonius(builds[to]!.weapon.key)) continue
        const favonius = weaponsFor(to, builds).find((w) => isFavonius(w.key))
        if (!favonius) continue
        const [given] = await searchArtifacts(to, favonius, builds)
        if (!given) continue
        const move = await handOver(from, to, given.build, others, current)
        if (move && (!found || move.gain > found.gain)) found = move
      }
    }
    return found
  }

  /**
   * The hand-overs of the one-copy weapons (`KQM_ONE_COPY`, a quest reward like Exaiphanes' Blade)
   * as the rankings last showed them: their team scores with the builds they replace
   */
  let oneCopySwaps: {
    to: CharacterKey
    build: KqmBuild
    team: Partial<Record<CharacterKey, KqmBuild>>
    score: Score
  }[] = []
  /**
   * Each one-copy weapon in the rankings of the teammates who could hold it: the teammate takes
   * it, the member holding it takes one of its best other weapons, and everyone's artifacts are
   * searched again for the Energy Recharge that moves (`takenFrom`, the swap's builds in `team`).
   * A member's own step never takes a one-copy weapon a teammate holds, so its ranking would
   * leave it out. After each `rankAll`.
   */
  const rankOneCopy = async () => {
    oneCopySwaps = []
    const current = await teamScore(builds)
    if (!current) return
    for (const { characterKey: from } of optimized) {
      const held = builds[from]!.weapon.key
      if (!KQM_ONE_COPY.includes(held)) continue
      // (Quick: the holder tries only its best other weapon, half the plays)
      const others = otherWeapons(from, (key) => key === held).slice(
        0,
        quick ? 1 : undefined
      )
      if (!others.length) continue
      for (const { characterKey: to } of optimized) {
        const ranking = rankings[to]
        if (to === from || !ranking) continue
        // (as if `from` gave it up: a one-copy weapon is no option while a teammate holds it)
        const weapon = weaponsFor(to, { ...builds, [from]: undefined }).find(
          (w) => w.key === held
        )
        if (!weapon) continue
        const [given] = await searchArtifacts(to, weapon, builds)
        if (!given) continue
        let best: Awaited<ReturnType<typeof playHandOver>>
        for (const other of others) {
          const move = await playHandOver(from, to, given.build, other)
          if (move && (!best || better(move.score, best.score))) best = move
        }
        if (!best) continue
        const build = best.team[to] ?? given.build
        const team = { ...best.team, [from]: best.build }
        delete team[to]
        oneCopySwaps.push({ to, build, team, score: best.score })
        ranking.weapons = [
          ...ranking.weapons,
          {
            ...build,
            total: best.score.total,
            unmet: best.score.deficit > current.deficit + DEFICIT_TOL,
            team,
            takenFrom: from,
          },
        ].sort(optionOrder)
      }
    }
  }

  /**
   * A one-copy weapon handed to a teammate (`rankOneCopy`'s swaps): the best of them that beats
   * the team's builds. Its first holder would keep it for good otherwise.
   */
  const missedOneCopy = async () => {
    const current = await teamScore(builds)
    if (!current) return undefined
    let found:
      | {
          ck: CharacterKey
          build: KqmBuild
          gain: number
          team?: Partial<Record<CharacterKey, KqmBuild>>
        }
      | undefined
    for (const swap of oneCopySwaps) {
      if (!better(swap.score, current)) continue
      const gain = gainOver(swap.score, current)
      if (!found || gain > found.gain)
        found = { ck: swap.to, build: swap.build, gain, team: swap.team }
    }
    return found
  }

  /**
   * Before the rounds: each member's artifacts for its starting weapon, so that the first round's
   * weapons are tried against the others' fitting artifacts, not their starting ones (one problem
   * per member; it saves a round of all the weapons' problems). Members in `order`, from `from`:
   * the team's builds after, and the team's score with them (the last member's search).
   */
  const warmUp = async (
    from: Partial<Record<CharacterKey, KqmBuild>>,
    order: CharacterKey[],
    pass: number
  ) => {
    const state = { ...from }
    let score: Score | undefined
    for (const [i, ck] of order.entries()) {
      await emit(
        {
          phase: 'search',
          round: 1,
          step: i + 1,
          steps,
          characterKey: ck,
          stage: 'artifacts',
        },
        (0.25 * (pass * steps + i)) / (2 * steps)
      )
      const start = state[ck]!
      const problem = await problemFor(ck, start.weapon, state)
      if (!problem) continue
      score = scoreOf(problem, kqmValues(start))
      const [top] = await searchArtifacts(ck, start.weapon, state)
      if (top && better(top.score, score)) {
        state[ck] = top.build
        score = top.score
      }
    }
    return { state, score }
  }

  let replayedFor: string | undefined

  /**
   * The rotation played for `state` (with its weapons and sets when `withGear`): when it plays
   * differently from before, the run counts it from now on (its time, the ER calculator's targets
   * and the rule effects follow) and true is returned
   */
  const replayFor = async (
    state: Partial<Record<CharacterKey, KqmBuild>>,
    withGear: boolean
  ) => {
    if (!replay) return false
    const replaying = withGear
      ? optimized
          .map(({ characterKey: ck }) => (state[ck] ? buildId(state[ck]!) : ''))
          .join(';')
      : ''
    if (withGear && replaying === replayedFor) return false
    replayedFor = replaying
    if (withGear) lastReplayed.value = { ...state }
    sacrificialPlays.clear()
    const next = await playBuilds(state, withGear)
    if (!next) return false
    const changed =
      !played.value ||
      playedKey(next, isRefit) !== playedKey(played.value, isRefit)
    played.value = next
    if (!changed) return false
    calculator.value = calculatorFor(
      played.value.energyRotationTime ?? rotationTimeNow()
    )
    conditionals.value = ruleConditionals()
    // (problems and searches were for the attacks before: a comparison takes its run's for
    // these, if any)
    work.value = workFor(workKey(played.value))
    setSearches.clear()
    return true
  }

  /**
   * The builds' score on the rotation as they play it (damage per second: plays differ in length)
   */
  const ownPlayScore = async () => {
    const score = await teamScore(builds)
    const time = rotationTimeNow()
    return score && time ? { ...score, total: score.total / time } : score
  }
  /**
   * When the builds still play differently from the rotation played last (gear that changes the
   * play can flip two builds, each the better on the other's play): each scored on its own play,
   * the better one kept, with its play
   */
  const lostOnOwnPlay = new Set<string>()
  const gearId = (ck: CharacterKey, b: KqmBuild) =>
    `${ck}|${b.weapon.key}@${b.weapon.refinement}|${kqmSetsId(b.sets)}`
  const settlePlay = async () => {
    const now = { ...builds }
    const last = lastReplayed.value
    if (optimized.some(({ characterKey: ck }) => !last[ck])) return
    // (only a play that changes with them can flip the builds)
    if (!(await replayFor(builds, true))) return
    const after = await ownPlayScore()
    Object.assign(builds, last)
    await replayFor(builds, true)
    const then = await ownPlayScore()
    const keepLast = !!then && (!after || better(then, after))
    const [kept, lost] = keepLast ? [last, now] : [now, last]
    // (the loser's weapons and sets: a ranking judged on the winner's play would take them again)
    for (const { characterKey: ck } of optimized)
      if (gearId(ck, lost[ck]!) !== gearId(ck, kept[ck]!))
        lostOnOwnPlay.add(gearId(ck, lost[ck]!))
    if (!keepLast) {
      Object.assign(builds, now)
      await replayFor(builds, true)
      return
    }
    for (const { characterKey: ck } of optimized)
      if (buildId(now[ck]!) !== buildId(last[ck]!)) {
        lastChange[ck] = ++descent.changes
        delete settled[ck]
      }
  }

  /** The team with its builds now: its figures, ER and what was assumed (with `rankings`) */
  const finish = (): KqmResult | undefined => {
    const { arts, weapons } = gearOf(builds)
    const finalSettings = {
      arts,
      attacks: attacksNow(),
      statFilters: filtersFor(builds),
      weapons,
      extraConditionals: conditionals.value.extra,
      conditionalOverrides,
      ...kqmOwnSettings(kqm),
      characters,
      onField: teamOpt.onField,
      bonusStats,
    }
    // (the team's formulas built once: its figures and its ER from them)
    const finalNodes = teamRotationNodes(
      database,
      teamId,
      gender,
      finalSettings
    )
    if (!finalNodes) return undefined
    const after = evaluateTeamNodes(
      database,
      teamId,
      finalSettings.attacks,
      finalNodes
    )
    const energyRecharge: KqmResult['energyRecharge'] = {}
    for (const { characterKey, path, value, min } of finalNodes.constraints ??
      [])
      if (path.at(-1) === 'enerRech_')
        energyRecharge[characterKey] = {
          target: calculator.value
            ? min * 100
            : kqmEnergyRequirement(kqm, characterKey),
          minimum: min * 100,
          value: constValue(value) * 100,
        }

    // what was counted by rule for each member's own weapon and sets (not set by the user)
    const assumed: KqmResult['assumed'] = {}
    for (const m of optimized) {
      const ck = m.characterKey
      const b = builds[ck]!
      const items = new Set<string>([b.weapon.key, ...Object.keys(b.sets)])
      assumed[ck] = (conditionals.value.ctx[ck]?.picked ?? []).filter(
        ({ path }) =>
          items.has(path[0]) &&
          kqm.passives?.[ck]?.[path[0]]?.[path[path.length - 1]] === undefined
      )
    }

    return {
      builds: { ...builds },
      constellations,
      energyRecharge,
      after,
      rankings,
      assumed,
      optimized: optimized.map((m) => m.characterKey),
      rounds: descent.rounds,
      tiers: KQM_TIER_MODEL,
      played: played.value,
      ...(narrowed.value
        ? { screenedOut }
        : rootOut
          ? { screenedOut: rootOut }
          : {}),
    }
  }

  return {
    finish,
    gearId,
    lostOnOwnPlay,
    missedBest,
    missedFavonius,
    missedHandoff,
    missedOneCopy,
    missedPair,
    rankOneCopy,
    replayFor,
    settlePlay,
    warmUp,
  }
}

export type KqmRunAdoption = ReturnType<typeof createKqmRunAdoption>
