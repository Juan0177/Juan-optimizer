import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import type { KqmOption, KqmRanking, KqmResult, KqmRunArgs } from './kqmTypes'

/** The best weapons, and the best sets, each member of a quick run chooses from */
const FEW = 4

/** What makes a run a quick one: little to choose from, no rankings, and builds it knows already */
export type KqmQuickRun = Pick<
  KqmRunArgs,
  'atLeast' | 'spaceLimits' | 'skipRankings'
>

const bestFirst = (options: readonly KqmOption[]) =>
  options
    .filter(({ compare }) => !compare)
    .sort((a, b) => +a.unmet - +b.unmet || b.total - a.total)

const setKeys = (options: readonly KqmOption[], isFour: boolean) =>
  options
    .filter(({ sets }) => Object.values(sets).includes(4) === isFour)
    .slice(0, FEW)
    .flatMap(({ sets }) => Object.keys(sets) as ArtifactSetKey[])

/**
 * A quick run for another rotation than a result's: it chooses from the few weapons and sets that
 * result's rankings have first, and ends with its builds or with better ones. It finds about what a
 * full run does in a fraction of the time, but no rankings: the next one chooses from what this one
 * did (`before`).
 */
export function kqmQuickRun(
  { builds, rankings }: Pick<KqmResult, 'builds' | 'rankings'>,
  before?: KqmQuickRun
): KqmQuickRun | undefined {
  const ranked = Object.entries(rankings) as [CharacterKey, KqmRanking][]
  if (!ranked.length) return before && { ...before, atLeast: builds }
  return {
    atLeast: builds,
    skipRankings: true,
    spaceLimits: Object.fromEntries(
      ranked.map(([key, ranking]) => {
        const sets = bestFirst(ranking.sets)
        return [
          key,
          {
            weapons: bestFirst(ranking.weapons)
              .slice(0, FEW)
              .map(({ weapon }) => weapon),
            four: setKeys(sets, true),
            two: setKeys(sets, false),
            keepTeamSets: true,
          },
        ]
      })
    ),
  }
}
