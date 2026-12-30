import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { fastSearch } from './fastSearch'
import type { SearchProblem, SeedBuild } from './searchProblem'

type Worn = readonly Pick<ICachedArtifact, 'setKey'>[]

/** The sets a build has a bonus of: 2 pieces or more, at 2 or 4 */
const bonusesOf = (arts: Worn) => {
  const counts = new Map<string, number>()
  for (const { setKey } of arts)
    counts.set(setKey, (counts.get(setKey) ?? 0) + 1)
  return [...counts]
    .filter(([, n]) => n >= 2)
    .map(([setKey, n]) => `${setKey}${n >= 4 ? 4 : 2}`)
    .sort()
    .join()
}

/** Whether a build has the same set bonuses as `arts` */
export function wearsSetsOf(arts: Worn) {
  const own = bonusesOf(arts)
  return (build: Worn) => bonusesOf(build) === own
}

/**
 * The best `count` builds of `problem` with the set bonuses of `from`, which its set rules hold them
 * to, the best first: near enough, not a proof (`fastSearch`). A build with an empty slot has none.
 */
export async function nextBuilds(
  problem: SearchProblem,
  from: readonly ICachedArtifact[],
  count: number
): Promise<SeedBuild[]> {
  if (count < 1 || from.length < allArtifactSlotKeys.length) return []
  const known = new Set(problem.arts.map((art) => art.id))
  const arts = [...problem.arts, ...from.filter((art) => !known.has(art.id))]
  const around = (build: readonly ICachedArtifact[]) =>
    fastSearch({ ...problem, arts, around: build }, undefined, true, count)
  let found = await around(from)
  if (!found) {
    // (`from` misses a requirement: around the best one that doesn't)
    const best = await fastSearch({ ...problem, arts }, undefined, true)
    if (!best?.feasible) return []
    found = await around(best.arts)
  }
  // (builds worth the same: in the same order whichever one the search starts from)
  const worth = (value: number) => Number(value.toPrecision(10))
  const idsOf = ({ arts }: SeedBuild) => arts.map((a) => a.id).join()
  return (found?.others ?? []).sort(
    (a, b) => worth(b.value) - worth(a.value) || (idsOf(a) < idsOf(b) ? -1 : 1)
  )
}
