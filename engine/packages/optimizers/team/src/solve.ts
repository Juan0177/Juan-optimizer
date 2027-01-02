import { notEmpty } from '@genshin-optimizer/common/util'
import type {
  BonusStats,
  PlayedPace,
  RunAttackState,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import {
  givesTeamEnergyRecharge,
  hasEnergyRequirement,
  isErFilter,
  isWeaponExcludedFor,
  teamOptUntickedWeapons,
  teamOptWeaponCandidates,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedWeapon,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { yieldBetweenSteps } from './pageTurns'
import { nearlyCharged, withWholeNeeds } from './requirements'
import { createRunFailures } from './runFailures'
import { createBestSoFar, createRunProgress, type OnTurn } from './runProgress'
import { sessionOf } from './session'
import { createSetChoices } from './setChoices'
import type {
  TeamOptAlternative,
  TeamOptBuilds,
  TeamOptGearComparison,
  TeamOptMemberOptions,
  TeamOptResult,
  TeamOptSession,
  TeamOptShortfall,
  TeamOptSolver,
  TeamOptStep,
} from './solveTypes'
import { TeamOptCancelled, TeamOptRequirementsUnmet } from './solveTypes'
import { createTeamAuction } from './teamAuction'
import { checkFreeArtifacts } from './teamFinalCheck'
import { createTeamRounds } from './teamRounds'
import { createTeamSetup } from './teamSetup'
import type { TeamGearContext, TeamState } from './teamState'
import { copyState, MIN_GAIN } from './teamState'
import { createTeamSteps } from './teamSteps'

export interface OptimizeTeamRequest {
  database: ArtCharDatabase
  teamId: string
  gender: GenderKey
  teamOpt: TeamOpt
  solve: TeamOptSolver
  onStep?: (step: TeamOptStep) => void | Promise<void>
  isCancelled?: () => boolean
  maxRounds?: number
  /** Team builds to find (the best, and `builds` − 1 alternatives) */
  builds?: number
  /**
   * States every attack gets in this run (not saved with the rotation): e.g. Wolf's Gravestone's
   * passive at its uptime against the team's enemy
   */
  attackStates?: readonly RunAttackState[]
  /**
   * Bonus stats per member added only while builds are ranked (the fight's state buffs averaged
   * over it, `fightBuffShare`): the damage the result shows is without them
   */
  rankingBonusStats?: Partial<Record<CharacterKey, BonusStats>>
  /**
   * Given the result as soon as it is found: each optimized member's other builds (`options`)
   * are then searched, and given to `onOptions` one member at a time, before the promise resolves
   */
  onResult?: (result: TeamOptResult) => void
  onOptions?: (
    characterKey: CharacterKey,
    options: TeamOptMemberOptions
  ) => void
  onSetOptions?: (
    characterKey: CharacterKey,
    options: TeamOptMemberOptions
  ) => void
  skipRankings?: boolean
  onGearComparisons?: (comparisons: TeamOptGearComparison[]) => void
  /** Given the team found, to try other equipment on (`TeamOptSession`) */
  onSession?: (session: TeamOptSession) => void
  /** Members whose Automatic ER no build reaches, but nearly: builds a little short of it will do */
  easedEr?: readonly CharacterKey[]
  /** Start from these builds and weapons (a saved result's: with `maxRounds` 0, its session) */
  from?: Pick<TeamOptResult, 'builds' | 'weapons'> &
    Partial<Pick<TeamOptResult, 'optimized'>>
  /** Skip provisional piece-taking in round 1 (faster when warm-starting from already-optimal builds) */
  skipProvisional?: boolean
  /** Max pairwise piece-exchange passes after member rounds (defaults to 2; 0 skips exchanges) */
  maxExchanges?: number
  /** Restrict candidate weapon IDs considered per member (current weapon is always allowed) */
  weaponFilter?: Partial<Record<CharacterKey, ReadonlySet<string>>>
  /**
   * The rotation played with these weapons, its stats read with `context`'s builds (else the
   * builds the run starts from). `playKey`: which play that is, without playing it (else one
   * play per set of weapons).
   */
  rotationForWeapons?: ((
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
    context?: TeamGearContext
  ) =>
    | {
        attacks: TeamOpt['attacks']
        rotationTime?: number
        pace?: PlayedPace
        fieldTime?: Partial<Record<CharacterKey, number>>
        /** The plays with random hits it is the average of */
        samples?: number
      }
    | undefined) & {
    playKey?: (
      weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
      context?: TeamGearContext
    ) => string
    /** The members' artifact stats this play read, once played */
    statsRead?: (
      weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
      context?: TeamGearContext
    ) => readonly { member: CharacterKey; stat: string; base?: number }[]
    /** The sets whose 4 pieces change this play, by who may put them on or take them off */
    setsAsked?: (
      weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
      context?: TeamGearContext
    ) => readonly { member: CharacterKey; set: string }[]
  }
  rotationKey?: string
}

/**
 * Builds for the whole team at once: the rotation's damage (every member's attacks, with every
 * buff the members give each other) is maximized, and no artifact goes to two members.
 *
 * Everyone's weapons, sets and pieces are found together first (`createTeamAuction`). With those
 * weapons, members are then optimized one at a time, the others staying fixed (the biggest damage
 * dealer first), with the team's damage as the target: a support whose set or stats buff the others
 * picks what helps the team most, not what makes its own hits biggest. Rounds repeat until no
 * member's build changes (or `maxRounds`), as a member's best build depends on the others'.
 *
 * Where nothing found together meets every requirement, the rounds choose the weapons too, from the
 * builds the run started with. Once the members' own steps settle, exchanges between members are
 * tried then (a member's step does not take what a settled member holds): a member re-optimized
 * with the others' pieces, and two members swapping the pieces of a slot or their weapons, kept
 * when the team gains.
 *
 * An energy weapon (`TeamOpt.weaponEnergy`) lowers the whole team's Energy Recharge requirements:
 * when a member's weapon would change another member's requirement, that member is re-optimized
 * with it before the weapon is judged, so the weapon is worth what the team gains (or loses).
 */
export async function optimizeTeam(
  request: OptimizeTeamRequest
): Promise<TeamOptResult | undefined> {
  const easedEr = new Set(request.easedEr)
  for (;;)
    try {
      return await searchTeam({ ...request, easedEr: [...easedEr] })
    } catch (error) {
      if (!(error instanceof TeamOptRequirementsUnmet)) throw error
      const whole = withWholeNeeds(error, [...easedEr])
      const near = nearlyCharged(whole.shortfalls, request.teamOpt)
      if (
        near.length < Object.keys(whole.shortfalls).length ||
        near.every((k) => easedEr.has(k))
      )
        throw easedEr.size ? whole : error
      for (const k of near) easedEr.add(k)
    }
}

async function searchTeam(
  request: OptimizeTeamRequest
): Promise<TeamOptResult | undefined> {
  const {
    database,
    teamId,
    gender,
    teamOpt,
    solve: solveRaw,
    onStep: reportStep,
    isCancelled = () => false,
    maxRounds = 4,
    builds = 1,
    attackStates,
    rankingBonusStats,
    onResult,
    onOptions,
    onSetOptions,
    onGearComparisons,
    skipRankings,
    onSession,
    from,
    skipProvisional,
    maxExchanges = 2,
    weaponFilter,
    rotationForWeapons,
    rotationKey,
    easedEr,
  } = request
  const setup = createTeamSetup({
    attackStates,
    database,
    easedEr,
    from,
    gender,
    maxRounds,
    rankingBonusStats,
    rotationForWeapons,
    rotationKey,
    solve: solveRaw,
    teamId,
    teamOpt,
  })
  if (!setup) return undefined
  const {
    artsIn,
    before,
    breaksSetRules,
    evaluateIn,
    keepsSetRules,
    mainStatAssumptionLevel,
    members,
    optConfigs,
    order,
    poolOf,
    problemIn,
    settledIn,
    publishedIn,
    solve,
    start,
    statFilters,
    state,
    teamLocations,
    useContext,
    useSets,
    weaponsIn,
    worn,
  } = setup
  // (a result's builds, tried other equipment on: what the run that found them took as enough)
  if (!maxRounds && !easedEr?.length) {
    const near = nearlyCharged(before.shortfalls, teamOpt)
    if (near.length) return searchTeam({ ...request, easedEr: near })
  }
  const progressAt = createRunProgress()
  const bestSoFar = createBestSoFar(setup)
  const onStep: OnTurn =
    reportStep &&
    ((step) => {
      const best = bestSoFar()
      return reportStep({
        ...step,
        ...progressAt(step),
        ...(best && { best }),
      })
    })
  const steps = createTeamSteps(setup, {
    database,
    gender,
    isCancelled,
    maxRounds,
    onStep,
    teamId,
    teamOpt,
  })
  const {
    assign,
    ceilingsIn,
    erMayDrop,
    isFull,
    minimumsIn,
    noteMinimums,
    worsened,
  } = steps
  const teamRounds = createTeamRounds(setup, steps, {
    database,
    isCancelled,
    maxExchanges,
    maxRounds,
    onStep,
    skipProvisional,
    teamOpt,
    weaponFilter,
  })
  const { rerunWithoutProvisional, roundsRun, runRounds } = teamRounds
  const { stopBefore, stopWithoutResult } = createRunFailures(setup, steps, {
    database,
    isCancelled,
    maxRounds,
    teamOpt,
  })

  stopBefore.emptySlots()

  // Minimums come first. An Energy Recharge minimum no build can reach, whatever the weapon (every
  // stat at its best in each slot, among every piece the member may use), stops the run before any
  // search, unless the team's energy weapons may lower it (the ER calculator's, or a weapon's Energy
  // for the member): the run sees those. (Without rounds there is no search to stop.)
  const outOfReach: Partial<Record<CharacterKey, TeamOptShortfall[]>> = {}
  // (a member the run gives other gear who holds or may take a weapon that gives its teammates
  // Energy Recharge: their requirements move with that gear)
  const givesTeamEr = order.filter((member) =>
    [
      start.weaponIds[member.characterKey] ?? member.weaponId,
      ...(teamOpt.optimizeWeapons
        ? teamOptWeaponCandidates(
            database,
            member,
            start.weaponIds[member.characterKey] ?? member.weaponId,
            teamOpt,
            teamLocations,
            new Set()
          ).map((w) => w.id)
        : []),
    ].some((id) => {
      const weapon = database.weapons.get(id)
      return !!weapon && givesTeamEnergyRecharge(weapon.key)
    })
  )
  for (const member of order) {
    const { characterKey } = member
    const optConfig = optConfigs[characterKey]
    if (
      !maxRounds ||
      !optConfig ||
      erMayDrop(characterKey) ||
      givesTeamEr.some((m) => m.characterKey !== characterKey) ||
      !hasEnergyRequirement(statFilters[characterKey])
    )
      continue
    const pool = poolOf(member)
    const own = start.weaponIds[characterKey] ?? member.weaponId
    const weapons = teamOpt.optimizeWeapons
      ? teamOptWeaponCandidates(
          database,
          member,
          own,
          teamOpt,
          teamLocations,
          new Set()
        )
      : []
    const notes = new Map<string, TeamOptShortfall>()
    for (const weapon of weapons.length ? weapons : [undefined]) {
      if (isCancelled()) throw new TeamOptCancelled()
      await yieldBetweenSteps()
      const minimums = minimumsIn(start, characterKey, weapon).filter(
        ({ path }) => isErFilter(JSON.stringify(path))
      )
      noteMinimums(notes, minimums, ceilingsIn(minimums, pool).most)
    }
    const missed = [...notes.values()].filter(
      ({ value, min }) => value < min - Math.abs(min) * MIN_GAIN
    )
    if (missed.length) outOfReach[characterKey] = missed
  }
  stopBefore.outOfReach(outOfReach)
  stopBefore.setRules()

  // The provisional takes can leave the team below where it started: a bigger damage dealer's
  // step counts the later members' builds as they were, and those then lose what it took (say
  // its weapon, which another member keeps once settled). The result is never worse than the
  // members' own builds (when those keep every requirement and set rule): run again from them
  // without provisional takes (each step then only adds), else keep them as they are.
  // (whole teams are compared as their replays score them: each with its own builds' stat-driven
  // effects, `settledIn`)
  const notBelowStart = () => {
    const now = settledIn(state)
    return (
      !now ||
      now.total >= before.total - Math.abs(before.total) * MIN_GAIN ||
      worsened(now, before) ||
      breaksSetRules(state, start)
    )
  }
  // A weapon left out in the weapon chooser (globally or for this member) is one a member only
  // keeps when none of the ticked ones is free for it: the members' own builds are no result to
  // fall back on when one of them holds such a weapon and the run found it a ticked one.
  const weaponOf = (s: TeamState, member: TeamOptMember) =>
    s.weaponIds[member.characterKey] ?? member.weaponId
  const weaponLeftOut = (member: TeamOptMember, weaponId: string) => {
    if (!teamOpt.optimizeWeapons) return false
    const weapon = database.weapons.get(weaponId)
    return !!weapon && isWeaponExcludedFor(member.characterKey, weapon, teamOpt)
  }
  /** The members whose weapon in `s` is not ticked for them while `than` gives them a ticked one */
  const untickedAgainst = (s: TeamState, than: TeamState) =>
    order
      .filter(
        (m) =>
          weaponLeftOut(m, weaponOf(s, m)) &&
          !weaponLeftOut(m, weaponOf(than, m))
      )
      .map((m) => m.characterKey)
  const restore = (s: TeamState) => {
    state.builds = copyState(s).builds
    state.weaponIds = { ...s.weaponIds }
  }
  /** Goes back to `s` unless the team is better now (requirements first) */
  const keepBetter = (s: TeamState) => {
    const was = settledIn(s)
    const now = settledIn(state)
    if (!was || breaksSetRules(state, s)) return
    if (
      !now ||
      worsened(was, now) ||
      (now.total < was.total && !worsened(now, was))
    )
      restore(s)
  }
  const joint = maxRounds > 0 && !weaponFilter
  /** Everyone's gear found together from `s`, if that meets every requirement */
  const searchTogether = async (s: TeamState) => {
    const found = await createTeamAuction(setup, {
      database,
      isCancelled,
      onBest: restore,
      onStep,
      teamOpt,
    })(copyState(s))
    const unmetThere = found && settledIn(found)?.unmet
    if (
      !found ||
      !unmetThere ||
      order.some(({ characterKey }) => unmetThere[characterKey]?.length)
    )
      return { found, isMet: false }
    // (what it found is searched in full, one member at a time: its weapons stay)
    restore(found)
    useContext(state)
    await rerunWithoutProvisional({ exchangeLimit: 0, weapons: false })
    // (each step only adds damage in its round's play, not always in the team's own replay)
    keepBetter(found)
    return { found, isMet: true }
  }
  const setChoices = createSetChoices(setup, steps, {
    isCancelled,
    rotationForWeapons,
    search: async (s) => {
      restore(s)
      const { isMet } = await searchTogether(s)
      return isMet ? copyState(state) : undefined
    },
  })
  if (joint) setChoices.start(state)
  const { found, isMet } = joint
    ? await searchTogether(state)
    : { found: undefined, isMet: false }
  if (!isMet) {
    // (nothing that meets every requirement: maybe one member at a time does)
    restore(start)
    useContext(state)
    await runRounds()
    if (found) keepBetter(found)
  }
  if (!notBelowStart()) {
    const first = copyState(state)
    const firstRun = settledIn(state)
    const firstTotal = firstRun?.total ?? Number.NEGATIVE_INFINITY
    restore(start)
    await rerunWithoutProvisional()
    const again = settledIn(state)
    // (the first run, if the second did no better: requirements first, so not when the second
    // meets one the first missed, whatever its damage)
    if (
      !again ||
      (again.total < firstTotal && !(firstRun && worsened(again, firstRun)))
    )
      restore(first)
    if (!notBelowStart() && !untickedAgainst(start, state).length)
      restore(start)
  }
  if (joint) restore(await setChoices.tryOthers(copyState(state)))
  useSets()
  const finalCheckLimited =
    maxRounds > 0 &&
    (await checkFreeArtifacts(
      setup,
      steps,
      isCancelled,
      (index, characterKey) =>
        onStep?.({
          round: roundsRun(),
          maxRounds,
          step: index + 1,
          steps: order.length,
          characterKey,
          finalCheck: true,
        })
    ))
  const after = settledIn(state)
  if (!after) return undefined
  // (what follows, the alternatives and the session's rankings, with the found builds' effects)
  useContext(state)
  await stopWithoutResult(state, after)

  // The next best team builds: each optimized member's next best builds (the others as they are,
  // their pieces out of reach), by the team's damage. One member changes at a time; one that
  // would leave another member's requirements unmet is passed over.
  const alternatives: (TeamOptAlternative & { state: TeamState })[] = []
  if (builds > 1) {
    const candidates: {
      member: TeamOptMember
      value: number
      artifactIds: string[]
    }[] = []
    const idsOf = (build: TeamOptBuilds[CharacterKey]) =>
      Object.values(build ?? {})
        .filter(notEmpty)
        .sort()
        .join()
    for (const [i, member] of order.entries()) {
      const { characterKey } = member
      const optConfig = optConfigs[characterKey]
      if (!optConfig) continue
      if (isCancelled()) throw new TeamOptCancelled()
      await onStep?.({
        round: roundsRun(),
        maxRounds: Math.max(maxRounds, roundsRun()),
        step: i + 1,
        steps: order.length,
        characterKey,
        alternatives: true,
      })
      if (isCancelled()) throw new TeamOptCancelled()
      const problem = problemIn(state, characterKey)
      if (!problem) continue
      const taken = new Set(
        members
          .filter((m) => m.characterKey !== characterKey)
          .flatMap((m) => Object.values(state.builds[m.characterKey] ?? {}))
          .filter(notEmpty)
      )
      const result = await solve({
        characterKey,
        arts: poolOf(member, taken),
        objective: problem.objective,
        constraints: problem.constraints,
        exclusion: optConfig.artSetExclusion,
        mainStatAssumptionLevel,
        topN: builds,
      })
      if (isCancelled()) throw new TeamOptCancelled()
      const current = idsOf(state.builds[characterKey])
      for (const found of result ? [result, ...(result.more ?? [])] : [])
        if ([...found.artifactIds].sort().join() !== current)
          candidates.push({ member, ...found })
    }
    candidates.sort((a, b) => b.value - a.value)
    const seen = new Set<string>()
    for (const { member, artifactIds } of candidates) {
      if (alternatives.length >= builds - 1) break
      const next = copyState(state)
      assign(next, member, artifactIds)
      const key = JSON.stringify(next.builds)
      if (seen.has(key)) continue
      seen.add(key)
      const evaluation = evaluateIn(next)
      if (
        !evaluation ||
        worsened(after, evaluation) ||
        breaksSetRules(state, next)
      )
        continue
      alternatives.push({
        builds: next.builds,
        after: evaluation,
        changed: member.characterKey,
        state: next,
      })
    }
    alternatives.sort((a, b) => b.after.total - a.after.total)
  }
  // the damage shown: without the ranking's bonus stats
  for (const alternative of alternatives)
    alternative.after = publishedIn(alternative.state, alternative.after)

  const teamWeaponIds = [
    ...new Set(Object.values(weaponsIn(state)).map((weapon) => weapon!.id)),
  ]
  const energy: NonNullable<TeamOptResult['energy']> = {}
  for (const { characterKey, isTc } of members) {
    if (
      isTc ||
      teamOpt.energySource === 'calculator' ||
      !hasEnergyRequirement(statFilters[characterKey])
    )
      continue
    const weaponIds = teamWeaponIds.filter(
      (id) => (teamOpt.weaponEnergy[id]?.[characterKey] ?? 0) > 0
    )
    const relief = weaponIds.reduce(
      (total, id) => total + (teamOpt.weaponEnergy[id]?.[characterKey] ?? 0),
      0
    )
    if (relief > 0) energy[characterKey] = { relief, weaponIds }
  }
  const untickedWeapons = teamOptUntickedWeapons(
    database,
    order,
    state.weaponIds,
    teamOpt
  )
  const startBreaksSetRules = order
    .filter(({ characterKey }) => isFull(start, characterKey))
    .filter(
      ({ characterKey }) =>
        !keepsSetRules(characterKey, artsIn(start, characterKey))
    )
    .map((m) => m.characterKey)
  const startUntickedWeapons = untickedAgainst(start, state)
  const played = rotationForWeapons?.(weaponsIn(state), state)
  const result: TeamOptResult = {
    builds: state.builds,
    weapons: { ...state.weaponIds },
    before: publishedIn(worn, settledIn(worn) ?? before, worn),
    ...(played && {
      beforeRotationTime: rotationForWeapons?.(weaponsIn(worn), worn)
        ?.rotationTime,
    }),
    after: publishedIn(state, after, state),
    rounds: roundsRun(),
    ...(finalCheckLimited && { finalCheckLimited }),
    optimized: order.map((m) => m.characterKey),
    ...(played && {
      attacks: played.attacks,
      rotationTime: played.rotationTime,
      ...(played.pace && { pace: played.pace }),
      ...(played.fieldTime && { fieldTime: played.fieldTime }),
    }),
    energy,
    ...(untickedWeapons.length ? { untickedWeapons } : {}),
    ...(startBreaksSetRules.length ? { startBreaksSetRules } : {}),
    ...(startUntickedWeapons.length ? { startUntickedWeapons } : {}),
    ...(alternatives.length
      ? { alternatives: alternatives.map(({ state: _, ...a }) => a) }
      : {}),
    ...(attackStates?.length ? { attackStates: [...attackStates] } : {}),
  }
  if (!onSession && (!onResult || skipRankings)) {
    onResult?.(result)
    return result
  }
  const session = sessionOf(
    {
      found: state,
      played,
      database,
      isCancelled,
      rotationForWeapons,
      teamOpt,
      solve: solveRaw,
    },
    { ...setup, ...steps }
  )
  onSession?.(session)
  if (!onResult) return result
  onResult(result)
  if (skipRankings) return result
  // Publish set comparisons before the usually longer weapon rankings.
  const options: NonNullable<TeamOptResult['options']> = {}
  const compare = async (weapons: boolean) => {
    if (!onGearComparisons || isCancelled()) return
    try {
      const comparisons = await session.rankGearComparisons(options, weapons)
      if (!comparisons.length || isCancelled()) return
      result.gearComparisons = [
        ...(result.gearComparisons ?? []),
        ...comparisons,
      ]
      onGearComparisons(result.gearComparisons)
    } catch (error) {
      if (!isCancelled())
        console.warn('Could not rank coordinated equipment changes', error)
    }
  }
  if (onSetOptions) {
    for (const { characterKey: ck, weaponId } of order) {
      if (isCancelled()) break
      const ranked = await session.rankings(
        state,
        ck,
        { weaponId: state.weaponIds[ck] ?? weaponId },
        isCancelled,
        'sets'
      )
      if (!ranked || isCancelled()) break
      options[ck] = ranked
      onSetOptions(ck, ranked)
    }
    await compare(false)
  }
  for (const member of order) {
    if (isCancelled()) break
    const ck = member.characterKey
    const weaponId = state.weaponIds[ck] ?? member.weaponId
    const prior = options[ck]
    const ranked = await session.rankings(
      state,
      ck,
      { weaponId },
      isCancelled,
      prior ? 'weapons' : undefined
    )
    if (!ranked || isCancelled()) break
    if (prior) {
      ranked.sets = prior.sets
      ranked.sameSets = prior.sameSets
    }
    options[ck] = ranked
    onOptions?.(ck, ranked)
  }
  if (!onSetOptions) await compare(false)
  if (teamOpt.optimizeWeapons) await compare(true)
  if (Object.keys(options).length) result.options = options
  return result
}
