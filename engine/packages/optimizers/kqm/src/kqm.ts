import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import type { StatFilters } from '@genshin-optimizer/gi/db'
import type { KqmSets } from '@genshin-optimizer/gi/solver'
import {
  DEFICIT_TOL,
  KQM_TIER_MODEL,
  kqmTier,
  releaseKqmWorkers,
} from '@genshin-optimizer/gi/solver'
import { createKqmRunAdoption } from './kqmRunAdoption'
import { createKqmRunProblems, keepRunWork, rootOf } from './kqmRunProblems'
import { createKqmRunRounds } from './kqmRunRounds'
import { createKqmRunSearches } from './kqmRunSearches'
import { createKqmRunSettings } from './kqmRunSettings'
import {
  ADOPT_PASSES,
  ADOPT_PASSES_FULL,
  ADOPT_ROUNDS,
  REPLAYS,
} from './kqmSearchSizes'
import type { Score } from './kqmSpace'
import { better } from './kqmSpace'
import type { KqmBuild, KqmResult, KqmRunArgs, KqmWeapon } from './kqmTypes'
import { KQM_ONE_COPY } from './kqmWeaponSources'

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
  only,
  searchOnly,
  skipRankings,
  keepWorkers,
  inline,
  builders,
  summaryOnly,
  mainsSearched,
  initialPlayed,
  baseEr,
  seedScreenedOut,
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
    replay: replayRaw,
    teamId,
    teamOpt,
  })
  const { calculator, optimized, played } = runSettings

  if (!optimized.length) return undefined
  const runProblems = createKqmRunProblems(runSettings, {
    builders,
    comparison,
    database,
    from,
    gender,
    inline,
    isCancelled,
    maxRounds,
    only,
    searchOnly,
    seedScreenedOut,
    skipRankings,
    spaceLimits,
    teamId,
    teamOpt,
  })
  const {
    builds,
    ceilingOf,
    constellations,
    filtersFor,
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
    gender,
    inline,
    isCancelled,
    mainsSearched,
    maxRounds,
    onStep,
    skipRankings,
    teamId,
    teamOpt,
  })
  const {
    cancelled,
    descendUnmet,
    descent,
    lastChange,
    progressState,
    rankings,
    searchArtifacts,
    settleTeammates,
    settled,
  } = runSearches
  const runRounds = createKqmRunRounds(runSettings, runProblems, runSearches, {
    isCancelled,
  })
  const { descend, rankAll } = runRounds
  const runAdoption = createKqmRunAdoption(
    runSettings,
    runProblems,
    runSearches,
    { database, gender, teamId, teamOpt }
  )
  const {
    finish,
    gearId,
    lostOnOwnPlay,
    missedBest,
    missedEnergyPair,
    missedFavonius,
    missedFavoniusTrim,
    missedHandoff,
    missedOneCopy,
    missedPair,
    rankOneCopy,
    replayFor,
    settlePlay,
    teamScore,
    warmUp,
  } = runAdoption
  // (the best team a pass reached, settled or just adopted: a pass's rounds can drift away from
  // what it took, so the last pass's team is not always the best one)
  let best: { builds: typeof builds; score: Score } | undefined
  const keepBest = async () => {
    const score = await teamScore(builds)
    if (score && (!best || better(score, best.score)))
      best = { builds: { ...builds }, score }
  }

  let preview: KqmResult | undefined
  try {
    // the rotation at the KQM constellations, with no weapon or set effects yet (unless starting
    // from known scenario-base or refitted builds, so their fixed gear effects apply right away)
    if (!comparison && !initialPlayed)
      await replayFor(builds, !!(from && (skipRankings || refitted)))
    // When a constellation, alt rotation, or R1 swap shifts a non-raised teammate's ER target
    // (e.g. dropping Favonius for R1, or adding battery particles/C2/C4 energy), refit that
    // teammate's artifacts too (keeping their weapon & sets fixed) so team DPS prices it accurately.
    if (refitted && baseEr) {
      const erFilterKey = JSON.stringify(['basic', 'enerRech_'])
      const erOf = (f: StatFilters | undefined) =>
        f?.[erFilterKey]?.find((s) => !s.disabled)?.value ?? 100
      const currentFilters = filtersFor(builds)
      for (const m of optimized) {
        const ck = m.characterKey
        if (refitted.has(ck) || keptMembers.has(ck) || !from?.[ck]) continue
        const prevEr = baseEr[ck] ?? 100
        const nextEr = erOf(currentFilters[ck])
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
      const forward = await warmUp(builds, order, 0)
      const reverse =
        order.length > 1
          ? await warmUp(builds, [...order].reverse(), 1)
          : undefined
      const start =
        reverse?.score &&
        (!forward.score || better(reverse.score, forward.score))
          ? reverse
          : forward
      Object.assign(builds, start.state)
    }
    await descend(1, maxRounds)
    // (a build of Custom's set substat rolls is made of pieces: one without found none that holds them)
    for (const { characterKey } of optimized) {
      const build = builds[characterKey]
      const tier = build && kqmTier(build.standard)
      if (tier && (tier.limits || tier.own) && !build.layout && !comparison)
        throw new Error(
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
      (await replayFor(builds, true));
      r++
    ) {
      for (const ck of Object.keys(settled) as CharacterKey[])
        delete settled[ck]
      progressState.plannedRounds = descent.rounds + 1
      await descend(descent.rounds + 1, descent.rounds + maxRounds)
    }
    if (comparison) {
      const { characterKey, weapon, sets } = comparison
      const space = spaces.get(characterKey)
      if (!space || !builds[characterKey])
        throw new Error('This member has no KQM build to compare.')
      if (
        !space.weapons.some(
          (w) => w.key === weapon.key && w.refinement === weapon.refinement
        )
      )
        throw new Error('This weapon is not allowed by the run settings.')
      const counts = Object.entries(sets)
      if (
        counts.length > 2 ||
        counts.some(([key, n]) =>
          n === 4
            ? counts.length !== 1 || !space.four.includes(key as ArtifactSetKey)
            : n !== 2 || !space.two.includes(key as ArtifactSetKey)
        )
      )
        throw new Error('This artifact set is not allowed by the run settings.')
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
        if (!swap?.team) throw new Error('A teammate holds this weapon.')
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
      const [selected] = await searchArtifacts(characterKey, weapon, builds, {
        setsList: [sets],
        setsKept: 1,
      })
      if (!selected)
        throw new Error('Could not evaluate this equipment combination.')
      // the teammates whose ER requirement the picked weapon changes: their artifacts searched
      // again (the ER it frees, or what it no longer gives)
      const teammates = await settleTeammates(
        characterKey,
        selected.build,
        builds
      )
      builds[characterKey] = selected.build
      Object.assign(builds, teammates?.team)
      // the team's figures with the pick first, its rankings after
      preview = finish()
      if (preview && comparison.onPreview) {
        const shown = { ...preview, rankings: {} }
        rootOf.set(shown, root!)
        comparison.onPreview(shown)
      }
    }
    // (from another run's builds: its rounds only, unless skipRankings still settles play)
    for (let pass = 0; !from || skipRankings; pass++) {
      // (played again with the builds as they are now, while that changes the play: the rankings
      // and the result count what the builds taken on do to it, not the play of the ones before)
      for (
        let r = 0;
        !comparison &&
        maxRounds > 0 &&
        r < REPLAYS &&
        (await replayFor(builds, true));
        r++
      ) {
        for (const ck of Object.keys(settled) as CharacterKey[])
          delete settled[ck]
        progressState.plannedRounds = descent.rounds + ADOPT_ROUNDS
        await descend(descent.rounds + 1, descent.rounds + ADOPT_ROUNDS)
      }
      if (!comparison && maxRounds > 0) await settlePlay()
      if (skipRankings) break
      await rankAll()
      await rankOneCopy()
      if (!comparison) await keepBest()
      const adoptPasses = runSettings.kqm.fullSearch
        ? ADOPT_PASSES_FULL
        : ADOPT_PASSES
      if (comparison || pass >= adoptPasses) break
      // (the builds so far, with these rankings, while a better one is looked for: later
      // rankings replace these, not change them)
      if (onEarly) {
        const early = finish()
        if (early) onEarly({ ...early, rankings: { ...rankings } })
      }
      const missed =
        (await missedEnergyPair()) ??
        (await missedFavonius()) ??
        (await missedOneCopy()) ??
        (await missedBest()) ??
        (await missedPair()) ??
        (await missedHandoff()) ??
        (await missedFavoniusTrim())
      if (!missed || lostOnOwnPlay.has(gearId(missed.ck, missed.build))) break
      // taken, and the rounds go on from there (the others' best builds may change with it)
      builds[missed.ck] = missed.build
      lastChange[missed.ck] = ++descent.changes
      delete settled[missed.ck]
      for (const [j, build] of Object.entries(missed.team ?? {}) as [
        CharacterKey,
        KqmBuild,
      ][]) {
        builds[j] = build
        lastChange[j] = ++descent.changes
        delete settled[j]
      }
      await keepBest()
      progressState.plannedRounds = descent.rounds + ADOPT_ROUNDS
      progressState.ceiling = ceilingOf(pass + 1)
      progressState.improving = true
      await descend(descent.rounds + 1, descent.rounds + ADOPT_ROUNDS)
    }
    // (a better team than the last one: taken back when it still is with its own play)
    if (best && !comparison && !from && maxRounds > 0) {
      const end = { builds: { ...builds }, score: await teamScore(builds) }
      if (!end.score || better(best.score, end.score)) {
        Object.assign(builds, best.builds)
        await replayFor(builds, true)
        const restored = await teamScore(builds)
        if (restored && (!end.score || better(restored, end.score))) {
          await rankAll()
          await rankOneCopy()
        } else {
          Object.assign(builds, end.builds)
          await replayFor(builds, true)
        }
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

  // Fast summary-only path for investment refits: `lastDescendScore` already holds the exact
  // team damage & ER constraint deficit from the final refitted member's compiled problem.
  if (summaryOnly && refitted && descent.lastDescendScore) {
    const unmetMap: Partial<Record<CharacterKey, number[]>> = {}
    if (calculator.value) {
      // In ER calculator mode every member's problem checks ALL members' constraints, so only the
      // final step's deficit reflects the fully-refitted team state (no false positives from order).
      if (descent.lastDescendScore.deficit > DEFICIT_TOL) {
        const firstRaised = [...refitted][0]
        if (firstRaised) unmetMap[firstRaised] = [0]
      }
    } else {
      for (const [ck, isUnmet] of Object.entries(descendUnmet) as [
        CharacterKey,
        boolean,
      ][]) {
        if (isUnmet) unmetMap[ck] = [0]
      }
      if (
        descent.lastDescendScore.deficit > DEFICIT_TOL &&
        Object.keys(unmetMap).length === 0
      ) {
        const firstRaised = [...refitted][0]
        if (firstRaised) unmetMap[firstRaised] = [0]
      }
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
      rounds: descent.rounds,
      tiers: KQM_TIER_MODEL,
      played: played.value,
    }
  }

  // (a comparison's builds do not change after its preview: only its rankings are added)
  const out = preview ? { ...preview, rankings } : finish()
  if (!out) return undefined
  rootOf.set(out, root ?? out)
  // (the run's work, for its comparisons; concurrent refits keep the inspector's work intact)
  if (!comparison && !refitted)
    keepRunWork(out, workKey(played.value), work.value)
  return out
}
