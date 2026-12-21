import { teamOptArtValues } from './evaluate'
import type { PrefilterProblem } from './prefilter'
import { fastSeedBuild, quickPool, seedBuild } from './prefilter'
import { GPU_SEED_FROM_BUILDS, TEAM_GPU_MIN_TOTAL } from './searchSizes'
import { meetsSetRules } from './setRules'
import type { TeamOptSolveInput } from './solveTypes'

/**
 * The search `solveRaw` is given: Quick narrows each slot to the artifacts that can matter
 * (`quickPool`); both start above a good build found fast, when it meets every requirement and
 * beats `floor` (a floor cuts the next best builds: only for a top 1)
 */
export async function prepareSolve(
  input: TeamOptSolveInput,
  floor: number,
  narrow: boolean,
  gpuSpace: number
) {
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
        seed:
          input.background || (input.topN ?? 1) > 1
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
            ...problem.constraints,
            {
              value: input.objective,
              min: Math.max(
                floor,
                seeded.value - Math.abs(seeded.value) * 1e-9
              ),
            },
          ]
        : input.constraints,
    },
    seed: seeded,
    refine,
  }
}
