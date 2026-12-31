/** Makes the small files of numbers (facts.ts) from the computed teams the pages are made from */
import { asMainDps, bestBuild, energyRange } from './characterTeams.mts'
import {
  type CharacterFacts,
  type FactsIndex,
  factsFile,
  GEAR_FILE,
  INDEX_FILE,
  type KnownCharacter,
  RANKING_FILE,
  type RankedCharacter,
  type Ranking,
  type TeamFacts,
  type TeamLine,
} from './facts'
import { gearFile } from './gear.mts'
import type { PageData } from './pageData'
import {
  names,
  type SiteCharacter,
  type Team,
  type Teams,
  teamLabel,
  teamPath,
} from './teams.mts'

const lineOf = (team: Team): TeamLine => ({
  name: teamLabel(team),
  members: names(team),
  dps: team.dps,
  page: teamPath(team),
})

const teamFacts = (team: Team, game: string): TeamFacts => ({
  ...lineOf(team),
  game,
  members: team.members.map(
    ({ bestWeapons: _, bestSets: __, setsWith: ___, ...member }) => member
  ),
  rotationSeconds: team.rotationSeconds,
  damagePerRotation: team.damagePerRotation,
  rotation: team.rotation,
  opener: team.opener,
  source: team.source,
  notes: team.notes,
  link: team.link,
})

function characterFacts(
  { name, path }: SiteCharacter,
  data: Teams
): CharacterFacts | undefined {
  const best = bestBuild(name, data)
  if (!best) return undefined
  const { own, around, others } = best
  const { bestWeapons, bestSets, setsWith } = best.member
  const isMain = best.team.mainDps === name
  return {
    name,
    game: data.game,
    page: path,
    teams: (isMain ? [...around, ...others] : [...others, ...around]).map(
      ({ team, member }) => ({
        ...lineOf(team),
        sharePercent: member.sharePercent,
        energyNeed: member.energyRecharge.needs,
      })
    ),
    energyRecharge: energyRange(own),
    weapons: bestWeapons,
    sets: bestSets,
    setsWith,
    upgrades: data.upgrades[name],
    rotation: best.team.rotation,
  }
}

function rankedCharacter(
  { name, element, rarity, path }: SiteCharacter,
  data: Teams
): RankedCharacter[] {
  const best = asMainDps(name, data)
  return best
    ? [
        {
          name,
          element,
          rarity,
          page: path,
          teamPage: teamPath(best.team),
          ...best.upgrades,
        },
      ]
    : []
}

/** `page`: the calculator's data, with its characters in the order of `characters`; `engine`: its worker */
export function factFiles(
  data: Teams,
  characters: SiteCharacter[],
  page: PageData,
  engine: string
): Record<string, string> {
  const { game, generated } = data
  const calculated = characters.flatMap(
    (character) => characterFacts(character, data) ?? []
  )
  const index: FactsIndex = {
    game,
    calculatedOn: generated,
    engine,
    texts: page.texts,
    characters: characters.map(
      ({ name, path }, i): KnownCharacter => ({
        ...page.characters[i]!,
        page: path,
        ...(calculated.some((facts) => facts.name === name) && {
          isCalculated: true,
        }),
      })
    ),
    teams: data.teams.map(lineOf),
  }
  const ranking: Ranking = {
    game,
    characters: characters.flatMap((each) => rankedCharacter(each, data)),
  }
  return Object.fromEntries(
    Object.entries({
      [INDEX_FILE]: index,
      [RANKING_FILE]: ranking,
      [GEAR_FILE]: gearFile(data, characters),
      ...Object.fromEntries(
        data.teams.map((team) => [
          factsFile(teamPath(team)),
          teamFacts(team, game),
        ])
      ),
      ...Object.fromEntries(
        calculated.map((facts) => [factsFile(facts.page), facts])
      ),
    }).map(([file, content]) => [file, JSON.stringify(content)])
  )
}
