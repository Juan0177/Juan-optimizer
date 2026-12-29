import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { yieldTask } from '@genshin-optimizer/gi/solver'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import type { SearchFormulas } from './searchFormulas'
import type { SetRules } from './setRules'

/** The builds one member may have */
export interface SearchedBuilds {
  arts: readonly ICachedArtifact[]
  /** An artifact's stats as the solver sees them */
  values: (art: ICachedArtifact) => Readonly<Record<string, number>>
  /** The member's set rules */
  rules?: SetRules
  /** The sets each build wears: 4 pieces of one, or 2 of each of two (absent: any) */
  sets?: readonly string[]
  /** One of them: only the builds around it are looked at, those with its set bonuses */
  around?: readonly ICachedArtifact[]
}

/** One member's search, as the fast search and the pre-filter read it */
export interface SearchProblem extends SearchedBuilds {
  objective: OptNode
  /** The requirements a build must meet (not floors on the objective) */
  constraints: readonly { value: OptNode; min: number }[]
}

/** The same with its formulas made already */
export interface PreparedProblem extends SearchedBuilds {
  formulas: SearchFormulas
}

/** A build found fast: one artifact per slot that has any */
export interface SeedBuild {
  arts: ICachedArtifact[]
  value: number
  /** Meets every requirement and the set rules */
  feasible: boolean
}

/** A build found fast as a solver's answer */
export const answerOf = ({ arts, value }: SeedBuild) => ({
  value,
  artifactIds: arts.map((art) => art.id),
})

export interface Scored {
  value: number
  /** How far the build is from its requirements and set rules (0: meets them) */
  miss: number
}

/** What a build outside the set rules misses by: more than any requirement */
export const OUTSIDE_RULES = 1000

export const better = (a: Scored, b: Scored) =>
  a.miss < b.miss - 1e-12 || (a.miss <= b.miss + 1e-12 && a.value > b.value)

/** How far `reached` (a requirement's value) is from `min` */
export const missOf = (reached: number, min: number) =>
  reached >= min
    ? 0
    : // (a value that is no number reaches nothing of it)
      Number.isNaN(reached)
      ? 1
      : (min - reached) / Math.max(Math.abs(min), 1)

/** The page thread is given back after this long (ms) */
const SLICE_MS = 12

/** Gives the page thread back once a slice of work has run (workers are already off-thread). */
export function pacer() {
  if (typeof document === 'undefined') return () => Promise.resolve()
  let since = performance.now()
  return async () => {
    if (performance.now() - since < SLICE_MS) return
    await yieldTask()
    since = performance.now()
  }
}
export type Pace = ReturnType<typeof pacer>
