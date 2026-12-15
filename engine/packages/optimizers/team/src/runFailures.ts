import { notEmpty } from '@genshin-optimizer/common/util'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
  MainStatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  artSlotMainKeys,
} from '@genshin-optimizer/gi/consts'
import { evaluateNodes } from './evaluate'
import type { OptimizeTeamRequest } from './solve'
import type {
  TeamOptEmptySlot,
  TeamOptShortfall,
  TeamOptSolveInput,
} from './solveTypes'
import { TeamOptCancelled } from './solveTypes'
import type { TeamSetup } from './teamSetup'
import type { TeamState } from './teamState'
import { MIN_GAIN, teamOptPool } from './teamState'

/** Why a run has no result: the slots its members cannot fill, the minimums their set rules leave out of reach */
export function createRunFailures(
  setup: TeamSetup,
  {
    database,
    isCancelled,
    teamOpt,
  }: {
    database: OptimizeTeamRequest['database']
    isCancelled: NonNullable<OptimizeTeamRequest['isCancelled']>
    teamOpt: OptimizeTeamRequest['teamOpt']
  }
) {
  const {
    allArts,
    mainStatAssumptionLevel,
    members,
    optConfigs,
    order,
    problemIn,
    solve,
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
      const mainStats = optConfig.mainStatKeys as Partial<
        Record<ArtifactSlotKey, MainStatKey[]>
      >
      slots[characterKey] = empty.map((slotKey) => {
        const mainStatKeys = mainStats[slotKey]
        const fits = pool.filter((a) => a.slotKey === slotKey)
        const limited =
          !!mainStatKeys?.length &&
          mainStatKeys.length < artSlotMainKeys[slotKey].length
        return {
          slotKey,
          ...(limited ? { mainStatKeys: [...mainStatKeys] } : {}),
          levelLow: teamOpt.levelLow,
          levelHigh: teamOpt.levelHigh,
          ...(fits.length && fits.every((a) => held.has(a.id))
            ? { held: true as const }
            : {}),
        }
      })
    }
    return slots
  }

  /**
   * Of `outside` (members left outside their set rules in `s`), those whose minimums no build within
   * their set rules meets, among the pieces they may use but the kept members': each minimum such a
   * build misses, at the most one reaches (the others aside; when each is in reach alone but not all
   * at once, the ones the best build within them misses), under the member whose minimum it is (a
   * teammate's its build moves, as a share of its stats). Not a member some build within its set
   * rules meets its minimums with (the others hold those pieces), nor one whose sets no build keeps
   * to at all: its set rules are what stops it.
   */
  const setRuleShortfalls = async (
    s: TeamState,
    outside: readonly TeamOptMember[]
  ) => {
    const shortfalls: Partial<Record<CharacterKey, TeamOptShortfall[]>> = {}
    const search = async (input: TeamOptSolveInput) => {
      if (isCancelled()) throw new TeamOptCancelled()
      const found = await solve(input)
      if (isCancelled()) throw new TeamOptCancelled()
      return found
    }
    for (const member of outside) {
      const { characterKey } = member
      const optConfig = optConfigs[characterKey]
      const problem = optConfig && problemIn(s, characterKey)
      if (!optConfig || !problem?.constraints.length) continue
      const input: TeamOptSolveInput = {
        characterKey,
        arts: teamOptPool(
          allArts,
          member,
          optConfig,
          teamOpt,
          teamLocations,
          heldIn(s, member, false)
        ),
        objective: problem.objective,
        constraints: problem.constraints,
        exclusion: optConfig.artSetExclusion,
        mainStatAssumptionLevel,
      }
      if (await search(input)) continue
      const best = await search({ ...input, constraints: [] })
      if (!best) continue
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

  return { emptySlots, setRuleShortfalls }
}
