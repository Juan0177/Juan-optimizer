/**
 * WebGPU brute-force backend: one dense sweep of a whole search space.
 *
 * Each artifact is a short row of the stats the (preprocessed) formula reads, and a build is the
 * sum of its five rows followed by a few multiply-adds: regular work, the same for every build,
 * which is what a GPU is fast at. One compute shader is generated from the formula; each
 * invocation takes one combination of the four smaller slots and loops over the largest one.
 * Artifact-set rules (excluded sets, rainbow) are checked per build in the shader from the five
 * set indices (see `exclusion.ts`), so the GPU never needs the CPU's enumeration of the allowed
 * set combinations (millions of tiny pieces of work when sets are restricted).
 *
 * The GPU works in f32 and is only used as a filter:
 *  - pass 0: maxima (and, when plotting, per-bin maxima) give a cutoff that at least `topN`
 *    builds reach,
 *  - pass 1: every build within a small margin of that cutoff (or of its plot bin's maximum) is
 *    returned as a candidate,
 * and every candidate is re-evaluated exactly (f64, same evaluator as the CPU path) by the caller.
 * Plot bins are the GPU's own: a build is in the bin of its f32 plot value, and candidates carry
 * that bin (see `PlotStore.add`). Only builds right on a bin edge can land on the other side in
 * f64, and those land on either side on the CPU too, depending on the order of its sums (e.g. a
 * stat total of exactly 38.4 with bins 0.02 wide).
 * Dispatches are queued back to back; a run reads back three times in all, whatever its size.
 */

// WebGPU constants (lib.dom has the interfaces but not these objects)
export const BUFFER = {
  MAP_READ: 0x1,
  COPY_SRC: 0x4,
  COPY_DST: 0x8,
  UNIFORM: 0x40,
  STORAGE: 0x80,
} as const

export const MAP_READ = 0x1

/** Invocations per dispatch at most */
export const MAX_INVOCATIONS = 1 << 22

/**
 * Builds per dispatch (each invocation loops over the largest slot): a few milliseconds of GPU
 * time, so that the browser can draw the page between dispatches. Long dispatches hold the GPU,
 * and the whole tab stutters while the optimizer runs.
 */
export const DISPATCH_BUILDS = 1 << 24

export const BACKGROUND_DISPATCH_BUILDS = 1 << 23

/**
 * GPU time per slice of work while the page is visible (ms). Slices are double-buffered (two
 * queued) so the GPU stays busy during IPC completion callbacks while still leaving clean gaps
 * for the browser compositor to draw smoothly; a hidden tab runs flat out.
 */
export const SLICE_MS = 8

export const BACKGROUND_SLICE_MS = 4

export const PARAMS_BYTES = 128
