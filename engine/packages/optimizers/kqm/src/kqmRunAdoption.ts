import { evaluateTeamNodes } from '@genshin-optimizer/engine/optimizers/team'
import {
  constValue,
  teamRotationNodesAsync,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  DEFICIT_TOL,
  KQM_TIER_MODEL,
  scoreOf,
} from '@genshin-optimizer/gi/solver'
import type { KqmRunRequest } from './kqm'
import {
  kqmSetsId,
  kqmValues,
  optionBuild,
  optionOrder,
  teamBuildsId,
} from './kqmArtifacts'
import { createKqmLostTeams } from './kqmLostTeams'
import { createKqmRunBestTeam } from './kqmRunBestTeam'
import type { KqmRunCatchUp } from './kqmRunCatchUp'
import type { Missed } from './kqmRunEnergyMoves'
import { bestMissed, createKqmRunEnergyMoves } from './kqmRunEnergyMoves'
import { createKqmRunEnergyPlans } from './kqmRunEnergyPlans'
import { createKqmRunNearOptions } from './kqmRunNearOptions'
import type { KqmRunPlays } from './kqmRunPlays'
import type { KqmRunProblems } from './kqmRunProblems'
import type { KqmRunSearches } from './kqmRunSearches'
import { createKqmRunSetMoves } from './kqmRunSetMoves'
import type { KqmRunSettings } from './kqmRunSettings'
import type { KqmRunSettling } from './kqmRunSettling'
import {
  OWN_PLAYS_TRIED,
  PAIR_SETS,
  PAIR_SHORT_WEAPONS,
  PAIR_WEAPONS,
} from './kqmSearchSizes'
import { kqmEnergyRequirement } from './kqmSettings'
import type { Score } from './kqmSpace'
import { better, gainOver } from './kqmSpace'
import { ADOPTION_CONCURRENCY, runBounded } from './kqmTasks'
import { kqmOwnSettings, withoutTriedHits } from './kqmTeam'
import type { KqmBuild, KqmResult } from './kqmTypes'
import { KQM_ONE_COPY } from './kqmWeaponSources'

/**
 * What the run settles before its result: the passes for builds a member's own step missed (best,
 * pair, hand-off and Favonius builds), the warm-up, replaying the rotation for the chosen builds
 * and settling them on it, and the result
 */
