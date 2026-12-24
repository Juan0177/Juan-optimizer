import { evaluateTeamNodes } from '@genshin-optimizer/engine/optimizers/team'
import {
  constValue,
  teamRotationNodesAsync,
} from '@genshin-optimizer/engine/team'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  DEFICIT_TOL,
  KQM_TIER_MODEL,
  scoreOf,
} from '@genshin-optimizer/gi/solver'
import type { KqmRunRequest } from './kqm'
import { buildId, kqmSetsId, kqmValues, optionOrder } from './kqmArtifacts'
import type { Missed } from './kqmRunEnergyMoves'
import { bestMissed, createKqmRunEnergyMoves } from './kqmRunEnergyMoves'
import { createKqmRunEnergyPlans } from './kqmRunEnergyPlans'
import type { KqmRunProblems } from './kqmRunProblems'
import { playedKey } from './kqmRunProblems'
import type { KqmRunSearches } from './kqmRunSearches'
import type { KqmRunSettings } from './kqmRunSettings'
import { PAIR_SETS, PAIR_SHORT_WEAPONS, PAIR_WEAPONS } from './kqmSearchSizes'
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
    exactTimeNow,
    isRefit,
    kqm,
    optimized,
    own,
    played,
    replay,
    rotationTimeNow,
  } = runSettings
  const {
    bonusStats,
    builder,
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
    effort,
    judgeRough,
    lastChange,
    bare,
    lastRead,
    lastReplayed,
    narrowed,
    ownPlays,
    playBuilds,
    problemFor,
    progress,
    rankings,
    screenedOut,
    searchArtifacts,
    setSearches,
    settleTeammates,
    settled,
  } = runSearches

  const lostOnOwnPlay = new Set<string>()
  const gearId = (ck: CharacterKey, b: KqmBuild) =>
    `${ck}|${b.weapon.key}@${b.weapon.refinement}|${kqmSetsId(b.sets)}`
  type Team = Partial<Record<CharacterKey, KqmBuild>>
  const teamGearId = (state: Team) =>
    optimized
      .map(({ characterKey: ck }) => (state[ck] ? buildId(state[ck]!) : ''))
      .join(';')
  /** Teams a pass took that turned out worse than the one before */
  const lostTeams = new Set<string>()
  const isLost = (ck: CharacterKey, build: KqmBuild, team?: Team) =>
    lostTeams.has(teamGearId({ ...builds, ...team, [ck]: build })) ||
    lostOnOwnPlay.has(gearId(ck, build)) ||
    Object.entries(team ?? {}).some(
      ([j, b]) => !!b && lostOnOwnPlay.has(gearId(j as CharacterKey, b))
    )

  const moves = createKqmRunEnergyMoves(runSettings, runProblems, runSearches, {
    isLost,
  })
  const {
    missedEnergyPair,
    missedFavonius,
    missedFavoniusTrim,
    otherWeapons,
    playHandOver,
    teamScore,
  } = moves
  const { missedEnergyPlan } = createKqmRunEnergyPlans(
    runSettings,
    runProblems,
    runSearches,
    moves,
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
          const { weapon, sets, mains, rolls, standard, layout, team } = option
          const build: KqmBuild = {
            weapon,
            sets,
            mains,
            rolls,
            ...(standard && { standard }),
            ...(layout && { layout }),
          }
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
          await searchArtifacts(ck, weapon, builds, {
            ...sets,
            roughly: { [ck]: { weapon: true } },
          }),
          async ({ build }) =>
            (
              await searchArtifacts(ck, weapon, builds, {
                setsList: [build.sets],
                setsKept: 1,
                itself: true,
              })
            )[0],
          score
        )
        let found: Missed | undefined
        for (const { build, score: found1, rough, itself } of results) {
          if (rough) continue
          // (with the teammates whose ER requirement its weapon changes searched again)
          const withTeam = await settleTeammates(ck, build, builds, { itself })
          const s = withTeam?.score ?? found1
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
          if (isLost(from, top.build, { [to]: taken.build })) return undefined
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
    for (const { characterKey: from } of optimized) {
      const held = builds[from]!.weapon.key
      if (!KQM_ONE_COPY.includes(held)) continue
      // (Quick: the holder tries only its best other weapon, half the plays)
      const others = otherWeapons(from, (key) => key === held).slice(
        0,
        effort.quick ? 1 : undefined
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
      // (a member's search in the first round takes as long as 8 of these)
      progress.begin('find', (2 - pass) * steps - i + 8 * steps)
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

  let replayedFor: string | undefined
  /** The play that the next replay is likely to ask for */
  let ahead:
    | { gear: string; rules: unknown; play: ReturnType<typeof playBuilds> }
    | undefined
  const isAhead = (gear: string) =>
    ahead?.gear === gear && ahead.rules === conditionals.value
  /** The builds played while something else is worked on (in a worker) */
  const playAhead = () => {
    const gear = teamGearId(builds)
    if (!replay || !builder || gear === replayedFor || isAhead(gear)) return
    const state = { ...builds }
    const play = Promise.resolve(playBuilds(state, state))
    play.catch(() => undefined)
    ahead = { gear, rules: conditionals.value, play }
  }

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
    const replaying = withGear ? teamGearId(state) : ''
    if (withGear && replaying === replayedFor) return false
    replayedFor = replaying
    if (withGear) lastReplayed.value = { ...state }
    lastRead.value = { ...state }
    const next = await (withGear && isAhead(replaying)
      ? ahead!.play
      : playBuilds(state, withGear ? state : {}))
    if (!next) return false
    const changed =
      !played.value ||
      playedKey(next, isRefit) !== playedKey(played.value, isRefit)
    if (!changed) ownPlays.sameAs(played.value!, next)
    bare.value = !withGear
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
    const time = exactTimeNow()
    return score && time ? { ...score, total: score.total / time } : score
  }
  /**
   * When the builds still play differently from the rotation played last (gear that changes the
   * play can flip two builds, each the better on the other's play): each scored on its own play,
   * the better one kept, with its play
   */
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

  const takeTeam = async (state: Team) => {
    for (const { characterKey: ck } of optimized) {
      if (buildId(builds[ck]!) === buildId(state[ck]!)) continue
      builds[ck] = state[ck]
      lastChange[ck] = ++descent.changes
      delete settled[ck]
    }
    await replayFor(builds, true)
  }
  type Settled = { builds: Team; score: Score | undefined }
  let accepted: Settled | undefined
  let adopted: Settled | undefined
  /** After a pass takes a better build: the team as taken, before its rounds change it */
  const noteAdopted = async () => {
    adopted = { builds: { ...builds }, score: await ownPlayScore() }
  }
  /**
   * The best of the team before a pass, the team it took and the team its rounds ended on, each
   * on its own play: what a build promised on another play may not hold, and the rounds can drift
   * away from it. True when that is the team before, whose rankings still hold.
   */
  const keepBestTeam = async () => {
    const now: Settled = {
      builds: { ...builds },
      score: await ownPlayScore(),
    }
    const before = accepted
    const taken = adopted
    accepted = now
    if (!before?.score) return false
    // (the first rounds with everything a full run may use: from the team it had settled on)
    if (!taken) {
      if (!now.score || better(before.score, now.score)) {
        await takeTeam(before.builds)
        accepted = before
      }
      return false
    }
    const wins = (a: Settled, b: Settled) =>
      !!a.score && (!b.score || better(a.score, b.score))
    if (wins(now, before) && !wins(taken, now)) return false
    await takeTeam(taken.builds)
    const real: Settled = {
      builds: taken.builds,
      score: await ownPlayScore(),
    }
    accepted = before
    if (wins(now, accepted)) accepted = now
    if (wins(real, accepted)) accepted = real
    if (accepted !== real) await takeTeam(accepted.builds)
    if (accepted !== before) return false
    lostTeams.add(teamGearId(taken.builds))
    return true
  }

  /** Forgets how the last pass went */
  const openAgain = () => {
    adopted = undefined
  }

  /** The team with its builds now: its figures, ER and what was assumed (with `rankings`) */
  const finish = async (): Promise<KqmResult | undefined> => {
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
      // (juanlab)
      ...(own.length && { own }),
      rounds: descent.rounds,
      tiers: KQM_TIER_MODEL,
      played: withoutTriedHits(played.value, builds),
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
    keepBestTeam,
    lostOnOwnPlay,
    missedBest,
    missedEnergyPair,
    missedEnergyPlan,
    missedFavonius,
    missedFavoniusTrim,
    missedHandoff,
    missedOneCopy,
    missedPair,
    noteAdopted,
    openAgain,
    playAhead,
    rankOneCopy,
    replayFor,
    settlePlay,
    teamScore,
    warmUp,
  }
}

export type KqmRunAdoption = ReturnType<typeof createKqmRunAdoption>
