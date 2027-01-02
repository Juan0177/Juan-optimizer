/**
 * Every weapon and artifact set for each member of the known teams (seo-rankings.json), of which
 * seo-teams.json has the best ones. tools/seo-builds/teams.mjs writes both.
 */
import type { RankedSet, RankedWeapon } from './facts'

export interface Ranking {
  weapons: RankedWeapon[]
  sets: RankedSet[]
}
/** By team (`teamId`), then by member */
export type Rankings = Record<string, Record<string, Ranking>>

export const teamId = (members: readonly string[]) =>
  [...members].sort().join('/')

/** With each name once: a row says where in these lists its names are */
export interface RankingsFile {
  weapons: [name: string, rarity: number, from: string][]
  sets: string[]
  mainStats: string[]
  teams: Record<
    string,
    Record<
      string,
      {
        /** [weapon, refinement, percent of the best, sets, 1 where it leaves them short of Energy] */
        weapons: number[][]
        /** [sets, main stats, percent of the best, 1 where it leaves them short of Energy] */
        sets: number[][]
      }
    >
  >
}

const flag = ({ missesEnergyNeeds }: { missesEnergyNeeds?: boolean }) =>
  missesEnergyNeeds ? [1] : []
const flagged = (is?: number) => (is ? { missesEnergyNeeds: true } : {})

export function packRankings(rankings: Rankings): RankingsFile {
  const all = Object.values(rankings).flatMap(Object.values<Ranking>)
  const weapons = new Map(
    all
      .flatMap((each) => each.weapons)
      .map(({ weapon, rarity, from }) => [weapon, [rarity, from]] as const)
      .sort()
  )
  const sorted = (names: string[]) => [...new Set(names)].sort()
  const sets = sorted(
    all.flatMap((each) => [...each.weapons, ...each.sets]).map((g) => g.sets)
  )
  const mainStats = sorted(
    all.flatMap((each) => each.sets.map((each) => each.mainStats))
  )
  const placesIn = (names: readonly string[]) =>
    new Map(names.map((name, i) => [name, i]))
  const weaponAt = placesIn([...weapons.keys()])
  const setsAt = placesIn(sets)
  const mainStatsAt = placesIn(mainStats)
  return {
    weapons: [...weapons].map(([name, [rarity, from]]) => [name, rarity, from]),
    sets,
    mainStats,
    teams: Object.fromEntries(
      Object.entries(rankings).map(([id, members]) => [
        id,
        Object.fromEntries(
          Object.entries(members).map(([name, ranking]) => [
            name,
            {
              weapons: ranking.weapons.map((each) => [
                weaponAt.get(each.weapon)!,
                each.refinement,
                each.percentOfBest,
                setsAt.get(each.sets)!,
                ...flag(each),
              ]),
              sets: ranking.sets.map((each) => [
                setsAt.get(each.sets)!,
                mainStatsAt.get(each.mainStats)!,
                each.percentOfBest,
                ...flag(each),
              ]),
            },
          ])
        ),
      ])
    ),
  }
}

export const unpackRankings = (file: RankingsFile): Rankings =>
  Object.fromEntries(
    Object.entries(file.teams).map(([id, members]) => [
      id,
      Object.fromEntries(
        Object.entries(members).map(([name, { weapons, sets }]) => [
          name,
          {
            weapons: weapons.map(([at, refinement, percent, worn, is], i) => {
              const [weapon, rarity, from] = file.weapons[at]
              return {
                rank: i + 1,
                weapon,
                refinement,
                rarity,
                from,
                sets: file.sets[worn],
                percentOfBest: percent,
                ...flagged(is),
              }
            }),
            sets: sets.map(([at, mains, percent, is]) => ({
              sets: file.sets[at],
              mainStats: file.mainStats[mains],
              percentOfBest: percent,
              ...flagged(is),
            })),
          },
        ])
      ),
    ])
  )
