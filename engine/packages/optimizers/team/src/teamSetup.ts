import { notEmpty, objKeyMap } from '@genshin-optimizer/common/util'
import {
  isCalcEnergyWeapon,
  isFavonius,
} from '@genshin-optimizer/engine/energy'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  addBonusStats,
  canWield,
  energyNeedsFromFilters,
  isWeaponExcludedFor,
  keptTeamWeapons,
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
import { packRefLists, withForcedSet } from '@genshin-optimizer/gi/db'
import { evaluateNodes, evaluateTeamRotation, scaled } from './evaluate'
import { createPlayFormulas } from './playFormulas'
import { rulesWearing, type SetsWorn } from './setChoices'
import { fourPieceSet, meetsSetRules, SET_KEYS, WEAPON_KEYS } from './setRules'
import type { OptimizeTeamRequest } from './solve'
import { hash53, PROBLEM_MEMO_SIZE, problemMemo } from './solveMemo'
import type {
  TeamOptBuilds,
  TeamOptEvaluation,
  TeamOptSolveInput,
} from './solveTypes'
import {
  createFormulaCache,
  createTeamFormulas,
  damageNode,
  memberProblem,
} from './teamFormulas'
import { createTeamSolver } from './teamSolver'
import type { TeamGearContext, TeamState } from './teamState'
import { copyState, memberPools } from './teamState'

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
  const solve = createTeamSolver(solveRaw)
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
  // The calculator and manual weapon relief depend on the ordered weapons, never artifacts (and
  // only on those that give Energy).
  const givesEnergy = ({ id, key }: ICachedWeapon) =>
    isFavonius(key) || isCalcEnergyWeapon(key) || !!teamOpt.weaponEnergy[id]
  const keptWeapons = keptTeamWeapons(database, members)
  const requirementsOf = (weapons: Parameters<typeof teamStatFilters>[1]) => {
    const held = { ...keptWeapons, ...weapons }
    const filters = teamStatFilters(statFilters, held, teamOpt)
    return { filters, needs: energyNeedsFromFilters(filters) }
  }
  const requirements = new Map<string, ReturnType<typeof requirementsOf>>()
  const requirementsFor = (
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>
  ) => {
    const key = members
      .map(({ characterKey }) => {
        const weapon = weapons[characterKey]
        return weapon && givesEnergy(weapon)
          ? `${weapon.id}:${weapon.key}:${weapon.refinement}`
          : ''
      })
      .join('|')
    let value = requirements.get(key)
    if (!value) {
      value = requirementsOf(weapons)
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
  // first) and weapons. An optimized member's pieces outside its pool are left out (`mayUse`:
  // the team's excluded list, its own Optimize-tab list unless the team uses those, the levels and
  // main stats the run allows it): kept, they would stay whenever nothing allowed beats the current
  // build. Kept members' builds stay whole. `worn` keeps every piece: the result's "before".
  const teamLocations = new Set(members.map((m) => m.location as string))
  const allArts = database.arts.values
  const { mayUse, poolOf } = memberPools(
    allArts,
    optConfigs,
    teamOpt,
    teamLocations
  )
  const leftOut = (member: TeamOptMember, id: string) => {
    if (teamOpt.keep.includes(member.characterKey)) return false
    const art = database.arts.get(id)
    return art && optConfigs[member.characterKey]
      ? !mayUse(member, art)
      : !teamOpt.excludedArtsOff && !!teamOpt.excludedArts?.includes(id)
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
  let wears: SetsWorn | undefined
  const useContext = (s: TeamGearContext) => {
    context = { ...copyState(s), ...(wears && { wears }) }
  }
  const ownRules = new Map(
    Object.values(optConfigs).map((c) => [c, c.artSetExclusion])
  )
  /** Only builds with these of the sets that change the play (none: whatever the members' rules allow) */
  const useSets = (
    choice?: SetsWorn,
    asked?: ReadonlyMap<CharacterKey, ReadonlySet<string>>
  ) => {
    wears = choice
    for (const [key, config] of Object.entries(optConfigs)) {
      const set = choice?.[key as CharacterKey]
      const rules = ownRules.get(config)!
      config.artSetExclusion =
        set === undefined
          ? rules
          : rulesWearing(rules, set, asked?.get(key as CharacterKey) ?? [])
    }
    useContext(context)
  }
  const playIn = (
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
    ctx: TeamGearContext = context
  ) => rotationForWeapons?.(weapons, ctx)
  /** The plays with random hits this one is the average of: the more, the less it jumps with the builds */
  const samplesIn = (
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
    ctx: TeamGearContext = context
  ) => Math.max(1, playIn(weapons, ctx)?.samples ?? 1)
  // (problems and evaluations are kept by the play they score on; a play without a key is taken
  // to be one per set of weapons)
  const playKeyIn = (
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
    ctx: TeamGearContext = context
  ) => {
    const key = rotationForWeapons?.playKey?.(weapons, ctx)
    return key === undefined ? '' : String(hash53(key))
  }
  /** The artifact stats this play read */
  const statsRead = (
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
    ctx: TeamGearContext = context
  ) => {
    playIn(weapons, ctx)
    return rotationForWeapons?.statsRead?.(weapons, ctx) ?? []
  }
  const artsIn = (s: TeamState, characterKey: CharacterKey) =>
    Object.values(s.builds[characterKey] ?? {})
      .map((id) => id && database.arts.get(id))
      .filter(notEmpty)
  /** The 4-piece set each optimized member wears */
  const setsIn = (s: TeamState) =>
    order.map((m) => fourPieceSet(artsIn(s, m.characterKey)) ?? '').join('|')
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
  /** The length of the rotation `s` plays (seconds) */
  const timeIn = (s: TeamState, ctx: TeamGearContext = context) =>
    playIn(weaponsIn(s), ctx)?.rotationTime ?? teamOpt.rotationTime
  const withStates = new WeakMap<TeamOpt['attacks'], TeamOpt['attacks']>()
  /** The attacks played with these weapons (the same object for the same play) */
  const attacksIn = (
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
    ctx: TeamGearContext = context
  ): TeamOpt['attacks'] => {
    const played = playIn(weapons, ctx)?.attacks
    if (!played) return attacks
    let own = withStates.get(played)
    if (!own)
      withStates.set(played, (own = withAttackStates(played, attackStates)))
    return own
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
    return Object.fromEntries(
      Object.entries(attacksIn(weapons, ctx)).map(([ck, list]) => [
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
  /** The weapons a member may hold in the run, one of each kind (one more is added when it is met) */
  const mayHold = ({ characterKey }: TeamOptMember) => {
    const own = state.weaponIds[characterKey]
    const weapons = [
      ...(own ? [database.weapons.get(own)!] : []),
      ...(teamOpt.optimizeWeapons && !teamOpt.keep.includes(characterKey)
        ? database.weapons.values.filter(
            (w) =>
              canWield(characterKey, w) &&
              !isWeaponExcludedFor(characterKey, w, teamOpt)
          )
        : []),
    ]
    return [
      ...new Map(
        weapons.map((w) => [
          `${w.key}|${w.level}|${w.ascension}|${w.refinement}`,
          w,
        ])
      ).values(),
    ]
  }
  const fromPlay = createPlayFormulas({
    database,
    teamId,
    gender,
    members,
    settings: {
      mainStatAssumptionLevel,
      onField: teamOpt.onField,
      bonusStats,
      ownBonusStats,
    },
    weapons: Object.fromEntries(
      members.filter((m) => !m.isTc).map((m) => [m.characterKey, mayHold(m)])
    ),
    mainStatAssumptionLevel,
  })
  // (`rotationForWeapons`: a play per set of weapons, or of builds when a kit reads their stats)
  const formulasOf = createFormulaCache()
  /** The rotation as it is played with these weapons */
  const playedWith = (
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
    ctx: TeamGearContext = context
  ) => ({
    attacks: attacksIn(weapons, ctx),
    scale: timeScaleOf(weapons, ctx),
  })
  /** The team's formulas with these weapons in a rotation played already, with them or others */
  const formulasPlayed = (
    play: ReturnType<typeof playedWith>,
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>
  ) =>
    fromPlay({
      ...play,
      weapons,
      statFilters: requirementsFor(weapons).filters,
    })
  /** The team's formulas in this play */
  const formulasIn = (
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
    ctx: TeamGearContext = context
  ) => {
    const formulas = formulasPlayed(playedWith(weapons, ctx), weapons)
    if (formulas) return formulas
    return formulasOf(
      JSON.stringify([
        members.map((m) => weapons[m.characterKey]?.id),
        playKeyIn(weapons, ctx),
      ]),
      () => {
        const attacks = heldAttacksIn({}, weapons, undefined, ctx)
        const nodes = teamRotationNodes(database, teamId, gender, {
          dyn: members.filter((m) => !m.isTc).map((m) => m.characterKey),
          arts: {},
          attacks,
          mainStatAssumptionLevel,
          statFilters: requirementsFor(weapons).filters,
          weapons,
          onField: teamOpt.onField,
          bonusStats,
          ownBonusStats,
        })
        return (
          nodes &&
          createTeamFormulas({
            database,
            teamId,
            attacks,
            nodes,
            scale: timeScaleOf(weapons, ctx),
            mainStatAssumptionLevel,
          })
        )
      }
    )
  }
  /**
   * `characterKey`'s own requirements with these weapons, for its artifacts (no play is made for
   * them); `undefined`: for the caller to calculate
   */
  const minimumsWith = (
    s: TeamState,
    characterKey: CharacterKey,
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>
  ) =>
    fromPlay({
      attacks,
      weapons,
      statFilters: requirementsFor(weapons).filters,
      scale: 1,
    })?.minimums?.(fixedArtsIn(s, characterKey), characterKey)
  // (a state is evaluated once: several steps ask for the same one)
  const evaluations = new Map<string, ReturnType<typeof evaluateInRaw>>()
  const evaluationKey = (s: TeamState, ctx: TeamGearContext) =>
    JSON.stringify([s.builds, s.weaponIds, playKeyIn(weaponsIn(s), ctx)])
  /** `s`'s damage, its stat-driven effects with `ctx`'s builds (the round's) */
  const evaluateIn = (s: TeamState, ctx: TeamGearContext = context) => {
    const known = evaluationKey(s, ctx)
    if (evaluations.has(known)) return evaluations.get(known)
    const result = evaluateInRaw(s, false, ctx)
    // (its play's key once played: the same as other builds' that play the same)
    evaluations.set(evaluationKey(s, ctx), result)
    return result
  }
  /** `s`'s damage with its own builds' stat-driven effects, as its replay counts it */
  const settledIn = (s: TeamState) => evaluateIn(s, s)
  /** `settledIn`, where that takes no new play (none: these builds were not played yet) */
  const playedIn = (s: TeamState) => {
    const own = evaluationKey(s, s)
    return evaluations.has(own) || own === evaluationKey(s, context)
      ? settledIn(s)
      : undefined
  }
  const evaluateInRaw = (
    s: TeamState,
    shown = false,
    ctx: TeamGearContext = context
  ) => {
    const weapons = weaponsIn(s)
    const arts = fixedArtsIn(s)
    const evaluation =
      (shown && rankingBonusStats
        ? undefined
        : formulasIn(weapons, ctx)
      )?.evaluate(arts) ??
      evaluateTeamRotation(database, teamId, gender, {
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
      attacks: packRefLists(attacks),
      rotationBuffs: teamEntry?.teamOpt?.rotationBuffs,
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
    const formulas = formulasIn(weapons)
    if (formulas) return formulas.problem(arts, characterKey)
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
    return memberProblem(
      characterKey,
      damageNode(nodes, timeScaleOf(weapons)),
      nodes.constraints
    )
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
    formulasIn,
    formulasPlayed,
    keepsSetRules,
    mainStatAssumptionLevel,
    mayUse,
    members,
    minimumsWith,
    optConfigs,
    order,
    playedIn,
    playedWith,
    playKeyIn,
    poolOf,
    problemIn,
    requirementsFor,
    setsIn,
    settledIn,
    shownIn,
    solve,
    start,
    statFilters,
    state,
    samplesIn,
    statsRead,
    teamLocations,
    timeIn,
    useContext,
    useSets,
    weaponsIn,
    worn,
  }
}

export type TeamSetup = NonNullable<ReturnType<typeof createTeamSetup>>

export type Problem = NonNullable<ReturnType<TeamSetup['problemIn']>>
