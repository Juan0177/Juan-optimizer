import {
  isFiveStar,
  type RankedCharacter,
} from '../../../apps/frontend/seo/facts'
import { fmtInt } from '../../../apps/frontend/seo/words'
import type { Site } from './site'
import { charactersCalled, lineOf } from './team'

export interface RankingQuestion {
  of: 'teams' | 'characters'
  with?: string[]
  element?: string
  maxFiveStars?: number
  constellation?: number
  limit?: number
}

const USUAL_LENGTH = 10

const numbered = (lines: readonly string[], limit = USUAL_LENGTH) =>
  lines
    .slice(0, limit)
    .map((line, i) => `${i + 1}. ${line}`)
    .join('\n')

/** Each main DPS in their best team, at one constellation: the free weapon first */
function characterLine(
  { name, members, free, weapon, withWeapon, teamPage }: RankedCharacter,
  constellation: number,
  site: Site
) {
  const onWeapon =
    weapon && withWeapon
      ? ` (${fmtInt(withWeapon[constellation]!)} on ${weapon.name} R${weapon.refinement})`
      : ''
  const others = members.filter((member) => member !== name).join(', ')
  return `${name}: ${fmtInt(free[constellation]!)} DPS${onWeapon} with ${others}, ${site.url}/${teamPage}`
}

export async function dpsRanking(
  {
    of,
    with: asked = [],
    element,
    maxFiveStars = 4,
    constellation = 0,
    limit,
  }: RankingQuestion,
  site: Site
) {
  const [index, ranking] = await Promise.all([site.index(), site.ranking()])
  const names = charactersCalled(asked, index).map(({ name }) => name)
  const elementOf = new Map(
    index.characters.map((character) => [character.name, character.element])
  )
  const fiveStars = new Set(
    index.characters.filter(isFiveStar).map(({ name }) => name)
  )
  const hasAll = (members: readonly string[]) =>
    names.every((name) => members.includes(name))

  const lines =
    of === 'teams'
      ? index.teams
          .filter(
            ({ members }) =>
              hasAll(members) &&
              members.filter((member) => fiveStars.has(member)).length <=
                maxFiveStars &&
              (!element ||
                members.some((member) => elementOf.get(member) === element))
          )
          .map((team) => lineOf(team, site))
      : ranking.characters
          .filter(
            (each) =>
              (!names.length || names.includes(each.name)) &&
              (!element || each.element === element)
          )
          .sort((a, b) => b.free[constellation]! - a.free[constellation]!)
          .map((each) => characterLine(each, constellation, site))
  if (!lines.length)
    return `No ${of} with ready-made numbers fit. All of them: ${site.url}/genshin-dps-ranking/`
  return [
    of === 'teams'
      ? `Team DPS of the ${index.teams.length} teams Stellar Optimizer has ready-made numbers for: usual constellations (4★ C6), no weapons from limited banners.`
      : `Team DPS of each main DPS at C${constellation} in their best team, without weapons from limited banners (in brackets: on their own one that is, or the best without it).`,
    numbered(lines, limit),
    `The same standard artifacts for everyone, one enemy, average CRIT: less than 2% apart is a tie. Calculated for version ${index.game} on ${index.calculatedOn}. Page: ${site.url}/genshin-dps-ranking/`,
  ].join('\n\n')
}
