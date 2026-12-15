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
 * A floored single winner can skip bucket reduction and read the candidate count directly.
 */

import { WORKGROUP } from './gpuShader.js'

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
 * Builds per timing batch (each invocation loops over the innermost slot). The pacing loop
 * chooses how many batches fit in a slice based on the last measured GPU time.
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

/** Compute each range as its slice is submitted, without keeping a list for the sweep. */
export function gpuDispatchPlan(
  outer: number,
  inner: number,
  batchBuilds: number
) {
  const perBatch = Math.max(
    WORKGROUP,
    Math.min(
      MAX_INVOCATIONS,
      Math.floor(batchBuilds / inner / WORKGROUP) * WORKGROUP
    )
  )
  return {
    batches: Math.ceil(outer / perBatch),
    submit(
      first: number,
      end: number,
      send: (start: number, count: number, wx: number, wy: number) => void
    ) {
      for (let i = first; i < end; i++) {
        const start = i * perBatch
        const count = Math.min(perBatch, outer - start)
        const groups = Math.ceil(count / WORKGROUP)
        // For 65,536 groups, dispatch two rows of 32,768, avoiding an almost empty second row.
        const wy = Math.ceil(groups / 65535)
        send(start, count, Math.ceil(groups / wy), wy)
      }
    },
  }
}
