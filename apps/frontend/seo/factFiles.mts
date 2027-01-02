/** Makes the small files of numbers (facts.ts) from the computed teams the pages are made from */
import { asDps, bestBuild, energyRange } from './characterTeams.mts'
import {
  type CharacterFacts,
  type FactsIndex,
  type FightFacts,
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
import type { Site } from './parts.mts'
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

const fightFacts = (team: Team): FightFacts => ({
  dps: team.dps,
  rotationSeconds: team.rotationSeconds,
  damagePerRotation: team.damagePerRotation,
  rotation: team.rotation,
  opener: team.opener,
  link: team.link,
})

const teamFacts = (
  team: Team,
  game: string,
  inFights: readonly Team[]
): TeamFacts => ({
  ...lineOf(team),
  ...fightFacts(team),
  game,
  members: team.members.map(
    ({ bestWeapons: _, bestSets: __, setsWith: ___, all: ____, ...member }) =>
      member
  ),
  source: team.source,
  notes: team.notes,
  fights: Object.fromEntries(
    inFights.flatMap((other) =>
      other.fight ? [[other.fight, fightFacts(other)]] : []
    )
  ),
})

function characterFacts(
  { name, path }: SiteCharacter,
  data: Teams
): CharacterFacts | undefined {
  const best = bestBuild(name, data)
  if (!best) return undefined
  const { own, upgrades } = best
  const { bestWeapons, bestSets, setsWith } = best.member
  return {
    name,
    game: data.game,
    page: path,
    teams: own.map(({ team, member }) => ({
      ...lineOf(team),
      sharePercent: member.sharePercent,
      energyNeed: member.energyRecharge.needs,
    })),
    energyRecharge: energyRange(own),
    weapons: bestWeapons,
    sets: bestSets,
    setsWith,
    upgrades,
    rotation: best.team.rotation,
  }
}

function rankedCharacter(
  { name, element, rarity, path }: SiteCharacter,
  data: Teams
): RankedCharacter[] {
  const best = asDps(name, data)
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

/** `page`: the calculator's data; `engine`: its worker */
export function factFiles(
  { data, fights }: Site,
  characters: readonly SiteCharacter[],
  page: PageData,
  engine: string
): Record<string, string> {
  const { game, generated } = data
  const inFights = Object.values(fights).map(
    ({ teams }) => new Map(teams.map((team) => [teamPath(team), team]))
  )
  const calculated = characters.flatMap(
    (character) => characterFacts(character, data) ?? []
  )
  const index: FactsIndex = {
    game,
    calculatedOn: generated,
    engine,
    texts: page.texts,
    characters: page.characters.map(
      ({ art: _, ...character }): KnownCharacter => ({
        ...character,
        ...(calculated.some(({ name }) => name === character.name) && {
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
          teamFacts(
            team,
            game,
            inFights.flatMap((teams) => teams.get(teamPath(team)) ?? [])
          ),
        ])
      ),
      ...Object.fromEntries(
        calculated.map((facts) => [factsFile(facts.page), facts])
      ),
    }).map(([file, content]) => [file, JSON.stringify(content)])
  )
}
