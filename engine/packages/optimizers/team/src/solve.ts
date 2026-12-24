import { notEmpty } from '@genshin-optimizer/common/util'
import type {
  BonusStats,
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
import { createRunFailures } from './runFailures'
import { createBestSoFar, createRunProgress, type OnTurn } from './runProgress'
import { sessionOf } from './session'
import { setRulesReachable } from './setRules'
import type {
  TeamOptAlternative,
  TeamOptBuilds,
  TeamOptEvaluation,
  TeamOptGearComparison,
  TeamOptMemberOptions,
  TeamOptResult,
  TeamOptSession,
  TeamOptShortfall,
  TeamOptSolver,
  TeamOptStep,
} from './solveTypes'
import {
  TeamOptCancelled,
  TeamOptRequirementsUnmet,
  TeamOptSetRulesUnmet,
  TeamOptSlotsUnfilled,
} from './solveTypes'
import { checkFreeArtifacts } from './teamFinalCheck'
import { createTeamRounds } from './teamRounds'
import { createSetSwapStarts } from './teamSetSwaps'
import { createTeamSetup } from './teamSetup'
import type { TeamGearContext, TeamState } from './teamState'
import { beatOf, copyState, MIN_GAIN, teamOptPool } from './teamState'
import { createTeamSteps } from './teamSteps'
import { createTogetherStarts } from './teamTogether'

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
  /** Start from these builds and weapons (a saved result's: with `maxRounds` 0, its session) */
  from?: Pick<TeamOptResult, 'builds' | 'weapons'> &
    Partial<Pick<TeamOptResult, 'optimized'>>
  /** Skip provisional piece-taking in round 1 (faster when warm-starting from already-optimal builds) */
  skipProvisional?: boolean
  /** Max pairwise piece-exchange passes after member rounds (defaults to 2; 0 skips exchanges) */
  maxExchanges?: number
  /** The rounds again from set swaps between two members (defaults to a search with rounds) */
  setSwaps?: boolean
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
        fieldTime?: Partial<Record<CharacterKey, number>>
      }
    | undefined) & {
    playKey?: (
      weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
      context?: TeamGearContext
    ) => string
  }
  rotationKey?: string
}

/**
 * Builds for the whole team at once: the rotation's damage (every member's attacks, with every
 * buff the members give each other) is maximized, and no artifact goes to two members.
 *
 * Members are optimized one at a time, the others staying fixed (the biggest damage dealer
 * first), with the team's damage as the target: a support whose set or stats buff the others
 * picks what helps the team most, not what makes its own hits biggest. Rounds repeat until no
 * member's build changes (or `maxRounds`), as a member's best build depends on the others'.
 *
 * Once the members' own steps settle, exchanges between members are tried too (a member's step
 * does not take what a settled member holds): a member re-optimized with the others' pieces, and
 * two members swapping the pieces of a slot or their weapons, kept when the team gains.
 *
 * An energy weapon (`TeamOpt.weaponEnergy`) lowers the whole team's Energy Recharge requirements:
 * when a member's weapon would change another member's requirement, that member is re-optimized
 * with it before the weapon is judged, so the weapon is worth what the team gains (or loses).
 */
