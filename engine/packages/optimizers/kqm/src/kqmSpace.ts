import { TeamOptCancelled } from '@genshin-optimizer/engine/optimizers/team'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import type {
  KqmMains,
  KqmProblem,
  KqmProblemSpec,
  KqmScore,
  KqmStandard,
} from '@genshin-optimizer/gi/solver'
import {
  betterScore,
  kqmProblem,
  yieldTask,
} from '@genshin-optimizer/gi/solver'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import {
  kqmCircletKeys,
  kqmGobletKeys,
  kqmLockedSets,
  kqmSandsKeys,
  kqmSets,
} from './kqmArtifacts'
import type { KqmBuiltProblem } from './kqmBuild'
import type { KqmWeapon } from './kqmTypes'
import { kqmWeapons } from './kqmWeapons'

/** A member's compiled problem: for searches here, and as sent to the workers */
export interface Problem extends KqmProblem {
  spec: KqmProblemSpec
  /** Each requirement's stat path */
  paths: string[][]
  /** Each requirement's member */
  members: CharacterKey[]
}

export type Score = KqmScore

export const better = betterScore

/**
 * How far `score` is ahead of `current`: requirements first, then damage (as a share of
 * `current`'s, which may be 0)
 */
export const gainOver = (score: Score, current: Score) =>
  current.deficit -
  score.deficit +
  (score.total - current.total) / (Math.abs(current.total) || 1)

let problemCount = 0

/** A built problem, compiled here and given its id (it goes to the search workers) */
export function compile(
  built: KqmBuiltProblem,
  standard: KqmStandard
): Problem {
  const { paths, members, ...rest } = built
  // (the artifact standard goes with the spec to the search workers)
  const spec: KqmProblemSpec = { id: `kqm${++problemCount}`, ...rest, standard }
  return restoreProblem({ spec, paths, members })
}

export function restoreProblem({
  spec,
  paths,
  members,
}: Pick<Problem, 'spec' | 'paths' | 'members'>): Problem {
  // (not spread: that would compile what only its searches need)
  return Object.assign(kqmProblem(spec), { spec, paths, members })
}

/** Yields to the page now and then, so a long search keeps it responsive */
export function ticker(isCancelled: () => boolean) {
  let last = performance.now()
  return async () => {
    if (isCancelled()) throw new TeamOptCancelled()
    if (performance.now() - last < 30) return
    // (not a timer: a run left in a background tab goes on at full speed; a hidden page draws
    // nothing, and its queued tasks wait long: no yield then)
    if (globalThis.document?.visibilityState === 'hidden') {
      last = performance.now()
      return
    }
    await yieldTask()
    last = performance.now()
    if (isCancelled()) throw new TeamOptCancelled()
  }
}

export interface MemberSpace {
  member: TeamOptMember
  weapons: KqmWeapon[]
  /** Sets allowed as 4 pieces */
  four: ArtifactSetKey[]
  /** Sets allowed as 2 pieces */
  two: ArtifactSetKey[]
  mains: KqmMains[]
}

/**
 * What KQM may give a member: KQM's weapons, KQM's artifact sets (its "artifact sets" chooser) and
 * every main stat KQM builds use, or those it is locked to. The member's own Optimize tab (its main stats, set exclusions and
 * stat filters) plays no part: none of it is on the KQM tab.
 */
export function memberSpace(
  member: TeamOptMember,
  kqm: TeamOptKqm
): MemberSpace {
  const { characterKey } = member
  const sets =
    kqmLockedSets(characterKey, kqm) ??
    kqmSets().filter((k) => !kqm.excludedSets?.includes(k))
  const locked = kqm.lockedMains?.[characterKey]
  const sands = locked?.sands ? [locked.sands] : kqmSandsKeys
  const goblet = locked?.goblet
    ? [locked.goblet]
    : kqmGobletKeys(getCharEle(characterKey))
  const circlet = locked?.circlet ? [locked.circlet] : kqmCircletKeys
  return {
    member,
    weapons: kqmWeapons(characterKey, kqm),
    four: sets,
    two: sets,
    // every order of the slots' main stats: a tier whose rolls do not split evenly over the pieces
    // gives them different rolls (distinctMains drops the orders that score the same)
    mains: sands.flatMap((s) =>
      goblet.flatMap((g) =>
        circlet.map((c) => ({ sands: s, goblet: g, circlet: c }))
      )
    ),
  }
}
