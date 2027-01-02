import type {
  CharacterFacts,
  RankedSet,
  RankedWeapon,
  Upgrades,
} from '../../../apps/frontend/seo/facts'
import {
  CALCULATOR_PATH,
  teamQuery,
} from '../../../apps/frontend/seo/teamQuery'
import {
  fmtInt,
  list,
  pct,
  rotationUse,
} from '../../../apps/frontend/seo/words'
import type { Site } from './site'
import { charactersCalled, lineOf } from './team'

const MOST_TEAMS = 5

const noEnergy = ({ missesEnergyNeeds }: RankedWeapon | RankedSet) =>
  missesEnergyNeeds ? ', too little Energy Recharge' : ''
const weaponText = (ranked: RankedWeapon) =>
  `${ranked.rank}. ${ranked.weapon} R${ranked.refinement} (${ranked.rarity}★, ${ranked.from}): ${pct(ranked.percentOfBest)}${noEnergy(ranked)}`
const setText = (ranked: RankedSet) =>
  `- ${ranked.sets}, ${ranked.mainStats}: ${pct(ranked.percentOfBest)}${noEnergy(ranked)}`
const byConstellation = (dps: readonly number[]) =>
  dps.map((each, i) => `C${i} ${fmtInt(each)}`).join(', ')

const upgradesText = ({ free, weapon, withWeapon, searched }: Upgrades) =>
  [
    `The team's DPS by constellation, ${searched ? 'each in the best rotation found' : 'in the same rotation'} and without weapons from limited banners: ${byConstellation(free)}.`,
    weapon &&
      withWeapon &&
      `On ${weapon.name} R${weapon.refinement}${weapon.isSignature ? ', their signature weapon' : ''}: ${byConstellation(withWeapon)}.`,
  ]
    .filter(Boolean)
    .join('\n')

function buildText(facts: CharacterFacts, site: Site) {
  const [best] = facts.teams
  return [
    best &&
      `${facts.name}'s weapons and artifacts, compared in ${lineOf(best, site)}. That DPS is without weapons from limited banners. 100% is what the team does with the best one below, which can be more. Less than 2% apart is a tie.`,
    `Weapons:\n${facts.weapons.map(weaponText).join('\n')}`,
    `Artifact sets with ${facts.setsWith}, and their main stats (sands / goblet / circlet):\n${facts.sets.map(setText).join('\n')}`,
    facts.upgrades && upgradesText(facts.upgrades),
    `Teams, and the Energy Recharge ${facts.name} needs in each (usually ${facts.energyRecharge}):\n${facts.teams
      .slice(0, MOST_TEAMS)
      .map(
        (team) =>
          `- ${team.energyNeed > 100 ? pct(team.energyNeed) : 'none'} in ${lineOf(team, site)}`
      )
      .join('\n')}`,
    [
      `Rotation in the first team: ${facts.rotation}`,
      ...(facts.upgrades?.rotations ?? []).map(
        (other) =>
          `Another one does more ${rotationUse(other, facts.upgrades?.weapon)}: ${other.rotation}`
      ),
    ].join('\n'),
    `Calculated by Stellar Optimizer for version ${facts.game}. Page: ${site.url}/${facts.page}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

export async function characterBuild(
  { character: asked }: { character: string },
  site: Site
) {
  const index = await site.index()
  const [character] = charactersCalled([asked], index)
  const { name, page, isCalculated } = character!
  if (isCalculated) return buildText(await site.character(page), site)
  const teams = index.teams.filter(({ members }) => members.includes(name))
  return [
    `${name} is in none of the teams with ready-made numbers${teams.length ? ` as their main DPS, but in ${list(teams.map((team) => lineOf(team, site)))}` : ''}.`,
    `Page: ${site.url}/${page}`,
    `A team with them can be calculated at ${site.url}/${CALCULATOR_PATH}${teamQuery([{ character: name }])}`,
  ].join('\n')
}
