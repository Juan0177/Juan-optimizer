import { TeamOptSettingsError } from '@genshin-optimizer/engine/optimizers/team'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import type { KqmSets } from '@genshin-optimizer/gi/solver'
import {
  DEFICIT_TOL,
  KQM_TIER_MODEL,
  kqmTier,
  prepareKqmWorkers,
  releaseKqmWorkers,
} from '@genshin-optimizer/gi/solver'
import { kqmValues } from './kqmArtifacts'
import { createKqmRunAdoption } from './kqmRunAdoption'
import { createKqmRunCatchUp } from './kqmRunCatchUp'
import type { Missed } from './kqmRunEnergyMoves'
import { createKqmRunPlays } from './kqmRunPlays'
import {
  createKqmRunProblems,
  keepRunWork,
  requiredRecharge,
  rootOf,
} from './kqmRunProblems'
import { createKqmRunRounds } from './kqmRunRounds'
import { createKqmRunSearches } from './kqmRunSearches'
import { createKqmRunSettings } from './kqmRunSettings'
import { createKqmRunSettling } from './kqmRunSettling'
import { ADOPT_PASSES, ADOPT_ROUNDS, REPLAYS } from './kqmSearchSizes'
import { better } from './kqmSpace'
import { withoutTriedHits } from './kqmTeam'
import type { KqmResult, KqmRunArgs, KqmWeapon } from './kqmTypes'
import { KQM_ONE_COPY } from './kqmWeaponSources'
import { kqmCompareRefinements } from './kqmWeapons'

export const optimizeTeamKqm = (args: KqmRunArgs) => runKqm(args)

/** Workers are kept this long after a comparison (the next pick needs them again) */
const COMPARE_WORKERS_KEPT_MS = 30_000

/** Re-rank one member for a chosen weapon/set pair, keeping every teammate's build fixed. */
export async function compareTeamKqm({
  result,
  characterKey,
  weapon,
  sets,
  onPreview,
  ...args
}: Omit<KqmRunArgs, 'maxRounds'> & {
  result: KqmResult
  characterKey: CharacterKey
  weapon: KqmWeapon
  sets: KqmSets
  /**
   * The team with the pick, as soon as its build is found (its rankings not yet: `rankings` has
   * none); the result follows with this member's rankings
   */
  onPreview?: (preview: KqmResult) => void
}): Promise<KqmResult | undefined> {
  return runKqm({
    ...args,
    maxRounds: 0,
    comparison: { result, characterKey, weapon, sets, onPreview },
  })
}

/** What a KQM run takes: the run's arguments and, for a gear pick, the result it compares with */
export type KqmRunRequest = KqmRunArgs & {
  comparison?: {
    result: KqmResult
    characterKey: CharacterKey
    weapon: KqmWeapon
    sets: KqmSets
    onPreview?: (preview: KqmResult) => void
  }
}