export function createKqmRunAdoption(
  runSettings: KqmRunSettings,
  runProblems: KqmRunProblems,
  runSearches: KqmRunSearches,
  runSettling: KqmRunSettling,
  runCatchUp: KqmRunCatchUp,
  runPlays: KqmRunPlays,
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
  const { attacksNow, calculator, kqm, optimized, own, played } = runSettings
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
    steps,
    weaponsFor,
  } = runProblems
  const {
    descent,
    effort,
    judgeRough,
    problemFor,
    progress,
    rankings,
    searchArtifacts,
  } = runSearches
  const { settleTeammates, teamScore } = runSettling

  type Team = Partial<Record<CharacterKey, KqmBuild>>
  /** The weapons, sets and main stats of the team now */
  const teamGear = () =>
    JSON.stringify(
      optimized.map(({ characterKey: ck }) => {
        const { weapon, sets, mains } = builds[ck]!
        return [weapon.key, weapon.refinement, kqmSetsId(sets), mains]
      })
    )
  const lostTeams = createKqmLostTeams(builds)
  const { isLost, loseTeam } = lostTeams
  const bestTeam = createKqmRunBestTeam(
    runSettings,
    runProblems,
    runSearches,
    runSettling,
    runPlays,
    lostTeams
  )

  const moves = createKqmRunEnergyMoves(
    runSettings,
    runProblems,
    runSearches,
    runSettling,
    { isLost }
  )
  const { missedEnergyPair, missedFavonius, otherWeapons, playHandOver } = moves
  const nearOptions = createKqmRunNearOptions(
    runProblems,
    runSearches,
    runSettling,
    runCatchUp,
    isLost
  )
  const { missedNearOption, onOwnPlay } = nearOptions
  const { missedHandoff } = createKqmRunSetMoves(
    runSettings,
    runProblems,
    runSearches,
    runSettling,
    nearOptions,
    moves,
    isLost
  )
  const { missedEnergyPlan } = createKqmRunEnergyPlans(
    runSettings,
    runProblems,
    runSearches,
    runSettling,
    isLost
  )

  /**
   * A ranked option better than its member's build (its member's search missed it: the sets it
   * screened left it out), the best such one over the team
   */
  const missedBest = async () => {
    let found: Missed | undefined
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
          const build = optionBuild(option)
          const { team } = option
          if (isLost(ck, build, team)) continue
          found = { ck, build, gain, team }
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
      const bestWith = async (
        weapon: KqmBuild['weapon'],
        sets?: Parameters<typeof searchArtifacts>[3]
      ) => {
        const results = await judgeRough(
          ck,
          builds,
          await searchArtifacts(ck, weapon, builds, {
            ...sets,
            roughly: { [ck]: { weapon: true } },
          }),
          async ({ build }) =>
            (
              await searchArtifacts(ck, weapon, builds, {
                setsList: [build.sets],
                setsKept: 1,
                itself: 'gear',
              })
            )[0],
          score
        )
        let found: Missed | undefined
        for (const found1 of results) {
          const { build, rough, itself } = found1
          if (rough) continue
          // (with the teammates whose ER requirement its weapon changes searched again)
          const withTeam = await settleTeammates(ck, build, builds, {
            itself,
            found: found1,
            than: score,
          })
          const s = withTeam?.score ?? found1.score
          if (!better(s, score)) continue
          if (isLost(ck, build, withTeam?.team)) continue
          const gain = gainOver(s, score)
          if (!found || gain > found.gain)
            found = { ck, build, gain, team: withTeam?.team }
        }
        return found
      }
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
      const short = ranking.weapons
        .filter(
          (o) =>
            o.unmet &&
            !o.compare &&
            o.total > score.total &&
            o.weapon.key !== own.weapon.key &&
            allowed.some((w) => w.key === o.weapon.key) &&
            !!o.shortfalls?.length &&
            o.shortfalls.every(
              (s) => s.characterKey === ck && s.path.at(-1) === 'enerRech_'
            )
        )
        .sort((a, b) => b.total - a.total)
        .slice(0, PAIR_SHORT_WEAPONS)
      for (const { weapon } of short) tasks.push(() => bestWith(weapon))
      for (const weapon of weapons) {
        // (the build's weapon with any set, and any weapon with the build's sets: ranked already)
        if (weapon.key === own.weapon.key) continue
        const pairs = setsList.filter(
          (sets) => kqmSetsId(sets) !== kqmSetsId(own.sets)
        )
        if (!pairs.length) continue
        tasks.push(() =>
          bestWith(weapon, { setsList: pairs, setsKept: pairs.length })
        )
      }
    }
    return bestMissed(await runBounded(tasks, ADOPTION_CONCURRENCY))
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
    if (
      !optimized.some(({ characterKey: ck }) =>
        KQM_ONE_COPY.includes(builds[ck]!.weapon.key)
      )
    )
      return
    const current = await teamScore(builds)
    if (!current) return
    const handOvers: (() => Promise<
      ((typeof oneCopySwaps)[number] & { from: CharacterKey }) | undefined
    >)[] = []
    for (const { characterKey: from } of optimized) {
      const held = builds[from]!.weapon.key
      if (!KQM_ONE_COPY.includes(held)) continue
      // (settling: the holder tries only its best other weapon, half the plays)
      const others = otherWeapons(from, (key) => key === held).slice(
        0,
        effort.settling ? 1 : undefined
      )
      if (!others.length) continue
      for (const { characterKey: to } of optimized) {
        if (to === from || !rankings[to]) continue
        // (as if `from` gave it up: a one-copy weapon is no option while a teammate holds it)
        const weapon = weaponsFor(to, { ...builds, [from]: undefined }).find(
          (w) => w.key === held
        )
        if (!weapon) continue
        handOvers.push(async () => {
          const [given] = await searchArtifacts(to, weapon, builds)
          if (!given) return undefined
          let best: Awaited<ReturnType<typeof playHandOver>>
          for (const move of await Promise.all(
            others.map((other) => playHandOver(from, to, given.build, other))
          ))
            if (move && (!best || better(move.score, best.score))) best = move
          if (!best) return undefined
          const build = best.team[to] ?? given.build
          const team = { ...best.team, [from]: best.build }
          delete team[to]
          return { from, to, build, team, score: best.score }
        })
      }
    }
    for (const swap of await runBounded(handOvers, ADOPTION_CONCURRENCY)) {
      if (!swap) continue
      const { from, to, build, team, score } = swap
      oneCopySwaps.push(swap)
      const ranking = rankings[to]!
      ranking.weapons = [
        ...ranking.weapons,
        {
          ...build,
          total: score.total,
          unmet: score.deficit > current.deficit + DEFICIT_TOL,
          team,
          takenFrom: from,
        },
      ].sort(optionOrder)
    }
  }

  /**
   * A one-copy weapon handed to a teammate (`rankOneCopy`'s swaps): the best of them that beats
   * the team's builds. Its first holder would keep it for good otherwise.
   */
  const missedOneCopy = async () => {
    if (!oneCopySwaps.length) return undefined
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
      if (isLost(swap.to, swap.build, swap.team)) continue
      const gain = gainOver(swap.score, current)
      if (!found || gain > found.gain)
        found = { ck: swap.to, build: swap.build, gain, team: swap.team }
    }
    return found
  }

  let warmedUp = 0
  /**
   * Before the rounds: each member's artifacts for its starting weapon, so that the first round's
   * weapons are tried against the others' fitting artifacts, not their starting ones (one problem
   * per member; it saves a round of all the weapons' problems). Members in `order`, from `from`:
   * the team's builds after, and the team's score with them (the last member's search).
   */
  const warmUp = async (from: Team, order: CharacterKey[]) => {
    const state = { ...from }
    let score: Score | undefined
    for (const ck of order) {
      // (a member's search in the first round takes as long as 8 of these)
      progress.begin('find', 10 * steps - warmedUp++)
      await progress.report({ characterKey: ck })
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

  /**
   * The best team that a look finds, if it holds on its own play: one that does not is lost, and
   * the look finds the next
   */
  const holding = async (
    look: () => Promise<Missed | undefined>
  ): Promise<Missed | undefined> => {
    for (let n = 0; n < OWN_PLAYS_TRIED; n++) {
      const missed = await look()
      if (!missed) return undefined
      const real = await onOwnPlay(missed)
      if (real) return real
      const { ck, build, team } = missed
      loseTeam({ ...builds, ...team, [ck]: build })
    }
    return undefined
  }

  /** What the result tells of a team, by the play and the rules as they are now */
  const figuresOf = async (
    state: Team
  ): Promise<
    | Pick<KqmResult, 'after' | 'assumed' | 'energyRecharge' | 'played'>
    | undefined
  > => {
    const { arts, weapons } = gearOf(state)
    const { ctx, extra } = conditionals.value
    const calculated = !!calculator.value
    const play = withoutTriedHits(played.value, state)
    const finalSettings = {
      arts,
      // (juanlab: the attacks the result keeps, without the hits of gear only tried: `after.attacks`
      // is read by their places)
      attacks: play?.attacks ?? attacksNow(),
      statFilters: filtersFor(state),
      weapons,
      extraConditionals: extra,
      conditionalOverrides,
      ...kqmOwnSettings(kqm),
      characters,
      onField: teamOpt.onField,
      bonusStats,
    }
    // (the team's formulas built once: its figures and its ER from them)
    const finalNodes = await teamRotationNodesAsync(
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
          target: calculated
            ? min * 100
            : kqmEnergyRequirement(kqm, characterKey),
          minimum: min * 100,
          value: constValue(value) * 100,
        }

    // what was counted by rule for each member's own weapon and sets (not set by the user)
    const assumed: KqmResult['assumed'] = {}
    for (const m of optimized) {
      const ck = m.characterKey
      const b = state[ck]!
      const items = new Set<string>([b.weapon.key, ...Object.keys(b.sets)])
      assumed[ck] = (ctx[ck]?.picked ?? []).filter(
        ({ path }) =>
          items.has(path[0]) &&
          kqm.passives?.[ck]?.[path[0]]?.[path[path.length - 1]] === undefined
      )
    }
    return { after, assumed, energyRecharge, played: play }
  }

  /** The last team's figures: the early result's are the final one's when nothing better is found */
  let figured:
    | { of: readonly unknown[]; figures: ReturnType<typeof figuresOf> }
    | undefined
  /** The team with its builds now: its figures, ER and what was assumed (with `rankings`) */
  const finish = async (): Promise<KqmResult | undefined> => {
    const now = { ...builds }
    const { rounds } = descent
    const of = [teamBuildsId(now), played.value, conditionals.value]
    if (!figured || figured.of.some((x, i) => x !== of[i]))
      figured = { of, figures: figuresOf(now) }
    const figures = await figured.figures
    return (
      figures && {
        ...figures,
        builds: now,
        constellations,
        rankings,
        optimized: optimized.map((m) => m.characterKey),
        // (juanlab)
        ...(own.length && { own }),
        rounds,
        tiers: KQM_TIER_MODEL,
      }
    )
  }

  return {
    ...bestTeam,
    finish,
    holding,
    isLost,
    missedBest,
    missedEnergyPair,
    missedEnergyPlan,
    missedNearOption,
    missedFavonius,
    missedHandoff,
    missedOneCopy,
    missedPair,
    rankOneCopy,
    teamGear,
    warmUp,
  }
}

export type KqmRunAdoption = ReturnType<typeof createKqmRunAdoption>
