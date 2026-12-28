import { notEmpty } from '@genshin-optimizer/common/util'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { teamOptWeaponCandidates } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
  MainStatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  artSlotMainKeys,
} from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact, ICachedWeapon } from '@genshin-optimizer/gi/db'
import { evaluateNodes } from './evaluate'
import type { PoolOwners, TeamOptPoolCauses } from './poolCauses'
import {
  leftOut,
  poolWaysOut,
  poolWith,
  slotsMissing,
  withPoolChange,
} from './poolCauses'
import { allowedSetCounts, setRulesReachable } from './setRules'
import type { OptimizeTeamRequest } from './solve'
import type {
  TeamOptEmptySlot,
  TeamOptEvaluation,
  TeamOptShortfall,
  TeamOptSolveInput,
} from './solveTypes'
import {
  TeamOptCancelled,
  TeamOptRequirementsUnmet,
  TeamOptSetRulesUnmet,
  TeamOptSlotsUnfilled,
} from './solveTypes'
import type { TeamSetup } from './teamSetup'
import type { TeamState } from './teamState'
import { MIN_GAIN, teamOptPool } from './teamState'
import type { createTeamSteps } from './teamSteps'

type Shortfalls = Partial<Record<CharacterKey, TeamOptShortfall[]>>

/**
 * Why a run has no result: the slots its members cannot fill, the set rules none of their pieces
 * keep, the minimums they cannot reach. Each says which artifacts the run's settings leave out, and
 * which change of them lets it go on.
 */
