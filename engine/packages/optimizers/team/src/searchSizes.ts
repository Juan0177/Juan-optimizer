/**
 * Quick narrows a member's search for several builds only above this many: smaller ones are fast
 * as they are on the GPU (a few billion builds a second), slow on the CPU (a team's formula: ~2
 * million)
 */
export const QUICK_FROM_BUILDS = 5e9

export const QUICK_FROM_BUILDS_BG = 5e8

export const QUICK_FROM_BUILDS_CPU = 1e8

/** Team Optimize's searches go to the GPU from this many builds (`GOSolver`'s `gpuMinTotal`) */
export const TEAM_GPU_MIN_TOTAL = 2_000_000

/**
 * On huge GPU searches (e.g. Full search with 200M-20B+ builds), a fast search first gives a tight
 * floor near the optimum: this lets GPU prefix pruning skip >90% of prefixes and prevents Pass 0
 * candidate overflows that trigger a full Pass 1 sweep.
 */
export const GPU_SEED_FROM_BUILDS = 2e8

/**
 * With at least this many builds (`fromBuildsCpu`: without a GPU), a member's searches are drafted
 * first (`fastSearch`, about 10 ms each) and the team settled on them. The searches that confirm it
 * start from there: careful fast ones in Quick, exact ones in Full. A draft looks this share below
 * what it must beat too (`within`): those then know what comes close.
 */
export const teamOptDrafts = {
  fromBuilds: TEAM_GPU_MIN_TOTAL,
  fromBuildsCpu: 1e5,
  within: 0.01,
}
