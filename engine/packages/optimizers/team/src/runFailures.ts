import { notEmpty } from '@genshin-optimizer/common/util'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { evaluateNodes } from './evaluate'
import type { OptimizeTeamRequest } from './solve'
import type { TeamOptShortfall, TeamOptSolveInput } from './solveTypes'
import { TeamOptCancelled } from './solveTypes'
import type { TeamSetup } from './teamSetup'
import type { TeamState } from './teamState'
import { MIN_GAIN, teamOptPool } from './teamState'

/** Why a run has no result: the minimums its members' set rules leave out of reach */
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
  /** The pieces in `s` of the members other than `member`: the kept ones' only, unless `all` */
  const heldIn = (s: TeamState, member: TeamOptMember, all: boolean) =>
    new Set<string>(
      members
        .filter((m) => m !== member && (all || !order.includes(m)))
        .flatMap((m) => Object.values(s.builds[m.characterKey] ?? {}))
        .filter(notEmpty)
    )

  /**
   * Of `outside` (members left outside their set rules in `s`), those whose minimums no build within
   * their set rules meets, among the pieces they may use but the kept members': each minimum such a
   * build misses, at the most one reaches (the others aside; when each is in reach alone but not all
   * at once, the ones the best build within them misses). Not a member some build within its set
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
      const missed: TeamOptShortfall[] = []
      for (const { value, min, path } of problem.constraints) {
        const most = await search({
          ...input,
          objective: value,
          constraints: [],
        })
        if (most && most.value < min - Math.abs(min) * MIN_GAIN)
          missed.push({ path, min, value: most.value })
      }
      if (!missed.length) {
        const values = evaluateNodes(
          problem.constraints.map(({ value }) => value),
          best.artifactIds.map((id) => database.arts.get(id)).filter(notEmpty),
          mainStatAssumptionLevel
        )
        problem.constraints.forEach(({ min, path }, j) => {
          if (values[j] < min) missed.push({ path, min, value: values[j] })
        })
      }
      if (missed.length) shortfalls[characterKey] = missed
    }
    return shortfalls
  }

  return { setRuleShortfalls }
}