export function createRunFailures(
  setup: TeamSetup,
  {
    ceilingsIn,
    minimumsIn,
    outsideSetRules,
  }: Pick<
    ReturnType<typeof createTeamSteps>,
    'ceilingsIn' | 'minimumsIn' | 'outsideSetRules'
  >,
  {
    database,
    isCancelled,
    maxRounds,
    teamOpt,
  }: {
    database: OptimizeTeamRequest['database']
    isCancelled: NonNullable<OptimizeTeamRequest['isCancelled']>
    /** None: given builds are ranked, and may leave slots empty or break set rules */
    maxRounds: number
    teamOpt: OptimizeTeamRequest['teamOpt']
  }
) {
  const {
    allArts,
    before,
    mainStatAssumptionLevel,
    members,
    optConfigs,
    order,
    problemIn,
    solve,
    start,
    teamLocations,
  } = setup
  const inInventory = new Set<ArtifactSlotKey>(allArts.map((a) => a.slotKey))
  /** The pieces in `s` of the members other than `member`: the kept ones' only, unless `all` */
  const heldIn = (s: TeamState, member: TeamOptMember, all: boolean) =>
    new Set<string>(
      members
        .filter((m) => m !== member && (all || !order.includes(m)))
        .flatMap((m) => Object.values(s.builds[m.characterKey] ?? {}))
        .filter(notEmpty)
    )

  /** A slot a member has no piece for, with what its settings take there */
  const emptySlot = (
    { characterKey }: TeamOptMember,
    slotKey: ArtifactSlotKey
  ): TeamOptEmptySlot => {
    const mainStatKeys = (
      optConfigs[characterKey]?.mainStatKeys as
        | Partial<Record<ArtifactSlotKey, MainStatKey[]>>
        | undefined
    )?.[slotKey]
    const limited =
      !!mainStatKeys?.length &&
      mainStatKeys.length < artSlotMainKeys[slotKey].length
    return {
      slotKey,
      ...(limited ? { mainStatKeys: [...mainStatKeys] } : {}),
      levelLow: teamOpt.levelLow,
      levelHigh: teamOpt.levelHigh,
    }
  }

  /**
   * The slots of the optimized members that no piece fills, though the inventory has pieces of
   * them (one it has none of stays empty: there is nothing to wear). Before the search (`after`
   * false), the slots none of the pieces a member may use fills, apart from the kept members'; after
   * it, the slots its build in `s` leaves empty.
   */
  const emptySlots = (s: TeamState, after: boolean) => {
    const slots: Partial<Record<CharacterKey, TeamOptEmptySlot[]>> = {}
    for (const member of order) {
      const { characterKey } = member
      const optConfig = optConfigs[characterKey]
      if (!optConfig) continue
      const pool = teamOptPool(
        allArts,
        member,
        optConfig,
        teamOpt,
        teamLocations,
        new Set()
      )
      const held = heldIn(s, member, after)
      const empty = allArtifactSlotKeys.filter(
        (slotKey) =>
          inInventory.has(slotKey) &&
          (after
            ? !s.builds[characterKey]?.[slotKey]
            : !pool.some((a) => a.slotKey === slotKey && !held.has(a.id)))
      )
      if (!empty.length) continue
      slots[characterKey] = empty.map((slotKey) => {
        const fits = pool.filter((a) => a.slotKey === slotKey)
        return {
          ...emptySlot(member, slotKey),
          ...(fits.length && fits.every((a) => held.has(a.id))
            ? { held: true as const }
            : {}),
        }
      })
    }
    return slots
  }

  /** A member's minimums with each weapon it may take (its own alone: `weapon` is absent) */
  const minimumsByWeapon = (
    s: TeamState,
    member: TeamOptMember
  ): {
    weapon?: ICachedWeapon
    minimums: ReturnType<typeof minimumsIn>
  }[] => {
    const { characterKey, weaponId } = member
    const weapons = teamOpt.optimizeWeapons
      ? teamOptWeaponCandidates(
          database,
          member,
          s.weaponIds[characterKey] ?? weaponId,
          teamOpt,
          teamLocations,
          new Set()
        )
      : []
    return weapons.length
      ? weapons.map((weapon) => ({
          weapon,
          minimums: minimumsIn(s, characterKey, weapon),
        }))
      : [{ minimums: minimumsIn(s, characterKey) }]
  }
  /** Of those weapons, the one its minimums come closest to being met with, in `arts` */
  const nearestWeapon = (
    s: TeamState,
    member: TeamOptMember,
    arts: readonly ICachedArtifact[]
  ) => {
    if (!teamOpt.optimizeWeapons) return undefined
    let nearest: { weapon?: ICachedWeapon; by: number } | undefined
    for (const { weapon, minimums } of minimumsByWeapon(s, member)) {
      const { most } = ceilingsIn(minimums, arts)
      const by = Math.min(...minimums.map(({ min }, j) => most[j] / min))
      if (!nearest || by > nearest.by) nearest = { weapon, by }
    }
    return nearest?.weapon
  }

  /**
   * Of `who` (members left outside their set rules or below their minimums in `s`), those whose
   * minimums no build within their set rules meets, among the pieces they may use but the kept
   * members' (`beside`: but every other member's): each minimum such a build misses, at the most one
   * reaches (the others aside; when each is in reach alone but not all at once, the ones the best
   * build within them misses), under the member whose minimum it is (a teammate's its build moves, as
   * a share of its stats). Not a member some build within its set rules meets its minimums with (the
   * others hold those pieces), nor one whose sets no build keeps to at all: its set rules are what
   * stops it.
   */
  const setRuleShortfalls = async (
    s: TeamState,
    who: readonly TeamOptMember[],
    beside = false
  ) => {
    const shortfalls: Shortfalls = {}
    const search = async (input: TeamOptSolveInput) => {
      if (isCancelled()) throw new TeamOptCancelled()
      const found = await solve(input)
      if (isCancelled()) throw new TeamOptCancelled()
      return found
    }
    for (const member of who) {
      const { characterKey } = member
      const optConfig = optConfigs[characterKey]
      if (!optConfig) continue
      const arts = teamOptPool(
        allArts,
        member,
        optConfig,
        teamOpt,
        teamLocations,
        heldIn(s, member, beside)
      )
      const problem = problemIn(s, characterKey, nearestWeapon(s, member, arts))
      if (!problem?.constraints.length) continue
      const input: TeamOptSolveInput = {
        characterKey,
        arts,
        objective: problem.objective,
        constraints: problem.constraints,
        exclusion: optConfig.artSetExclusion,
        mainStatAssumptionLevel,
      }
      if (await search(input)) continue
      const missed: [CharacterKey, TeamOptShortfall][] = []
      for (const {
        characterKey: of,
        value,
        min,
        path,
      } of problem.constraints) {
        const most = await search({
          ...input,
          objective: value,
          constraints: [],
        })
        if (most && most.value < min - Math.abs(min) * MIN_GAIN)
          missed.push([of, { path, min, value: most.value }])
      }
      if (!missed.length) {
        const best = await search({ ...input, constraints: [] })
        if (!best) continue
        const values = evaluateNodes(
          problem.constraints.map(({ value }) => value),
          best.artifactIds.map((id) => database.arts.get(id)).filter(notEmpty),
          mainStatAssumptionLevel
        )
        problem.constraints.forEach(({ characterKey: of, min, path }, j) => {
          if (values[j] < min)
            missed.push([of, { path, min, value: values[j] }])
        })
      }
      for (const [of, shortfall] of missed)
        (shortfalls[of] ??= []).push(shortfall)
    }
    return shortfalls
  }

  const owners = (
    who: readonly TeamOptMember[] = order,
    held?: ReadonlySet<string>
  ): PoolOwners => ({
    arts: allArts,
    members: who,
    optConfigs,
    teamLocations,
    worn: start.builds,
    held:
      held ??
      new Set(
        members
          .filter((m) => !order.includes(m))
          .flatMap((m) => Object.values(start.builds[m.characterKey] ?? {}))
          .filter(notEmpty)
      ),
  })

  const noSlots = (
    slots: Partial<Record<CharacterKey, TeamOptEmptySlot[]>>
  ) => {
    const team = owners()
    const isEmpty = ({ characterKey }: TeamOptMember, slotKey: string) =>
      !!slots[characterKey]?.some((s) => s.slotKey === slotKey)
    const short = slotsMissing(team, teamOpt)
    const crowded = short.filter(({ members: m, pieces }) => pieces < m)
    const waysOut = poolWaysOut(
      teamOpt,
      (changed) => !slotsMissing(team, changed).length
    )
    const still = waysOut.length
      ? []
      : slotsMissing(
          team,
          withPoolChange(teamOpt, { everyone: true, levelLow: 0 })
        )
    return new TeamOptSlotsUnfilled(slots, {
      ...leftOut(team, teamOpt, (member, art) => isEmpty(member, art.slotKey)),
      waysOut,
      ...(crowded.length && {
        crowded: crowded.map(({ slotKey, pieces, members: m }) => ({
          slotKey,
          pieces,
          members: m,
        })),
      }),
      ...(still.length && {
        missing: Object.fromEntries(
          still.map(({ slotKey, left }) => [slotKey, left.length])
        ),
      }),
    })
  }

  /** `who` keep to their set rules with the pieces not `held`, if the run takes enough */
  const setRulesPool = (
    who: readonly TeamOptMember[],
    held?: ReadonlySet<string>
  ): TeamOptPoolCauses => {
    const team = owners(who, held)
    const exclusion = (m: TeamOptMember) =>
      optConfigs[m.characterKey]?.artSetExclusion
    return {
      ...leftOut(team, teamOpt, (member, { setKey }) =>
        allowedSetCounts(exclusion(member) ?? {}, setKey).some((n) => n > 1)
      ),
      waysOut: poolWaysOut(teamOpt, (changed) =>
        who.every((m) =>
          setRulesReachable(poolWith(team, m, changed), exclusion(m))
        )
      ),
    }
  }

  /**
   * What more pieces do for the minimums `shortfalls` misses: a change counts where they may then be
   * reached (every stat at its best in each slot, a weapon the member may take), not that a build does
   */
  const minimumsPool = (
    s: TeamState,
    shortfalls: Shortfalls
  ): TeamOptPoolCauses => {
    const who = order.filter((m) => shortfalls[m.characterKey]?.length)
    const team = owners(who)
    const missed = who.map((member) => {
      const paths = new Set(
        shortfalls[member.characterKey]?.map(({ path }) => path.join('.'))
      )
      return {
        member,
        size: poolWith(team, member, teamOpt).length,
        ways: minimumsByWeapon(s, member).map(({ minimums }) =>
          minimums.filter(({ path }) => path && paths.has(path.join('.')))
        ),
      }
    })
    return {
      ...leftOut(team, teamOpt, () => true),
      waysOut: poolWaysOut(teamOpt, (changed) =>
        missed.every(({ member, size, ways }) => {
          const pool = poolWith(team, member, changed)
          return (
            pool.length > size &&
            ways.some((minimums) => ceilingsIn(minimums, pool).reachable)
          )
        })
      ),
    }
  }

  /** The kept members (theorycraft builds too) below their minimums in `evaluation`, but `named` */
  const keptBelow = (
    evaluation: TeamOptEvaluation,
    named: Partial<Record<CharacterKey, unknown>> = {}
  ): Shortfalls =>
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

  /** What stops a run before any search */
  const stopBefore = {
    /**
     * A slot that the pieces the members may use (the kept members' aside) don't fill for each of
     * them: a build would leave it empty
     */
    emptySlots() {
      if (!maxRounds) return
      const slots = emptySlots(start, false)
      for (const { slotKey, left } of slotsMissing(owners(), teamOpt))
        for (const member of left) {
          const { characterKey } = member
          if (!slots[characterKey]?.some((s) => s.slotKey === slotKey))
            (slots[characterKey] ??= []).push({
              ...emptySlot(member, slotKey),
              held: true,
            })
        }
      if (Object.keys(slots).length) throw noSlots(slots)
    },
    /** Minimums out of reach of every piece the member may use */
    outOfReach(shortfalls: Shortfalls) {
      if (Object.keys(shortfalls).length)
        throw new TeamOptRequirementsUnmet(
          shortfalls,
          keptBelow(before),
          minimumsPool(start, shortfalls)
        )
    },
    /**
     * Set rules no build of the pieces a member may use keeps, all of them free (a 4-piece set
     * allowed alone, its pieces below the run's levels): no round can find one
     */
    setRules() {
      if (!maxRounds) return
      const team = owners(order, new Set())
      const unkept = order.filter(
        (m) =>
          !setRulesReachable(
            poolWith(team, m, teamOpt),
            optConfigs[m.characterKey]?.artSetExclusion
          )
      )
      if (unkept.length)
        throw new TeamOptSetRulesUnmet(
          unkept.map((m) => m.characterKey),
          keptBelow(before),
          setRulesPool(unkept, new Set())
        )
    },
  }

  /**
   * What the search left is no result with a member below its minimums: the run stops, saying how far
   * each one is (the most a build of its pieces reaches, when that falls short too; else the most one
   * of those the others leave does). So is one left in a build outside its set rules as no build
   * within them meets its minimums (or a teammate's its build moves): how far the best one within them
   * is. Either way, and when set rules stop it, the kept members below their own minimums are named
   * too. Without rounds nothing was searched: a result's team is tried on as it is, whatever was set
   * since.
   */
  const stopWithoutResult = async (s: TeamState, after: TeamOptEvaluation) => {
    if (!maxRounds) return
    const outside = outsideSetRules(s)
    const below = order.filter(
      (m) => !outside.includes(m) && after.unmet[m.characterKey]?.length
    )
    const reached = await setRuleShortfalls(s, [...outside, ...below])
    const beside = await setRuleShortfalls(
      s,
      below.filter((m) => !reached[m.characterKey]),
      true
    )
    const belowMinimums = members.filter(
      (m) =>
        reached[m.characterKey] ||
        (order.includes(m) && after.unmet[m.characterKey]?.length)
    )
    const kept = keptBelow(after, reached)
    if (belowMinimums.length) {
      const shortfalls: Shortfalls = Object.fromEntries(
        belowMinimums.map(({ characterKey: k }) => [
          k,
          reached[k] ?? beside[k] ?? after.shortfalls?.[k] ?? [],
        ])
      )
      throw new TeamOptRequirementsUnmet(
        shortfalls,
        kept,
        minimumsPool(s, shortfalls)
      )
    }
    // no team build keeps every member's set rules: no result (a partial one would break them)
    if (outside.length)
      throw new TeamOptSetRulesUnmet(
        outside.map((m) => m.characterKey),
        kept,
        // (with what the other members have)
        setRulesPool(
          outside,
          new Set(
            members
              .filter((m) => !outside.includes(m))
              .flatMap((m) => Object.values(s.builds[m.characterKey] ?? {}))
              .filter(notEmpty)
          )
        )
      )
    // nor one leaving a slot of a member empty (the pieces that fill it in the others' builds)
    const slots = emptySlots(s, true)
    if (Object.keys(slots).length) throw noSlots(slots)
  }

  return { setRuleShortfalls, stopBefore, stopWithoutResult }
}
