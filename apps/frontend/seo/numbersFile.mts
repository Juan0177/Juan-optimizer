/**
 * The known teams' numbers in one fight (settings.ts), as `apps/frontend/seo-numbers/<fight>.json`
 * has them: a line for each team, each weapon's and set's name once. tools/seo-builds writes it.
 */
import type { MemberFacts, RankedSet, RankedWeapon } from './facts'
import type { Setting } from './settings'
import type { Team, TeamMember, Teams } from './teams.mts'

/** Every weapon and artifact set for a member of a team, the best first */
export interface Ranking {
  weapons: RankedWeapon[]
  sets: RankedSet[]
}

/** How many the pages show before all are asked for */
const WEAPONS = 8
/** …and as many that are not from a limited banner, from further down where these are not among them */
const FREE_WEAPONS = 4
const SETS = 5

export const numbersFile = (setting: Setting, isBeta = false) =>
  `apps/frontend/seo-numbers/${setting}${isBeta ? '-beta' : ''}.json`

export const teamId = (members: readonly string[]) =>
  [...members].sort().join('/')

/** Where in the file's lists its names are, with what there is to say about it */
interface PackedMember extends MemberFacts {
  setsWith: string
  ranked: {
    /** [weapon, refinement, percent of the best, sets, 1 where it leaves them short of Energy] */
    weapons: number[][]
    /** [sets, main stats, percent of the best, 1 where it leaves them short of Energy] */
    sets: number[][]
  }
}
type PackedTeam = Omit<Team, 'members'> & { members: PackedMember[] }
export interface NumbersFile extends Omit<Teams, 'teams'> {
  weapons: [name: string, rarity: number, from: string][]
  sets: string[]
  mainStats: string[]
  teams: PackedTeam[]
}

const flag = ({ missesEnergyNeeds }: { missesEnergyNeeds?: boolean }) =>
  missesEnergyNeeds ? [1] : []
const flagged = (is?: number) => (is ? { missesEnergyNeeds: true } : {})

function shownWeapons(weapons: readonly RankedWeapon[]) {
  const free = weapons
    .filter(({ from }) => from !== 'limited banner')
    .slice(0, FREE_WEAPONS)
  return weapons.filter(
    (weapon) => weapon.rank <= WEAPONS || free.includes(weapon)
  )
}

/** The best of everything ranked, as a page shows them first */
export const withBest = <Member extends MemberFacts & { setsWith: string }>(
  member: Member,
  all: Ranking
) => ({
  ...member,
  bestWeapons: shownWeapons(all.weapons),
  bestSets: all.sets.slice(0, SETS),
  all,
})

function pack(data: Teams): NumbersFile {
  const all = data.teams.flatMap(({ members }) => members.map((m) => m.all))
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
  const packedMember = ({
    bestWeapons: _,
    bestSets: __,
    all,
    ...member
  }: TeamMember): PackedMember => ({
    ...member,
    ranked: {
      weapons: all.weapons.map((each) => [
        weaponAt.get(each.weapon)!,
        each.refinement,
        each.percentOfBest,
        setsAt.get(each.sets)!,
        ...flag(each),
      ]),
      sets: all.sets.map((each) => [
        setsAt.get(each.sets)!,
        mainStatsAt.get(each.mainStats)!,
        each.percentOfBest,
        ...flag(each),
      ]),
    },
  })
  return {
    ...data,
    weapons: [...weapons].map(([name, [rarity, from]]) => [name, rarity, from]),
    sets,
    mainStats,
    teams: data.teams.map((team) => ({
      ...team,
      members: team.members.map(packedMember),
    })),
  }
}

export function unpackNumbers({
  weapons: weaponsOf,
  sets: setsOf,
  mainStats: mainStatsOf,
  ...data
}: NumbersFile): Teams {
  const rankingOf = ({ weapons, sets }: PackedMember['ranked']): Ranking => ({
    weapons: weapons.map(([at, refinement, percentOfBest, worn, is], i) => {
      const [weapon, rarity, from] = weaponsOf[at!]!
      return {
        rank: i + 1,
        weapon,
        refinement: refinement!,
        rarity,
        from,
        sets: setsOf[worn!]!,
        percentOfBest: percentOfBest!,
        ...flagged(is),
      }
    }),
    sets: sets.map(([at, mains, percentOfBest, is]) => ({
      sets: setsOf[at!]!,
      mainStats: mainStatsOf[mains!]!,
      percentOfBest: percentOfBest!,
      ...flagged(is),
    })),
  })
  return {
    ...data,
    teams: data.teams.map(({ members, ...team }) => ({
      ...team,
      members: members.map(({ ranked, ...member }) =>
        withBest(member, rankingOf(ranked))
      ),
    })),
  }
}

/** As the file's text: a change shows whom it is about */
export function numbersText(data: Teams) {
  const { teams, upgrades, ...names } = pack(data)
  const json = JSON.stringify
  const lines = (entries: readonly string[]) =>
    entries.map((entry) => `    ${entry}`).join(',\n')
  const own = Object.entries(names).map(
    ([key, value]) => `  ${json(key)}: ${json(value)},\n`
  )
  const byName = Object.entries(upgrades)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${json(name)}: ${json(value)}`)
  return `{\n${own.join('')}  "teams": [\n${lines(teams.map((team) => json(team)))}\n  ],\n  "upgrades": {\n${lines(byName)}\n  }\n}\n`
}
