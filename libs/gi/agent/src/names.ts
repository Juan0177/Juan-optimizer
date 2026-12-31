import { stygianBosses } from '@genshin-optimizer/engine/fight'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { matchMember } from '@genshin-optimizer/engine/sim'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
  WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSetKeys,
  allCharacterKeys,
  allWeaponKeys,
} from '@genshin-optimizer/gi/consts'
import { getCharWeaponType, getWeaponStat } from '@genshin-optimizer/gi/stats'
import { AgentError } from './catalog/types'

type Names = Record<string, string>

const TRAVELER = 'Traveler'
const ELEMENTS = [
  'Anemo',
  'Geo',
  'Electro',
  'Dendro',
  'Hydro',
  'Pyro',
  'Cryo',
] as const

/** Players' short names that are neither initials nor the start of a word of the name */
const NICKNAMES: Partial<Record<string, readonly string[]>> = {
  WolfsGravestone: ['wgs'],
}

/** What players call a weapon type, in place of the rest of a name ("fav bow") */
const TYPE_WORDS: Partial<Record<string, WeaponTypeKey>> = {
  sword: 'sword',
  claymore: 'claymore',
  greatsword: 'claymore',
  polearm: 'polearm',
  spear: 'polearm',
  lance: 'polearm',
  bow: 'bow',
  catalyst: 'catalyst',
  book: 'catalyst',
}

const normalized = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')

const wordsOf = (text: string) =>
  text
    .replace(/['’]/g, '')
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .map(normalized)
    .filter(Boolean)

const SMALL_WORDS = new Set(['of', 'the', 'and', 'to', 'in', 'a', 'an'])

/** The first letters of a name's words, with and without the small ones ("eosf", "esf") */
const initialsOf = (words: readonly string[]) => [
  words.map((word) => word[0]).join(''),
  words
    .filter((word) => !SMALL_WORDS.has(word))
    .map((word) => word[0])
    .join(''),
]

/** Letters to change, add or drop to get from one to the other */
function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j]! + 1,
        next[j - 1]! + 1,
        row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)
      )
    row = next
  }
  return row[b.length]!
}

interface Entry<Key> {
  key: Key
  name: string
  /** The key and the name as compared */
  joined: string[]
  words: string[]
  initials: string[]
}

interface Asked {
  joined: string
  words: string[]
}

/** The words asked for, in the name's order: each fits a later word than the one before it */
function inOrder(
  asked: readonly string[],
  words: readonly string[],
  fits: (word: string, asked: string) => boolean
) {
  let at = 0
  for (const word of asked) {
    while (at < words.length && !fits(words[at]!, word)) at++
    if (at++ >= words.length) return false
  }
  return true
}

const typosIn = (length: number) => (length < 5 ? 0 : length < 9 ? 1 : 2)

/** The ways a name is written, surest first: a way counts only where those before it fit nothing */
const WAYS: readonly ((entry: Entry<unknown>, asked: Asked) => boolean)[] = [
  ({ joined }, asked) => joined.includes(asked.joined),
  ({ initials }, asked) => initials.includes(asked.joined),
  ({ words }, asked) =>
    inOrder(asked.words, words, (word, wanted) => word === wanted),
  ({ words }, asked) =>
    asked.words.every((word, i) => words[i]?.startsWith(word)),
  ({ words }, asked) =>
    inOrder(asked.words, words, (word, wanted) => word.startsWith(wanted)),
  ({ initials }, asked) =>
    asked.joined.length > 1 &&
    initials.some((letters) => letters.startsWith(asked.joined)),
  ({ joined }, asked) =>
    joined.some(
      (name) => distance(name, asked.joined) <= typosIn(asked.joined.length)
    ),
]

const typeOf = ({ key }: Entry<WeaponKey>) => getWeaponStat(key).weaponType

const entriesOf = <Key extends string>(
  keys: readonly Key[],
  nameOf: (key: Key) => string
): Entry<Key>[] =>
  keys.map((key) => {
    const name = nameOf(key)
    const words = wordsOf(name)
    return {
      key,
      name,
      joined: [normalized(key), normalized(name)],
      words,
      initials: [...initialsOf(words), ...(NICKNAMES[key] ?? [])],
    }
  })

function fitting<Key>(entries: readonly Entry<Key>[], text: string) {
  const asked = { joined: normalized(text), words: wordsOf(text) }
  if (!asked.joined) return []
  for (const fits of WAYS) {
    const found = entries.filter((entry) => fits(entry, asked))
    if (found.length) return found
  }
  return []
}

/** The names closest to a text nothing fits: to suggest */
const closest = <Key>(entries: readonly Entry<Key>[], text: string) => {
  const asked = normalized(text)
  return entries
    .map(({ name, words, joined }) => ({
      name,
      away: Math.min(
        ...joined.map((own) => distance(own, asked)),
        ...words.map((word) => distance(word, asked) + 1)
      ),
    }))
    .sort((a, b) => a.away - b.away)
    .slice(0, 5)
    .map(({ name }) => name)
}

const listed = (names: readonly string[]) => names.slice(0, 12).join(', ')

function oneOf<Key>(
  entries: readonly Entry<Key>[],
  text: string,
  kind: string
) {
  const found = fitting(entries, text)
  if (found.length === 1) return found[0]!.key
  throw new AgentError(
    found.length
      ? `"${text}" could be several ${kind}s: ${listed(found.map(({ name }) => name))}. Give the full name.`
      : `No ${kind} is called "${text}". Closest: ${listed(closest(entries, text))}.`
  )
}

