import { teamOptArtValues } from './evaluate'
import { fastSearch } from './fastSearch'
import { quickPool } from './prefilter'
import type { SearchProblem } from './searchProblem'
import { GPU_SEED_FROM_BUILDS, TEAM_GPU_MIN_TOTAL } from './searchSizes'
import { meetsSetRules } from './setRules'
import type { TeamOptSolveInput } from './solveTypes'

/** A member's search as the fast search and the pre-filter read it, without its floors */
export const searchProblemOf = (
  input: Pick<
    TeamOptSolveInput,
    | 'arts'
    | 'objective'
    | 'constraints'
    | 'exclusion'
    | 'mainStatAssumptionLevel'
  >
): SearchProblem => ({
  arts: input.arts,
  objective: input.objective,
  constraints: input.constraints.filter((c) => c.value !== input.objective),
  values: (art) => teamOptArtValues(art, input.mainStatAssumptionLevel),
  allowed: Object.values(input.exclusion).some((rule) => rule?.length)
    ? (arts) => meetsSetRules(arts, input.exclusion)
    : undefined,
})

/** `input` with each slot narrowed to the artifacts that can matter (`quickPool`) */
export const narrowed = async (
  input: TeamOptSolveInput
): Promise<TeamOptSolveInput> => ({
  ...input,
  arts: await quickPool(searchProblemOf(input)),
})

/**
 * An exact search `above` a good build found fast (`seed`), when that one meets every requirement
 * and beats `floor`: a good floor prunes most of a very large GPU search, and a small one's branch
 * and bound
 */
export async function seeded(
  input: TeamOptSolveInput,
  floor: number,
  gpuSpace: number
): Promise<{
  above: TeamOptSolveInput
  seed?: { value: number; artifactIds: string[] }
}> {
  if (
    input.background ||
    (gpuSpace >= TEAM_GPU_MIN_TOTAL && gpuSpace < GPU_SEED_FROM_BUILDS)
  )
    return { above: input }
  const problem = searchProblemOf(input)
  const seed = await fastSearch(problem, floor)
  if (!seed?.feasible || !(seed.value >= floor)) return { above: input }
  const { value, arts } = seed
  return {
    above: {
      ...input,
      constraints: [
        ...problem.constraints,
        {
          value: input.objective,
          min: Math.max(floor, value - Math.abs(value) * 1e-9),
        },
      ],
    },
    seed: { value, artifactIds: arts.map((a) => a.id) },
  }
}
