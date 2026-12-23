import { teamOptArtValues } from './evaluate'
import { likelyPool } from './prefilter'
import type { SearchProblem, SeedBuild } from './searchProblem'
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

/** `input` with each slot narrowed to the artifacts that can matter (`likelyPool`) */
export const narrowed = async (
  input: TeamOptSolveInput
): Promise<TeamOptSolveInput> => ({
  ...input,
  arts: await likelyPool(searchProblemOf(input)),
})

/** An exact search `above` a good build found fast: a good floor prunes most of it */
export const aboveSeed = (
  input: TeamOptSolveInput,
  floor: number,
  { value }: SeedBuild
): TeamOptSolveInput => ({
  ...input,
  constraints: [
    ...input.constraints.filter((c) => c.value !== input.objective),
    {
      value: input.objective,
      min: Math.max(floor, value - Math.abs(value) * 1e-9),
    },
  ],
})
