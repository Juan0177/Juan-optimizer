import type { AgentInput } from '../catalog'
import type { AgentAnswer } from '../catalog/types'
import { AgentError } from '../catalog/types'
import type { AgentCall } from '../context'
import type { FoundItem, ReadText } from '../gameData'
import {
  allItems,
  characterDetails,
  setDetails,
  weaponDetails,
} from '../gameData'
import type { AgentNames } from '../names'

const SHOWN = 40

/** Searched again within a session: the texts are read once */
const items = new WeakMap<ReadText, Promise<FoundItem[]>>()
const itemsOf = (names: AgentNames, text: ReadText) => {
  let found = items.get(text)
  if (!found) items.set(text, (found = allItems(names, text)))
  return found
}

const simple = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’"]/g, '')

const searched = (item: FoundItem) =>
  simple(
    item.kind === 'character'
      ? `${item.name} ${item.element} ${item.weaponType}`
      : item.kind === 'weapon'
        ? `${item.name} ${item.weaponType} ${item.effect}`
        : `${item.name} ${Object.values(item.effects).join(' ')}`
  )

function itemLine(item: FoundItem) {
  const stars = `${item.rarity}★`
  if (item.kind === 'character')
    return `${item.name} (${stars} ${item.element} ${item.weaponType})`
  if (item.kind === 'weapon')
    return `${item.name} (${stars} ${item.weaponType}, ${Object.entries(
      item.statsAtLevel90
    )
      .map(([stat, value]) => `${stat} ${value}`)
      .join(', ')})${item.effect && `: ${item.effect.replace(/\n+/g, ' ')}`}`
  return `${item.name} (${stars} set): ${Object.entries(item.effects)
    .map(([pieces, effect]) => `${pieces}: ${effect.replace(/\n+/g, ' ')}`)
    .join(' ')}`
}

export async function searchGameData(
  {
    query = '',
    kind,
    element,
    weaponType,
    rarity,
  }: AgentInput<'search_game_data'>,
  { names, host }: AgentCall
): Promise<AgentAnswer> {
  const words = simple(query).split(/\s+/).filter(Boolean)
  const found = (await itemsOf(names, host.text))
    .filter(
      (item) =>
        (!kind || item.kind === kind) &&
        (!rarity || item.rarity === rarity) &&
        (!element || (item.kind === 'character' && item.element === element)) &&
        (!weaponType ||
          (item.kind !== 'artifact set' && item.weaponType === weaponType))
    )
    .flatMap((item) => {
      const name = simple(item.name)
      const all = searched(item)
      return words.every((word) => all.includes(word))
        ? [{ item, isNamed: words.every((word) => name.includes(word)) }]
        : []
    })
    .sort(
      (a, b) =>
        Number(b.isNamed) - Number(a.isNamed) || b.item.rarity - a.item.rarity
    )
    .map(({ item }) => item)
  const shown = found.slice(0, SHOWN)
  const more = found.length - shown.length
  return {
    data: {
      total: found.length,
      results: shown,
      ...(more && { notShown: more }),
    },
    text: found.length
      ? [
          ...shown.map((item) => `- ${itemLine(item)}`),
          ...(more
            ? [
                `${more} more: narrow it by kind, element, weaponType or rarity.`,
              ]
            : []),
        ].join('\n')
      : 'Nothing matches. Try fewer words, or only a kind, element, weaponType or rarity.',
  }
}

const lines = (numbers: Record<string, string>) =>
  Object.entries(numbers)
    .map(([label, value]) => `${label}: ${value}`)
    .join('; ')

const statLine = (stats: Record<string, number>) =>
  Object.entries(stats)
    .map(([stat, value]) => `${stat} ${value}`)
    .join(', ')

async function characterAnswer(
  name: string,
  talentLevel: number,
  { names, host }: AgentCall
): Promise<AgentAnswer> {
  const data = await characterDetails(
    names.character(name),
    talentLevel,
    host.database.gender,
    names,
    host.text
  )
  return {
    data,
    text: [
      `${data.name}: ${data.rarity}★ ${data.element} ${data.weaponType}.${data.signatureWeapon ? ` Signature weapon: ${data.signatureWeapon}.` : ''} Level 90: ${statLine(data.statsAtLevel90)}.`,
      ...data.talents.map(
        (talent) =>
          `## ${talent.name} (${talent.talent}, level ${talentLevel})\n${talent.description}\n${lines(talent.numbers)}`
      ),
      ...data.passives.map(
        (passive) => `## Passive: ${passive.name}\n${passive.description}`
      ),
      ...data.constellations.map(
        ({ level, name, description }) =>
          `## C${level}: ${name}\n${description}`
      ),
    ].join('\n\n'),
  }
}

async function weaponAnswer(
  name: string,
  refinement: number,
  { names, host }: AgentCall
): Promise<AgentAnswer> {
  const data = await weaponDetails(
    names.weapon(name),
    refinement,
    names,
    host.text
  )
  return {
    data,
    text: `${data.name}: ${data.rarity}★ ${data.weaponType}, ${data.from}. Level 90: ${statLine(data.statsAtLevel90)}.${data.passive ? `\n${data.passive.name} (R${refinement}): ${data.passive.effect}` : ''}`,
  }
}

async function setAnswer(
  name: string,
  { names, host }: AgentCall
): Promise<AgentAnswer> {
  const data = await setDetails(names.set(name), names, host.text)
  return {
    data,
    text: `${data.name}: ${data.rarities.map((n) => `${n}★`).join('/')} artifact set.\n${lines(data.effects)}`,
  }
}

export async function getGameData(
  { name, kind, talentLevel = 10, refinement = 1 }: AgentInput<'get_game_data'>,
  call: AgentCall
): Promise<AgentAnswer> {
  const answers = {
    character: () => characterAnswer(name, talentLevel, call),
    weapon: () => weaponAnswer(name, refinement, call),
    'artifact set': () => setAnswer(name, call),
  }
  if (kind) return answers[kind]()
  const { names } = call
  const exact = simple(name)
  const named = (await itemsOf(names, call.host.text)).find(
    (item) => simple(item.name) === exact
  )
  if (named) return answers[named.kind]()
  const misses: string[] = []
  for (const answer of Object.values(answers))
    try {
      return await answer()
    } catch (error) {
      if (!(error instanceof AgentError)) throw error
      misses.push(error.message)
    }
  throw new AgentError(misses.join(' '))
}
