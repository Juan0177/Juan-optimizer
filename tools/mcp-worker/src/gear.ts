import { plain } from '../../../apps/frontend/seo/characterNames'
import type { GearFacts } from '../../../apps/frontend/seo/facts'
import { list, pct } from '../../../apps/frontend/seo/words'
import type { Site } from './site'

/** The one a name means: "Homa" is enough, where no other has it */
function called(name: string, all: readonly GearFacts[]) {
  const asked = plain(name)
  if (!asked) return undefined
  const named = all.find((each) => plain(each.name) === asked)
  const like = all.filter((each) => plain(each.name).includes(asked))
  return named ?? (like.length === 1 ? like[0] : undefined)
}

function usersText({ bestFor, goodFor }: GearFacts, what: string) {
  const good = goodFor
    .map(({ character, percentOfBest }) => `${character} ${pct(percentOfBest)}`)
    .join(', ')
  return [
    bestFor.length
      ? `The best ${what} for ${list(bestFor)}.`
      : `The best ${what} for none of the characters compared.`,
    good &&
      `Also good for these, with the share of the DPS their team keeps next to their best one: ${good}.`,
  ]
    .filter(Boolean)
    .join('\n')
}

export async function gearUsers({ name }: { name: string }, site: Site) {
  const { game, weapons, sets } = await site.gear()
  const weapon = called(name, weapons)
  const gear = weapon ?? called(name, sets)
  const page = `${site.url}/${weapon ? 'genshin-weapons' : 'genshin-artifact-sets'}/`
  if (!gear)
    return [
      `No weapon or artifact set called "${name}" is among the best of a character with ready-made numbers: it is spelled differently in the game, or keeps less than 90% of the best one's team DPS for each of them.`,
      `All that are: ${site.url}/genshin-weapons/ and ${site.url}/genshin-artifact-sets/`,
    ].join('\n')
  return [
    `${gear.name}${gear.about ? ` (${gear.about})` : ''}`,
    usersText(gear, weapon ? 'weapon' : 'artifact set'),
    `Each character is compared in one team, their best. Less than 2% apart is a tie. Calculated by Stellar Optimizer for version ${game}. Page: ${page}`,
  ].join('\n\n')
}