export async function optimizeTeam({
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
  setSwaps = maxRounds > 0,
  weaponFilter,
  rotationForWeapons,
  rotationKey,
}: OptimizeTeamRequest): Promise<TeamOptResult | undefined> {
  const setup = createTeamSetup({
    attackStates,
    database,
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
    allArts,
    artsIn,
    before,
    breaksSetRules,
    drafting,
    drafts,
    evaluateIn,
    isDrafting,
    keepsSetRules,
    mainStatAssumptionLevel,
    members,
    optConfigs,
    order,
    problemIn,
    setsIn,
    settledIn,
    shownIn,
    solve,
    start,
    statFilters,
    state,
    teamLocations,
    useContext,
    weaponsIn,
    worn,
  } = setup
  const progressAt = createRunProgress()
  const bestSoFar = createBestSoFar(setup)
  let drafted = false
  const onStep: OnTurn =
    reportStep &&
    ((step) => {
      const turn = isDrafting() ? { ...step, draft: true } : step
      const best = bestSoFar()
      return reportStep({
        ...turn,
        ...progressAt(turn, drafted),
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
    minimumNotes,
    minimumsIn,
    noteMinimums,
    outsideSetRules,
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
  const { countAnew, rerunWithoutProvisional, roundsRun, runRounds } =
    teamRounds
  const setSwapStarts = createSetSwapStarts(setup, {
    assign,
    isFull,
    isCancelled,
    maxRounds,
    onStep,
    teamOpt,
  })
  const togetherStarts = createTogetherStarts(setup, { isCancelled, teamOpt })
  const { emptySlots, setRuleShortfalls } = createRunFailures(setup, {
    database,
    isCancelled,
    teamOpt,
  })

  // A slot none of the pieces a member may use fills (the kept members' aside) stops the run before
  // any search: its builds would leave the slot empty. Not a ranking of given builds (no rounds).
  if (maxRounds > 0) {
    const empty = emptySlots(state, false)
    if (Object.keys(empty).length) throw new TeamOptSlotsUnfilled(empty)
  }

  // Minimums come first. An Energy Recharge minimum no build can reach, whatever the weapon (every
  // stat at its best in each slot, among every piece the member may use), stops the run before any
  // search, unless the team's energy weapons may lower it (the ER calculator's, or a weapon's Energy
  // for the member): the run sees those.
  const outOfReach: Partial<Record<CharacterKey, TeamOptShortfall[]>> = {}
  /** Every piece `member` may use, whoever holds it */
  const poolOf = (member: TeamOptMember) => {
    const optConfig = optConfigs[member.characterKey]
    return optConfig
      ? teamOptPool(
          allArts,
          member,
          optConfig,
          teamOpt,
          teamLocations,
          new Set()
        )
      : []
  }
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
  /** The kept members (theorycraft builds too) below their minimums in `evaluation`, but `named` */
  const keptBelow = (
    evaluation: TeamOptEvaluation,
    named: Partial<Record<CharacterKey, unknown>> = {}
  ): Partial<Record<CharacterKey, TeamOptShortfall[]>> =>
    Object.fromEntries(
      members
        .filter(
          (m) =>
            !order.includes(m) &&
            !named[m.characterKey] &&
            evaluation.unmet[m.characterKey]?.length
        )
        .map(({ characterKey }) => [
          characterKey,
          evaluation.shortfalls?.[characterKey] ?? [],
        ])
    )
  if (Object.keys(outOfReach).length)
    throw new TeamOptRequirementsUnmet(outOfReach, keptBelow(before))
  // So does a member whose set rules no build of the pieces they may use keeps, all of them free
  // (a 4-piece set allowed alone, its pieces below the run's levels): no round can find one
  if (maxRounds > 0) {
    const unkept = order.filter((member) => {
      const optConfig = optConfigs[member.characterKey]
      return (
        !!optConfig &&
        !setRulesReachable(poolOf(member), optConfig.artSetExclusion)
      )
    })
    if (unkept.length)
      throw new TeamOptSetRulesUnmet(
        unkept.map((m) => m.characterKey),
        keptBelow(before)
      )
  }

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
  const stateKey = (s: TeamState) => JSON.stringify([s.builds, s.weaponIds])
  /**
   * The rounds again from each of `starts`, the better team kept (no requirement or set rule it
   * met broken): whether one was better
   */
  const runFrom = async (starts: readonly TeamState[]) => {
    let gained = false
    for (const from of starts) {
      // (no better in the same sets, once an earlier start led there: nothing new)
      const beat = beatOf(evaluateIn(state)?.total ?? Number.NEGATIVE_INFINITY)
      const total = evaluateIn(from)?.total ?? beat
      if (setsIn(from) === setsIn(state) && !(total >= beat)) continue
      const settled = copyState(state)
      const settledKey = stateKey(settled)
      const was = settledIn(state)
      restore(from)
      await rerunWithoutProvisional({
        limit: Math.min(maxRounds, 2),
        exchangeLimit: Math.min(maxExchanges, 1),
        setSwap: true,
        stopIf: () => stateKey(state) === settledKey,
      })
      const now = settledIn(state)
      const kept =
        !was ||
        !now ||
        !(now.total >= beatOf(was.total)) ||
        worsened(was, now) ||
        breaksSetRules(settled, state)
      if (kept) restore(settled)
      else gained = true
    }
    return gained
  }
  const settle = async () => {
    await runRounds()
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
    // The rounds again from the best set swaps between two members (teamSetSwaps), then from the
    // best teams found with everyone's artifacts chosen at once (teamTogether)
    useContext(state)
    if (!setSwaps) return
    const swaps = await setSwapStarts(state, roundsRun())
    const together = await togetherStarts(state)
    await runFrom(swaps)
    if (!(await runFrom(together))) return
    useContext(state)
    await runFrom(await togetherStarts(state))
  }
  if (maxRounds > 0 && order.some((member) => drafts(poolOf(member)))) {
    drafted = true
    await drafting(settle)
    const settled = copyState(state)
    const was = settledIn(state)
    useContext(state)
    countAnew()
    await rerunWithoutProvisional()
    // (each step only adds damage in its round's play, not always in the team's own replay)
    const now = settledIn(state)
    if (
      was &&
      now &&
      now.total < was.total &&
      !worsened(now, was) &&
      !breaksSetRules(state, settled)
    )
      restore(settled)
  } else await settle()
  const finalCheckLimited =
    maxRounds > 0 &&
    (await checkFreeArtifacts(
      setup,
      steps,
      teamOpt,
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
  // A member below its minimums is no result: the run stops, saying how far each one is (the most
  // a build of its pieces reaches, when that falls short too; else what the run left it with). So is
  // one left in a build outside its set rules as no build within them meets its minimums (or a
  // teammate's its build moves): how far the best one within them is. Either way, and when set rules
  // stop it, the kept members below their own minimums are named too.
  const outside = outsideSetRules(state)
  const withinSetRules = await setRuleShortfalls(state, outside)
  const belowMinimums = members.filter(
    (m) =>
      withinSetRules[m.characterKey] ||
      (order.includes(m) && after.unmet[m.characterKey]?.length)
  )
  const kept = keptBelow(after, withinSetRules)
  if (belowMinimums.length)
    throw new TeamOptRequirementsUnmet(
      Object.fromEntries(
        belowMinimums.map(({ characterKey }) => [
          characterKey,
          withinSetRules[characterKey] ??
            (after.shortfalls?.[characterKey] ?? []).map((shortfall) => {
              const note = minimumNotes
                .get(characterKey)
                ?.get(shortfall.path.join('.'))
              return note && note.value < note.min ? note : shortfall
            }),
        ])
      ),
      kept
    )
  // no team build keeps every member's set rules: no result (a partial one would break them)
  if (outside.length)
    throw new TeamOptSetRulesUnmet(
      outside.map((m) => m.characterKey),
      kept
    )
  // nor one leaving a slot of a member empty (the pieces that fill it in the others' builds)
  if (maxRounds > 0) {
    const empty = emptySlots(state, true)
    if (Object.keys(empty).length) throw new TeamOptSlotsUnfilled(empty)
  }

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
        arts: teamOptPool(
          allArts,
          member,
          optConfig,
          teamOpt,
          teamLocations,
          taken
        ),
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
    alternative.after = shownIn(alternative.state, alternative.after)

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
    before: shownIn(worn, settledIn(worn) ?? before, worn),
    ...(played && {
      beforeRotationTime: rotationForWeapons?.(weaponsIn(worn), worn)
        ?.rotationTime,
    }),
    after: shownIn(state, after, state),
    rounds: roundsRun(),
    ...(finalCheckLimited && { finalCheckLimited }),
    optimized: order.map((m) => m.characterKey),
    ...(played && {
      attacks: played.attacks,
      rotationTime: played.rotationTime,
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
