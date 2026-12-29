import { teamOptArtValues } from './evaluate'
import { likelyPool } from './prefilter'
import type { SearchedBuilds, SearchProblem, SeedBuild } from './searchProblem'
import { setRuleOf } from './setRules'
import type { TeamOptSolveInput } from './solveTypes'

type SearchedInput = Pick<
  TeamOptSolveInput,
  'arts' | 'exclusion' | 'mainStatAssumptionLevel'
>

export const searchedBuildsOf = ({
  arts,
  exclusion,
  mainStatAssumptionLevel,
}: SearchedInput): SearchedBuilds => ({
  arts,
  values: (art) => teamOptArtValues(art, mainStatAssumptionLevel),
  rules: (setKeys) => setRuleOf(setKeys, exclusion),
})

/** A member's search as the fast search and the pre-filter read it, without its floors */
export const searchProblemOf = (
  input: SearchedInput & Pick<TeamOptSolveInput, 'objective' | 'constraints'>
): SearchProblem => ({
  ...searchedBuildsOf(input),
  objective: input.objective,
  constraints: input.constraints.filter((c) => c.value !== input.objective),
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
