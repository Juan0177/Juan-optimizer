import { notEmpty, objKeyMap } from '@genshin-optimizer/common/util'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  addBonusStats,
  constValue,
  energyNeedsFromFilters,
  tabStartsWithoutEnergy,
  teamOptBonusStats,
  teamOptMembers,
  teamRotationNodes,
  teamRuleInputs,
  teamStatFilters,
  withAttackStates,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type {
  ICachedArtifact,
  ICachedWeapon,
  OptConfig,
  StatFilters,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { withForcedSet } from '@genshin-optimizer/gi/db'
import { optimizerGpuSupported } from '@genshin-optimizer/gi/solver'
import { constant, optimize, prod, sum } from '@genshin-optimizer/gi/wr'
import {
  evaluateNodes,
  evaluateTeamRotation,
  teamOptArtValues,
} from './evaluate'
import type { PrefilterProblem } from './prefilter'
import { fastSeedBuild, quickPool, seedBuild } from './prefilter'
import {
  GPU_SEED_FROM_BUILDS,
  QUICK_FROM_BUILDS,
  QUICK_FROM_BUILDS_BG,
  QUICK_FROM_BUILDS_CPU,
  TEAM_GPU_MIN_TOTAL,
} from './searchSizes'
import { meetsSetRules, SET_KEYS, WEAPON_KEYS } from './setRules'
import type { OptimizeTeamRequest } from './solve'
import {
  hash53,
  PROBLEM_MEMO_SIZE,
  problemMemo,
  SOLVE_MEMO_SIZE,
  solveKey,
  solveMemo,
} from './solveMemo'
import type {
  TeamOptBuilds,
  TeamOptEvaluation,
  TeamOptSolveInput,
  TeamOptSolver,
} from './solveTypes'
import type { TeamGearContext, TeamState } from './teamState'
import { buildsOf, copyState, teamOptPool } from './teamState'

/** A run's members, gear pools, evaluation, solver problems and set rules, from its request */
export function createTeamSetup({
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
}: Pick<
  OptimizeTeamRequest,
  | 'attackStates'
  | 'database'
  | 'from'
  | 'gender'
  | 'rankingBonusStats'
  | 'rotationForWeapons'
  | 'rotationKey'
  | 'solve'
  | 'teamId'
  | 'teamOpt'
> & { maxRounds: number }) {
  /**
   * The search `solveRaw` is given: Quick narrows each slot to the artifacts that can matter
   * (`quickPool`); both start above a good build found fast, when it meets every requirement and
   * beats `floor` (a floor cuts the next best builds: only for a top 1)
   */
  const prepare = async (
    input: TeamOptSolveInput,
    floor: number,
    narrow: boolean,
    gpuSpace: number
  ) => {
    const problem: PrefilterProblem = {
      arts: input.arts,
      objective: input.objective,
      constraints: input.constraints.filter((c) => c.value !== input.objective),
      values: (art) => teamOptArtValues(art, input.mainStatAssumptionLevel),
      allowed: Object.values(input.exclusion).some((rule) => rule?.length)
        ? (arts) => meetsSetRules(arts, input.exclusion)
        : undefined,
    }
    const { arts, seed, refine } = narrow
      ? await quickPool(problem)
      : {
          arts: input.arts,
          // A fast single-start climb speeds up very large GPU searches (>= 200M builds)
          // by establishing a tight floor that prunes >90% of prefixes and skips Pass 1.
          seed: input.background
            ? undefined
            : gpuSpace >= TEAM_GPU_MIN_TOTAL
              ? gpuSpace >= GPU_SEED_FROM_BUILDS
                ? await fastSeedBuild(problem)
                : undefined
              : await seedBuild(problem),
          refine: undefined,
        }
    const seeded =
      (input.topN ?? 1) === 1 && seed?.feasible && seed.value >= floor
        ? seed
        : undefined
    return {
      input: {
        ...input,
        arts: [...arts],
        constraints: seeded
          ? [
              ...input.constraints,
              {
                value: input.objective,
                min: seeded.value - Math.abs(seeded.value) * 1e-9,
              },
            ]
          : input.constraints,
      },
      seed: seeded,
      refine,
    }
  }
  /** `quick`: Quick or not, whatever the run's search (a preview's own search) */
  const solve = async (
    input: TeamOptSolveInput,
    quick = !teamOpt.fullSearch
  ): ReturnType<TeamOptSolver> => {
    const gpu = optimizerGpuSupported()
    const space = gpu || quick ? buildsOf(input.arts) : 0
    const limit = gpu
      ? input.background
        ? QUICK_FROM_BUILDS_BG
        : QUICK_FROM_BUILDS
      : QUICK_FROM_BUILDS_CPU
    const narrow = quick && space > limit
    const gpuSpace = gpu ? space : 0
    // several builds: not in the memo (it keeps a problem's top 1)
    if ((input.topN ?? 1) > 1) {
      const result = await solveRaw(
        (await prepare(input, Number.NEGATIVE_INFINITY, narrow, gpuSpace)).input
      )
      return result
    }
    // the same problem solved before (this run or an earlier one): its answer is known.
    // An exact (full) memo entry is also valid for a quick lookup.
    const { key: problemKey, floor } = solveKey(input)
    const key = narrow ? `${problemKey}|quick` : problemKey
    const exact = solveMemo.get(problemKey)
    if (exact?.below !== undefined && exact.below <= floor) return undefined
    const known = narrow && !exact?.best ? solveMemo.get(key) : exact
    if (known?.best) {
      return known.best.value >= floor ? known.best : undefined
    }
    if (known?.below !== undefined && known.below <= floor) {
      return undefined
    }
    const prepared = await prepare(input, floor, narrow, gpuSpace)
    // the solver picks CPU or GPU itself: measured on Apple Silicon, starting members on the
    // CPU's branch and bound was slower than the GPU's sweep, even where the floor pruned it well
    const found = await solveRaw(prepared.input)
    // (nothing above the seed's floor: the seed is the best, as its value was computed apart)
    let result =
      found ??
      (prepared.seed && {
        value: prepared.seed.value,
        artifactIds: prepared.seed.arts.map((a) => a.id),
      })
    // Quick: once more with the artifacts that can matter around the build found, if any were left
    // out (a piece can count only next to others: crit rate from them for a crit damage circlet)
    const wider =
      result &&
      (await prepared.refine?.(
        result.artifactIds
          .map((id) => input.arts.find((a) => a.id === id))
          .filter((a): a is ICachedArtifact => !!a)
      ))
    if (result && wider) {
      const again = await solveRaw({
        ...prepared.input,
        arts: wider,
        constraints: [
          ...input.constraints,
          {
            value: input.objective,
            min: result.value + Math.abs(result.value) * 1e-9,
          },
        ],
      })
      if (again && again.value > result.value) result = again
    }
    // A reduced pool can only prove a bound for that same reduced search.
    const entry = result
      ? { best: result }
      : { ...known, below: Math.min(known?.below ?? floor, floor) }
    solveMemo.delete(key)
    solveMemo.set(key, entry)
    if (solveMemo.size > SOLVE_MEMO_SIZE)
      solveMemo.delete(solveMemo.keys().next().value as string)
    return result
  }
  const members = teamOptMembers(database, teamId)
  // (one set left on among the sets the inventory has pieces of: its 4 pieces in every build)
  const owned = new Set<string>(database.arts.values.map((a) => a.setKey))
  const optConfigs = Object.fromEntries(
    members.map((m) => {
      const optConfig = database.optConfigs.get(m.teamChar.optConfigId)
      return [
        m.characterKey,
        optConfig && {
          ...optConfig,
          artSetExclusion: withForcedSet(optConfig.artSetExclusion, owned),
        },
      ]
    })
  ) as Partial<Record<CharacterKey, OptConfig>>
  const statFilters = Object.fromEntries(
    members.map((m) => [
      m.characterKey,
      optConfigs[m.characterKey]?.statFilters ?? {},
    ])
  ) as Partial<Record<CharacterKey, StatFilters>>
  // The calculator and manual weapon relief depend on the ordered weapons, never artifacts.
  const requirements = new Map<
    string,
    {
      filters: ReturnType<typeof teamStatFilters>
      needs: ReturnType<typeof energyNeedsFromFilters>
    }
  >()
  const requirementsFor = (
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>
  ) => {
    const key = members
      .map(({ characterKey }) => {
        const weapon = weapons[characterKey]
        return weapon ? `${weapon.id}:${weapon.key}:${weapon.refinement}` : ''
      })
      .join('|')
    let value = requirements.get(key)
    if (!value) {
      const filters = teamStatFilters(statFilters, weapons, teamOpt)
      value = { filters, needs: energyNeedsFromFilters(filters) }
      requirements.set(key, value)
      if (requirements.size > 128)
        requirements.delete(requirements.keys().next().value!)
    }
    return value
  }
  const mainStatAssumptionLevel = teamOpt.assumeMaxMain ? 20 : 0
  const attacks = withAttackStates(teamOpt.attacks, attackStates)
  // the extra buffs (food, an Abyss blessing...) of each member
  const shownBonusStats = teamOptBonusStats(
    teamOpt,
    members.map((m) => m.characterKey)
  )
  // (ranking: with the fight's averaged state buffs too)
  const bonusStats = rankingBonusStats
    ? Object.fromEntries(
        members.map(({ characterKey }) => [
          characterKey,
          addBonusStats(
            shownBonusStats[characterKey],
            rankingBonusStats[characterKey]
          ),
        ])
      )
    : shownBonusStats
  // (the Extra buffs switch: off, the members' own bonus stats do not count either)
  const ownBonusStats = !teamOpt.extraBuffsOff

  // The starting state: the members' current builds (an artifact in two of them stays with the
  // first) and weapons. An optimized member's pieces outside its pool are left out (`teamOptPool`:
  // the team's excluded list, its own Optimize-tab list unless the team uses those, the levels and
  // main stats the run allows it): kept, they would stay whenever nothing allowed beats the current
  // build. Kept members' builds stay whole. `worn` keeps every piece: the result's "before".
  const teamLocations = new Set(members.map((m) => m.location as string))
  const leftOut = (member: TeamOptMember, id: string) => {
    if (teamOpt.keep.includes(member.characterKey)) return false
    const art = database.arts.get(id)
    const optConfig = optConfigs[member.characterKey]
    if (!art || !optConfig) return !!teamOpt.excludedArts?.includes(id)
    return !teamOptPool(
      [art],
      member,
      optConfig,
      teamOpt,
      teamLocations,
      new Set()
    ).length
  }
  const ownBuilds = (keeps: (member: TeamOptMember, id: string) => boolean) => {
    const claimed = new Set<string>()
    const builds: TeamState['builds'] = {}
    for (const member of members) {
      if (member.isTc) continue
      builds[member.characterKey] = objKeyMap(
        allArtifactSlotKeys,
        (slotKey) => {
          const id = member.artifactIds[slotKey]
          if (!id || claimed.has(id) || !database.arts.get(id)) return undefined
          if (!keeps(member, id)) return undefined
          claimed.add(id)
          return id
        }
      )
    }
    return builds
  }
  const state: TeamState = {
    builds: ownBuilds((member, id) => !leftOut(member, id)),
    weaponIds: {},
  }
  for (const member of members)
    if (!member.isTc && database.weapons.get(member.weaponId))
      state.weaponIds[member.characterKey] = member.weaponId
  const worn: TeamState = {
    builds: ownBuilds(() => true),
    weaponIds: { ...state.weaponIds },
  }
  const ownWeaponIds = { ...state.weaponIds }
  if (from) {
    for (const [ck, build] of Object.entries(from.builds) as [
      CharacterKey,
      TeamOptBuilds[CharacterKey],
    ][])
      if (build) {
        state.builds[ck] = { ...build }
        worn.builds[ck] = { ...build }
      }
    for (const [ck, id] of Object.entries(from.weapons) as [
      CharacterKey,
      string | undefined,
    ][])
      if (id && database.weapons.get(id))
        state.weaponIds[ck] = worn.weaponIds[ck] = id
  }
  /**
   * The builds and weapons the play reads the team's stats with (a heal's or a drain's share of
   * Max HP, a CRIT for Energy): the members' own at first, then each round's from its start
   * (`useContext`). A member's step counts the others' stat-driven effects with their builds then,
   * its own with the build it had.
   */
  let context: TeamGearContext = copyState(worn)
  const useContext = (s: TeamGearContext) => {
    context = copyState(s)
  }
  const playIn = (
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
    ctx: TeamGearContext = context
  ) => rotationForWeapons?.(weapons, ctx)
  // (problems and evaluations are kept by the play they score on; a play without a key is taken
  // to be one per set of weapons)
  const playKeyIn = (
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
    ctx: TeamGearContext = context
  ) => {
    const key = rotationForWeapons?.playKey?.(weapons, ctx)
    return key === undefined ? '' : String(hash53(key))
  }
  const artsIn = (s: TeamState, characterKey: CharacterKey) =>
    Object.values(s.builds[characterKey] ?? {})
      .map((id) => id && database.arts.get(id))
      .filter(notEmpty)
  const fixedArtsIn = (s: TeamState, except?: CharacterKey) =>
    Object.fromEntries(
      members
        .filter((m) => !m.isTc && m.characterKey !== except)
        .map((m) => [m.characterKey, artsIn(s, m.characterKey)])
    ) as Partial<Record<CharacterKey, ICachedArtifact[]>>
  /**
   * Every member's weapon in `s`. With `own`, `wielder` gets it instead, and a member holding it
   * gets `wielder`'s (equipping swaps them).
   */
  const weaponsIn = (
    s: TeamState,
    wielder?: CharacterKey,
    own?: ICachedWeapon
  ) => {
    const result: Partial<Record<CharacterKey, ICachedWeapon>> = {}
    for (const m of members) {
      if (m.isTc) continue
      let id = s.weaponIds[m.characterKey]
      if (wielder && own) {
        if (m.characterKey === wielder) id = own.id
        else if (id === own.id && !teamOpt.shareWeapons)
          id = s.weaponIds[wielder]
      }
      const weapon = id ? database.weapons.get(id) : undefined
      if (weapon) result[m.characterKey] = weapon
    }
    return result
  }
  // A play of other weapons that lasts longer or shorter (a Sacrificial weapon's extra Skill) is
  // ranked by its damage over the members' own play's length: damage per second, as the result
  // shows it. Only the ranking: what is shown is its own (`shownIn`).
  const baseTime = playIn(
    weaponsIn({ builds: {}, weaponIds: ownWeaponIds })
  )?.rotationTime
  const timeScaleOf = (
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
    ctx: TeamGearContext = context
  ) => {
    const time = baseTime && playIn(weapons, ctx)?.rotationTime
    return baseTime && time && time !== baseTime ? baseTime / time : 1
  }
  // The states of sets and weapons that `s` gives nobody (the run's candidates, `teamOptRunGear`)
  // count nowhere: dropped, so the hits they split share buff contexts again. `dyn`'s sets stay
  // (its artifacts are the variables).
  const heldAttacksIn = (
    fixed: ReturnType<typeof fixedArtsIn>,
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
    dyn?: CharacterKey,
    ctx: TeamGearContext = context
  ): TeamOpt['attacks'] => {
    const sets = new Map<string, Set<string>>()
    for (const [ck, arts] of Object.entries(fixed)) {
      const counts = new Map<string, number>()
      for (const { setKey } of arts ?? [])
        counts.set(setKey, (counts.get(setKey) ?? 0) + 1)
      sets.set(
        ck,
        new Set([...counts].filter(([, n]) => n >= 2).map(([k]) => k))
      )
    }
    const held = ({
      owner,
      path: [key = ''],
    }: {
      owner: string
      path: readonly string[]
    }) => {
      if (SET_KEYS.has(key))
        return owner === dyn || (sets.get(owner)?.has(key) ?? true)
      const weapon = weapons[owner as CharacterKey]
      return !WEAPON_KEYS.has(key) || !weapon || weapon.key === key
    }
    const played = playIn(weapons, ctx)
    const current = played
      ? withAttackStates(played.attacks, attackStates)
      : attacks
    return Object.fromEntries(
      Object.entries(current).map(([ck, list]) => [
        ck,
        list?.map((a) => ({
          ...a,
          ...(a.states && { states: a.states.filter(held) }),
          ...(a.limits && { limits: a.limits.filter(held) }),
          ...(a.statSnapshots && {
            statSnapshots: a.statSnapshots.map((snap) => ({
              ...snap,
              states: snap.states.filter(held),
            })),
          }),
          ...(a.reactionContributorStates && {
            reactionContributorStates: Object.fromEntries(
              Object.entries(a.reactionContributorStates).map(([k, v]) => [
                k,
                v?.filter(held),
              ])
            ),
          }),
        })),
      ])
    ) as TeamOpt['attacks']
  }
  // (a state is evaluated once: several steps ask for the same one)
  const evaluations = new Map<string, ReturnType<typeof evaluateInRaw>>()
  /** `s`'s damage, its stat-driven effects with `ctx`'s builds (the round's) */
  const evaluateIn = (s: TeamState, ctx: TeamGearContext = context) => {
    const key = JSON.stringify([
      s.builds,
      s.weaponIds,
      playKeyIn(weaponsIn(s), ctx),
    ])
    if (evaluations.has(key)) return evaluations.get(key)
    const result = evaluateInRaw(s, false, ctx)
    evaluations.set(key, result)
    return result
  }
  /** `s`'s damage with its own builds' stat-driven effects, as its replay counts it */
  const settledIn = (s: TeamState) => evaluateIn(s, s)
  const evaluateInRaw = (
    s: TeamState,
    shown = false,
    ctx: TeamGearContext = context
  ) => {
    const weapons = weaponsIn(s)
    const arts = fixedArtsIn(s)
    const evaluation = evaluateTeamRotation(database, teamId, gender, {
      arts,
      attacks: heldAttacksIn(arts, weapons, undefined, ctx),
      mainStatAssumptionLevel,
      statFilters: requirementsFor(weapons).filters,
      weapons,
      onField: teamOpt.onField,
      bonusStats: shown ? shownBonusStats : bonusStats,
      ownBonusStats,
    })
    const scale = shown ? 1 : timeScaleOf(weapons, ctx)
    return evaluation && scale !== 1 ? scaled(evaluation, scale) : evaluation
  }
  /**
   * `s`'s damage as the result shows it: without the ranking's bonus stats, over its own play's
   * length
   */
  const shownIn = (
    s: TeamState,
    ranked: TeamOptEvaluation,
    ctx: TeamGearContext = context
  ) =>
    rankingBonusStats || timeScaleOf(weaponsIn(s), ctx) !== 1
      ? (evaluateInRaw(s, true, ctx) ?? ranked)
      : ranked

  const before = evaluateIn(state)
  if (!before) return undefined
  const start = copyState(state)
  const savedOrder = new Map(
    (maxRounds === 0 ? from?.optimized : undefined)?.map((key, i) => [key, i])
  )
  const order = members
    .filter((m) => !m.isTc && !teamOpt.keep.includes(m.characterKey))
    .sort(
      (a, b) =>
        (savedOrder.get(a.characterKey) ?? members.length) -
          (savedOrder.get(b.characterKey) ?? members.length) ||
        (before.members[b.characterKey] ?? 0) -
          (before.members[a.characterKey] ?? 0)
    )
  const allArts = database.arts.values
  const shouldFold = ({ path: [p] }: { path: readonly string[] }) => p !== 'dyn'

  /**
   * A member's problem in `s`, with `weapon` (else its weapon in `s`): the team's damage as a
   * function of its artifacts, its constraints, and the other members whose (fixed) builds do not
   * meet theirs
   */
  // Problems compiled in this run and cached across runs in a pooled worker. Everything outside
  // the per-step weapon/build state is hashed into `problemRunKey` so any inventory, character,
  // enemy, conditional or rotation change cleanly misses the cache.
  const teamEntry = database.teams.get(teamId)
  // A custom replay without a stable identity can share only within this run.
  const reuseProblems = !rotationForWeapons || rotationKey !== undefined
  const problemRunKey = hash53(
    JSON.stringify({
      teamId,
      gender,
      mainStatAssumptionLevel,
      onField: teamOpt.onField,
      energySource: teamOpt.energySource,
      energyCalculator: teamOpt.energyCalculator,
      rotationTime: teamOpt.rotationTime,
      weaponEnergy: teamOpt.weaponEnergy,
      attacks,
      rotationKey,
      // (what a play of other weapons is ranked over: the members' own weapons' play)
      baseTime,
      bonusStats,
      ownBonusStats,
      statFilters,
      teamCond: teamEntry?.conditional,
      rules: teamRuleInputs(database, teamId),
      startsEmpty:
        rotationForWeapons && tabStartsWithoutEnergy(database, teamId),
      attackStates: rotationForWeapons && attackStates,
      enemyOverride: teamEntry?.enemyOverride,
      members: members.map((m) => ({
        ck: m.characterKey,
        char: database.chars.get(m.characterKey),
        tc: m.teamChar,
        buildTc: m.isTc
          ? database.buildTcs.get(m.loadoutDatum.buildTcId)
          : undefined,
      })),
    })
  )
  const artSig = (id: string | undefined) => {
    const a = id ? database.arts.get(id) : undefined
    if (!a) return ''
    return `${a.setKey}:${a.slotKey}:${a.rarity}:${a.level}:${a.mainStatKey}:${a.substats.map((x) => `${x.key}=${x.accurateValue}`).join(',')}`
  }
  const wepSig = (w: ICachedWeapon | undefined) =>
    w ? `${w.id}:${w.key}:${w.level}:${w.ascension}:${w.refinement}` : ''
  const problems = new Map<string, ReturnType<typeof problemInRaw>>()
  const problemIn = (
    s: TeamState,
    characterKey: CharacterKey,
    weapon?: ICachedWeapon
  ) => {
    const weapons = weaponsIn(s, characterKey, weapon)
    const playKey = playKeyIn(weapons)
    const key = members
      .map(
        (m) =>
          `${m.characterKey}:${weapons[m.characterKey]?.id ?? ''}:${
            m.characterKey === characterKey
              ? '*'
              : Object.values(s.builds[m.characterKey] ?? {}).join(',')
          }`
      )
      .join('|')
    const id = `${characterKey}>${key}>${playKey}`
    if (problems.has(id)) {
      return problems.get(id)
    }
    const crossKey = `${problemRunKey}|${characterKey}|${playKey}|${hash53(
      members
        .map(
          (m) =>
            `${m.characterKey}:${wepSig(weapons[m.characterKey])}:${
              m.characterKey === characterKey
                ? '*'
                : allArtifactSlotKeys
                    .map((slot) => artSig(s.builds[m.characterKey]?.[slot]))
                    .join(';')
            }`
        )
        .join('|')
    )}`
    if (reuseProblems && problemMemo.has(crossKey)) {
      const cached = problemMemo.get(crossKey)
      problemMemo.delete(crossKey)
      problemMemo.set(crossKey, cached)
      problems.set(id, cached)
      return cached
    }
    const result = problemInRaw(s, characterKey, weapon)
    problems.set(id, result)
    if (!reuseProblems) return result
    problemMemo.set(crossKey, result)
    if (problemMemo.size > PROBLEM_MEMO_SIZE)
      problemMemo.delete(problemMemo.keys().next().value as string)
    return result
  }
  const problemInRaw = (
    s: TeamState,
    characterKey: CharacterKey,
    weapon?: ICachedWeapon
  ) => {
    const weapons = weaponsIn(s, characterKey, weapon)
    const arts = fixedArtsIn(s, characterKey)
    const nodes = teamRotationNodes(database, teamId, gender, {
      dyn: characterKey,
      arts,
      attacks: heldAttacksIn(arts, weapons, characterKey),
      mainStatAssumptionLevel,
      // the team's energy weapons lower the members' Energy Recharge requirements
      statFilters: requirementsFor(weapons).filters,
      weapons,
      onField: teamOpt.onField,
      bonusStats,
      ownBonusStats,
    })
    if (!nodes) return undefined
    const scale = timeScaleOf(weapons)
    const damage = nodes.terms.length
      ? sum(...nodes.terms.map((t) => t.node))
      : constant(0)
    const [objective] = optimize(
      [scale === 1 ? damage : prod(scale, damage)],
      {},
      shouldFold
    )
    // constraints that do not depend on this member are what they are: nothing to optimize (a
    // teammate's that its build moves stay, with whose they are)
    const constraints = nodes.constraints
      .filter(({ value }) => value.operation !== 'const')
      .map(({ characterKey, value, min, path }) => ({
        characterKey,
        value,
        min,
        path,
      }))
    const unmetOthers = new Set(
      nodes.constraints
        .filter(
          (c) =>
            c.characterKey !== characterKey &&
            c.value.operation === 'const' &&
            !(constValue(c.value) >= c.min)
        )
        .map((c) => c.characterKey)
    )
    return { objective, constraints, unmetOthers }
  }
  /** A member's build in `s`: its value (the team's damage) and whether it meets its constraints */
  const currentIn = (
    s: TeamState,
    characterKey: CharacterKey,
    {
      objective,
      constraints,
    }: Pick<TeamOptSolveInput, 'objective' | 'constraints'>
  ) => {
    const arts = artsIn(s, characterKey)
    const [value, ...values] = evaluateNodes(
      [objective, ...constraints.map(({ value }) => value)],
      arts,
      mainStatAssumptionLevel
    )
    return {
      value,
      // (its set rules too: a current build outside them is no floor, whatever it is worth)
      ok:
        constraints.every(({ min }, j) => values[j] >= min) &&
        keepsSetRules(characterKey, arts),
    }
  }
  /** Whether `arts` keep to `characterKey`'s set rules */
  const keepsSetRules = (
    characterKey: CharacterKey,
    arts: readonly ICachedArtifact[]
  ) => meetsSetRules(arts, optConfigs[characterKey]?.artSetExclusion)
  /**
   * Whether `after` breaks an optimized member's set rules that `before` kept (a piece swapped
   * away, or in)
   */
  const breaksSetRules = (before: TeamState, after: TeamState) =>
    order.some(
      ({ characterKey }) =>
        !keepsSetRules(characterKey, artsIn(after, characterKey)) &&
        keepsSetRules(characterKey, artsIn(before, characterKey))
    )

  return {
    allArts,
    artsIn,
    before,
    bonusStats,
    ownBonusStats,
    breaksSetRules,
    currentIn,
    evaluateIn,
    fixedArtsIn,
    keepsSetRules,
    mainStatAssumptionLevel,
    members,
    optConfigs,
    order,
    problemIn,
    requirementsFor,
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
  }
}

export type TeamSetup = NonNullable<ReturnType<typeof createTeamSetup>>

export type Problem = NonNullable<ReturnType<TeamSetup['problemIn']>>

/** An evaluation's damage times `scale` (its requirements as they are) */
function scaled(
  evaluation: TeamOptEvaluation,
  scale: number
): TeamOptEvaluation {
  const times = <K extends string>(byKey: Partial<Record<K, number>>) =>
    Object.fromEntries(
      Object.entries(byKey).map(([k, v]) => [k, (v as number) * scale])
    ) as Partial<Record<K, number>>
  return {
    ...evaluation,
    total: evaluation.total * scale,
    members: times(evaluation.members),
    attacks: Object.fromEntries(
      Object.entries(evaluation.attacks).map(([k, list]) => [
        k,
        (list as number[] | undefined)?.map((v) => v * scale),
      ])
    ),
  }
}
