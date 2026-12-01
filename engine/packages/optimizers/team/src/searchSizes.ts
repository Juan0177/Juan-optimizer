/**
 * Quick narrows a member's search only above this many builds: smaller ones are fast as they
 * are on the GPU (a few billion builds a second), slow on the CPU (a team's formula: ~2 million)
 */
export const QUICK_FROM_BUILDS = 5e9

export const QUICK_FROM_BUILDS_BG = 5e8

export const QUICK_FROM_BUILDS_CPU = 1e8

/** Team Optimize's searches go to the GPU from this many builds (`GOSolver`'s `gpuMinTotal`) */
export const TEAM_GPU_MIN_TOTAL = 2_000_000

/**
 * On huge GPU searches (e.g. Full search with 200M-20B+ builds), run a ~5-15 ms greedy climb
 * (`seedBuild`) first to establish a tight floor near the optimum: this lets GPU prefix pruning
 * skip >90% of prefixes and prevents Pass 0 candidate overflows that trigger a full Pass 1 sweep.
 */
export const GPU_SEED_FROM_BUILDS = 2e8

export const teamOptScreen = { fromBuilds: 1e8, fromBuildsCpu: 1e5 }