/** Names as agents and players write them ↔ the game's keys */
export interface AgentNames {
  character: (text: string) => CharacterKey
  characterName: (key: CharacterKey) => string
  /** `wielder`: looks among the weapons it can hold */
  weapon: (text: string, wielder?: CharacterKey) => WeaponKey
  weaponName: (key: WeaponKey) => string
  set: (text: string) => ArtifactSetKey
  setName: (key: ArtifactSetKey) => string
  /** A weapon or an artifact set */
  gear: (text: string) => { weapon?: WeaponKey; set?: ArtifactSetKey }
  /** A Stygian Onslaught boss, by its id in the game's data */
  boss: (text: string) => number
  bossName: (id: number) => string
  characters: readonly RotationMember[]
}

const travelerElement = (text: string) => {
  const words = wordsOf(text)
  const named = ELEMENTS.find((element) =>
    words.some((word) => word === element.toLowerCase())
  )
  const short = /^([agedhpc])mc$/.exec(normalized(text))?.[1]
  return (
    named ??
    ELEMENTS.find((element) => short && element[0]!.toLowerCase() === short)
  )
}

const isTraveler = (text: string) =>
  /traveler|traveller|lumine|aether|^[agedhpc]?mc$/.test(normalized(text)) ||
  wordsOf(text).includes('mc')

/** `text`: a namespace of the game's texts, in English */
export async function loadNames(
  text: (namespace: string) => Promise<unknown>
): Promise<AgentNames> {
  const [characters, weapons, artifacts, { boss: bosses }] = (await Promise.all(
    ['charNames_gen', 'weaponNames_gen', 'artifactNames_gen', 'stygian'].map(
      text
    )
  )) as [Names, Names, Names, { boss: Names }]
  const characterName = (key: CharacterKey) =>
    key.startsWith(TRAVELER)
      ? `${TRAVELER} (${key.slice(TRAVELER.length)})`
      : (characters[key] ?? key)
  const weaponName = (key: WeaponKey) => weapons[key] ?? key
  const setName = (key: ArtifactSetKey) => artifacts[key] ?? key
  const bossName = (id: number) => bosses[id] ?? String(id)
  const members = allCharacterKeys
    // (not in the game: only old saves have it)
    .filter((characterKey) => characterKey !== 'Somnia')
    .map((characterKey) => ({
      characterKey,
      name: characterName(characterKey),
    }))
  const others = members.filter((m) => !m.characterKey.startsWith(TRAVELER))
  const characterEntries = entriesOf(
    others.map((m) => m.characterKey),
    characterName
  )
  const weaponEntries = entriesOf(allWeaponKeys, weaponName)
  const setEntries = entriesOf(allArtifactSetKeys, setName)
  const bossEntries = entriesOf(
    stygianBosses.map(({ id }) => String(id)),
    (id) => bossName(Number(id))
  )

  const traveler = (text: string) => {
    const own = members.filter((m) => m.characterKey.startsWith(TRAVELER))
    const element = travelerElement(text)
    const key = own.find(
      (m) => m.characterKey === `${TRAVELER}${element}`
    )?.characterKey
    if (key) return key
    throw new AgentError(
      `Which Traveler? One of: ${listed(own.map(({ name }) => name))}.`
    )
  }

  /** The weapons a text can mean, and what names them there: "fav bow" is "fav" among the bows */
  const weaponsNamed = (text: string) => {
    const every = { text, entries: weaponEntries }
    if (fitting(weaponEntries, text).length) return every
    const words = wordsOf(text)
    const type = words.flatMap((word) => TYPE_WORDS[word] ?? [])[0]
    const typed = {
      text: words.filter((word) => !TYPE_WORDS[word]).join(' '),
      entries: weaponEntries.filter((entry) => typeOf(entry) === type),
    }
    return fitting(typed.entries, typed.text).length ? typed : every
  }

  return {
    characters: members,
    characterName,
    weaponName,
    setName,
    bossName,
    boss: (text) => Number(oneOf(bossEntries, text, 'Stygian Onslaught boss')),
    character: (text) => {
      if (isTraveler(text)) return traveler(text)
      return (
        matchMember(text, others) ?? oneOf(characterEntries, text, 'character')
      )
    },
    weapon: (text, wielder) => {
      const type = wielder && getCharWeaponType(wielder)
      const named = weaponsNamed(text)
      const own = named.entries.filter(
        (entry) => !type || typeOf(entry) === type
      )
      const [other] = fitting(named.entries, named.text)
      if (type && other && !fitting(own, named.text).length)
        throw new AgentError(
          `${characterName(wielder)} uses a ${type}; ${other.name} is a ${typeOf(other)}.`
        )
      return oneOf(own, named.text, type ? `${type} weapon` : 'weapon')
    },
    set: (text) => oneOf(setEntries, text, 'artifact set'),
    gear: (text) => {
      const asked = normalized(text)
      const isNamed = ({ joined }: Entry<unknown>) => joined.includes(asked)
      const weapon = weaponsNamed(text)
      const isWeapon =
        !setEntries.some(isNamed) &&
        (weaponEntries.some(isNamed) ||
          fitting(weapon.entries, weapon.text).length === 1)
      if (isWeapon)
        return { weapon: oneOf(weapon.entries, weapon.text, 'weapon') }
      return { set: oneOf(setEntries, text, 'weapon or artifact set') }
    },
  }
}
