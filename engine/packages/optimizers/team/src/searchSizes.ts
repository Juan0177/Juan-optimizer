/**
 * Where a member's best build is not proven, every build is tried up to this many: the GPU does a
 * few billion a second (fewer next to the page's own work: `_BG`), the CPU ~2 million of a team's
 * formula. Above that the fast search looks carefully instead, and a search for several builds
 * takes only the pieces likely to matter.
 */
export const SWEPT_BUILDS = 5e9

export const SWEPT_BUILDS_BG = 5e8

export const SWEPT_BUILDS_CPU = 1e8

/** Team Optimize's searches go to the GPU from this many builds (`GOSolver`'s `gpuMinTotal`) */
export const TEAM_GPU_MIN_TOTAL = 2_000_000