async function runKqm({
  database,
  teamId,
  gender,
  teamOpt,
  onStep,
  isCancelled = () => false,
  maxRounds = 3,
  replay: replayRaw,
  attackStates,
  onEarly,
  from,
  atLeast,
  only,
  own: ownRaw,
  searchOnly,
  skipRankings,
  keepWorkers,
  inline,
  builders,
  summaryOnly,
  mainsSearched,
  initialPlayed,
  baseEr,
  spaceLimits,
  comparison,
}: KqmRunRequest): Promise<KqmResult | undefined> {
  const runSettings = createKqmRunSettings({
    attackStates,
    comparison,
    database,
    from,
    initialPlayed,
    isCancelled,
    only,
    // (juanlab: a gear pick's are its run's)
    own: ownRaw ?? comparison?.result.own,
    replay: replayRaw,
    teamId,
    teamOpt,
  })
  const { calculator, optimized, own, played } = runSettings

  if (!optimized.length && !own.length) return undefined
  const runProblems = createKqmRunProblems(runSettings, {
    builders,
    comparison,
    database,
    from,
    gender,
    inline,
    isCancelled,
    only,
    searchOnly,
    skipRankings,
    spaceLimits,
    atLeast,
    teamId,
    teamOpt,
  })
  const {
    builds,
    constellations,
    filtersFor,
    given,
    keptMembers,
    lockRefitSpace,
    refitted,
    root,
    spaces,
    work,
    workKey,
  } = runProblems
  const runSearches = createKqmRunSearches(runSettings, runProblems, {
    comparison,
    database,
    from,
    inline,
    isCancelled,
    mainsSearched,
    onStep,
    skipRankings,
  })
  const {
    cancelled,
    descent,
    noteScore,
    ownPlays,
    progress,
    rankings,
    searchArtifacts,
    settled,
  } = runSearches
  const runSettling = createKqmRunSettling(
    runSettings,
    runProblems,
    runSearches
  )
  const { settleShort, settleTeammates, take, teamScore, tuneCrit } =
    runSettling
  const runCatchUp = createKqmRunCatchUp(runSettings, runProblems, runSearches)
  const runPlays = createKqmRunPlays(runSettings, runProblems, runSearches)
  const { replayFor } = runPlays
  const runRounds = createKqmRunRounds(
    runSettings,
    runProblems,
    runSearches,
    runSettling,
    runCatchUp,
    { isCancelled, playAhead: comparison ? undefined : runPlays.playAhead }
  )
  const { descend, rankAll, widen } = runRounds
  const runAdoption = createKqmRunAdoption(
    runSettings,
    runProblems,
    runSearches,
    runSettling,
    runCatchUp,
    runPlays,
    { database, gender, teamId, teamOpt }
  )
  const {
    finish,
    holding,
    isLost,
    keepBestTeam,
    missedBest,
    missedEnergyPair,
    missedEnergyPlan,
    missedNearOption,
    missedFavonius,
    missedHandoff,
    missedOneCopy,
    missedPair,
    noteAdopted,
    noteTaken,
    rankOneCopy,
    settlePlay,
    takeBetter,
    teamGear,
    warmUp,
  } = runAdoption
  // (juanlab: every member keeps its build: nothing to search, the rotation played with them)
  if (!optimized.length) {
    if (!initialPlayed) await replayFor(builds, true)
    return finish()
  }
  /** After the rankings: where a better build may be, the first one found is taken */
  const looks: readonly (() => Promise<Missed | undefined>)[] = [
    missedEnergyPair,
    missedFavonius,
    missedOneCopy,
    missedBest,
    missedPair,
    missedHandoff,
    missedEnergyPlan,
    missedNearOption,
  ]
  /** They change how much Energy each member gets */
  const ofEnergy = new Set([missedEnergyPair, missedFavonius, missedEnergyPlan])
  /** What the options ranked now tell: asked after each ranking */
  const ofRankings = new Set([missedOneCopy, missedBest, missedNearOption])
  /**
   * The other looks that found nothing better than a team, by its gear: not asked again, until the
   * run may use more
   */
  const fruitless = new Set<string>()

  /**
   * Whether rankings follow the rounds: they look at every member's other weapons and sets too,
   * with the teammates settled for them, so no round is spent on making sure
   */
  const ranked = !comparison && !from && !skipRankings
  const roundsOf = (most: number) => (ranked ? Math.min(most, 1) : most)

  let preview: KqmResult | undefined
  try {
    if (!inline && !from) {
      builders?.prepare()
      prepareKqmWorkers()
    }
    // the rotation at the KQM constellations, with no weapon or set effects yet (unless starting
    // from known scenario-base or refitted builds, so their fixed gear effects apply right away)
    // (twice where its own attacks turn on other effects than the attacks given, which are another
    // rotation's or none when it is only tried)
    if (!comparison && !initialPlayed) {
      const withGear = !!(from && (skipRankings || refitted))
      if (await replayFor(builds, withGear)) await replayFor(builds, withGear)
    }
    // When a constellation, alt rotation, or R1 swap shifts a non-raised teammate's ER target
    // (e.g. dropping Favonius for R1, or adding battery particles/C2/C4 energy), refit that
    // teammate's artifacts too (keeping their weapon & sets fixed) so team DPS prices it accurately.
    if (refitted && baseEr) {
      const currentFilters = filtersFor(builds)
      for (const m of optimized) {
        const ck = m.characterKey
        if (refitted.has(ck) || keptMembers.has(ck) || !from?.[ck]) continue
        const prevEr = baseEr[ck] ?? 100
        const nextEr = requiredRecharge(currentFilters[ck])
        if (Math.abs(nextEr - prevEr) > 0.5) {
          refitted.add(ck)
          lockRefitSpace(ck, from[ck]!)
        }
      }
    }
    // The first builds, warmed up in the team's order and in reverse (the last ones choose with
    // the first ones' sets on: a team-wide set goes to whoever chooses first), the better kept:
    // which way the rounds settle depends on it, and only the KQM settings decide it
    if (!comparison && !from && maxRounds > 0) {
      const order = optimized.map((m) => m.characterKey)
      const [forward, reverse] = await Promise.all(
        [order, ...(order.length > 1 ? [[...order].reverse()] : [])].map((o) =>
          warmUp(builds, o)
        )
      )
      const start =
        reverse?.score &&
        (!forward.score || better(reverse.score, forward.score))
          ? reverse
          : forward
      Object.assign(builds, start.state)
    }
    /** The rotation played with the builds as they are: what settled on another play is open again */
    const replayBuilds = async () => {
      if (!(await replayFor(builds, true))) return false
      for (const ck of Object.keys(settled) as CharacterKey[])
        delete settled[ck]
      return true
    }
    // (the first round is on the play without gear: the next ones go on from the builds' own)
    await descend(
      1,
      ranked ? Math.min(maxRounds, 2) : maxRounds,
      comparison || from ? undefined : replayBuilds
    )
    // (a build of Custom's set substat rolls is made of pieces: one without found none that holds them)
    for (const { characterKey } of optimized) {
      const build = builds[characterKey]
      const tier = build && kqmTier(build.standard)
      if (tier && (tier.limits || tier.own) && !build.layout && !comparison)
        throw new TeamOptSettingsError(
          tier.own
            ? `No artifacts can hold ${characterKey}'s Custom substat rolls with the main stats KQM may use: lower a substat's rolls.`
            : `No artifacts can hold ${characterKey}'s Custom substat rolls: loosen a substat's limit or change the wanted rolls.`
        )
    }
    // Played again with the builds found (their weapons' and sets' effects in it): while that
    // changes what it plays, the builds are searched again from where they are.
    // (`refitted` keeps weapons and sets fixed, so replayFor already ran with the exact gear.)
    const maxReplays = skipRankings && maxRounds <= 2 ? 1 : REPLAYS
    for (
      let r = 0;
      !comparison &&
      !refitted &&
      maxRounds > 0 &&
      r < maxReplays &&
      (await replayBuilds());
      r++
    )
      await descend(descent.rounds + 1, descent.rounds + roundsOf(maxRounds))
    if (comparison) {
      const { characterKey, weapon, sets } = comparison
      const space = spaces.get(characterKey)
      if (!space || !builds[characterKey])
        throw new TeamOptSettingsError(
          'This member has no KQM build to compare.'
        )
      // (or one of its weapons at a refinement its rankings show for comparison only)
      if (
        !space.weapons.some(
          (w) =>
            w.key === weapon.key &&
            (w.refinement === weapon.refinement ||
              kqmCompareRefinements(w.key, runSettings.kqm).includes(
                weapon.refinement
              ))
        )
      )
        throw new TeamOptSettingsError(
          'This weapon is not allowed by the run settings.'
        )
      const counts = Object.entries(sets)
      if (
        counts.length > 2 ||
        counts.some(([key, n]) =>
          n === 4
            ? counts.length !== 1 || !space.four.includes(key as ArtifactSetKey)
            : n !== 2 || !space.two.includes(key as ArtifactSetKey)
        )
      )
        throw new TeamOptSettingsError(
          'This artifact set is not allowed by the run settings.'
        )
      // (a one-copy weapon a teammate holds: the teammate takes its best other weapon, as the
      // ranking's option for it has them)
      const holder = KQM_ONE_COPY.includes(weapon.key)
        ? optimized.find(
            (m) =>
              m.characterKey !== characterKey &&
              builds[m.characterKey]?.weapon.key === weapon.key
          )?.characterKey
        : undefined
      if (holder) {
        const swap = comparison.result.rankings[characterKey]?.weapons.find(
          (o) =>
            o.takenFrom === holder &&
            o.weapon.key === weapon.key &&
            o.weapon.refinement === weapon.refinement
        )
        if (!swap?.team)
          throw new TeamOptSettingsError('A teammate holds this weapon.')
        Object.assign(builds, swap.team)
      }
      // the rotation played again with the picked weapon and sets on (their effects, and what
      // they change for the team: a set's debuff, a weapon's buff for the next member)
      await replayFor(
        {
          ...builds,
          [characterKey]: { ...builds[characterKey]!, weapon, sets },
        },
        true
      )
      const equip = async () => {
        const [selected] = await searchArtifacts(characterKey, weapon, builds, {
          setsList: [sets],
          setsKept: 1,
        })
        if (!selected)
          throw new Error('Could not evaluate this equipment combination.')
        // the teammates whose ER requirement the picked weapon changes: their artifacts searched
        // again (the ER it frees, or what it no longer gives), and those of whoever is short of
        // ER as the rotation plays with it
        const teammates = await settleTeammates(
          characterKey,
          selected.build,
          builds
        )
        builds[characterKey] = selected.build
        Object.assign(builds, teammates?.team)
        await settleShort()
      }
      await equip()
      // (its artifacts' stats can change the play too)
      if (await replayBuilds()) await equip()
      // the team's figures with the pick first, its rankings after
      preview = await finish()
      if (preview && comparison.onPreview) {
        const shown = { ...preview, rankings: {} }
        rootOf.set(shown, root!)
        comparison.onPreview(shown)
      }
    }
    /** On with all it may use, once it has settled on its contenders; false: it had */
    const goOnWithAll = async () => {
      if (!widen()) return false
      fruitless.clear()
      if (!ranked)
        await descend(descent.rounds + 1, descent.rounds + ADOPT_ROUNDS)
      return true
    }
    let toBeat = given
    /** On from the builds it was given, once, where they beat those it has settled on */
    const takeGiven = async () => {
      const state = toBeat
      toBeat = undefined
      return !!state && (await takeBetter(state))
    }
    /** The better of those it has settled on and those it settles on from the ones given */
    const settleFromGiven = async (state: NonNullable<typeof given>) => {
      const own = { ...builds }
      take(state)
      await replayBuilds()
      await settleShort()
      await descend(descent.rounds + 1, descent.rounds + maxRounds)
      if (await replayBuilds())
        await descend(descent.rounds + 1, descent.rounds + ADOPT_ROUNDS)
      await settlePlay()
      await takeBetter(own)
    }
    // (from another run's builds: its rounds only, unless skipRankings still settles play)
    for (let pass = 0; !from || skipRankings; pass++) {
      // (played again with the builds as they are now, while that changes the play: the rankings
      // and the result count what the builds taken on do to it, not the play of the ones before)
      for (
        let r = 0;
        !comparison && maxRounds > 0 && r < REPLAYS && (await replayBuilds());
        r++
      )
        await descend(
          descent.rounds + 1,
          descent.rounds + roundsOf(ADOPT_ROUNDS)
        )
      if (!comparison && maxRounds > 0) {
        await settlePlay()
        // (before the rankings: their options are held against the team as good as its gear gets)
        if (!skipRankings && (await tuneCrit()) && (await replayBuilds()))
          await settleShort()
      }
      if (skipRankings) {
        if (await goOnWithAll()) continue
        if (given) await settleFromGiven(given)
        break
      }
      const wentBack = !comparison && maxRounds > 0 && (await keepBestTeam())
      if (!wentBack) {
        await rankAll()
        await rankOneCopy()
      }
      if (comparison) break
      let took = false
      if (pass < ADOPT_PASSES) {
        // (the builds so far, with these rankings, while a better one is looked for: copies, as
        // `missedNearOption` puts rows right)
        if (onEarly) {
          const shown = structuredClone(rankings)
          void finish().then(
            (early) =>
              early && !isCancelled() && onEarly({ ...early, rankings: shown }),
            () => undefined
          )
        }
        // (it has settled before: this seldom finds more)
        progress.begin('check', 1.5)
        let gear = teamGear()
        for (const [i, look] of looks.entries()) {
          // (the rankings are of the team before)
          if (took && (ofRankings.has(look) || look === missedEnergyPlan))
            continue
          if (fruitless.has(`${i} ${gear}`)) continue
          await progress.report({}, i / looks.length)
          const missed = await holding(look)
          ownPlays.takeIn()
          if (missed && !isLost(missed.ck, missed.build, missed.team)) {
            // (while it settles, the looks go on from the better team)
            take({ ...missed.team, [missed.ck]: missed.build })
            noteTaken()
            await replayBuilds()
            await settleShort()
            // (other Energy asks for other sets, of several members at once)
            if (ofEnergy.has(look))
              await descend(descent.rounds + 1, descent.rounds + 1)
            const score = await teamScore(builds)
            if (score) noteScore(missed.ck, score)
            await noteAdopted()
            took = true
            gear = teamGear()
            if (!runSearches.effort.settling) break
          } else if (!took && !ofRankings.has(look))
            fruitless.add(`${i} ${gear}`)
        }
      }
      if (!took) {
        if (!(await goOnWithAll()) && !(await takeGiven())) break
        pass = -1
      }
    }
  } catch (e) {
    throw cancelled(e)
  } finally {
    if (!inline) {
      // (a comparison's workers are kept a while: the next pick needs them again; a full run drops
      // both search and builder pools right away so V8 cage memory is reclaimed before sensitivity
      // and timeline post-run work starts)
      const keepMs = comparison || keepWorkers ? COMPARE_WORKERS_KEPT_MS : 0
      releaseKqmWorkers(keepMs)
      builders?.release(keepMs)
    }
  }

  // Only calculator problems check the entire team. Manual constraints on unchanged
  // teammates need the full finish even when the requested result is just a summary.
  if (summaryOnly && refitted && calculator.value && descent.lastDescendScore) {
    const unmetMap: Partial<Record<CharacterKey, number[]>> = {}
    if (descent.lastDescendScore.deficit > DEFICIT_TOL) {
      const { problem, build } = descent.lastDescendOf ?? {}
      const reached = build && problem?.run(kqmValues(build)).cons
      problem?.mins.forEach((min, j) => {
        if (!(reached![j] >= min)) unmetMap[problem.members[j]] = [0]
      })
      const firstRaised = [...refitted][0]
      if (firstRaised && !Object.keys(unmetMap).length)
        unmetMap[firstRaised] = [0]
    }
    return {
      builds: { ...builds },
      constellations,
      energyRecharge: {},
      after: {
        total: descent.lastDescendScore.total,
        members: {},
        attacks: {},
        unmet: unmetMap,
      },
      rankings,
      assumed: {},
      optimized: optimized.map((m) => m.characterKey),
      // (juanlab)
      ...(own.length && { own }),
      rounds: descent.rounds,
      tiers: KQM_TIER_MODEL,
      played: withoutTriedHits(played.value, builds),
    }
  }

  // (a comparison's builds do not change after its preview: only its rankings are added)
  const out = preview ? { ...preview, rankings } : await finish()
  if (!out) return undefined
  rootOf.set(out, root ?? out)
  // (the run's work, for its comparisons; concurrent refits keep the inspector's work intact)
  if (!comparison && !refitted)
    keepRunWork(out, workKey(played.value), work.value)
  return out
}
