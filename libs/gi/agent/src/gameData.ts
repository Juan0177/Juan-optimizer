import type { KqmWeaponSource } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  KQM_NOT_IN_GAME,
  kqmWeaponSource,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  ArtifactSetKey,
  CharacterKey,
  ElementKey,
  GenderKey,
  WeaponKey,
  WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSetKeys,
  allTravelerKeys,
  allWeaponKeys,
  signatureWeapons,
} from '@genshin-optimizer/gi/consts'
import {
  allStats,
  getArtSetStat,
  getCharEle,
  getCharStat,
  getCharWeaponType,
  getWeaponStat,
} from '@genshin-optimizer/gi/stats'
import type { GameText, TalentText } from './gameText'
import { plainText, talentNumbers, talentText } from './gameText'
import type { AgentNames } from './names'

export type ReadText = (namespace: string) => Promise<unknown>

/** What a character's texts and talent values are filed under: the Traveler's are per gender */
const sheetKey = (key: CharacterKey, gender: GenderKey) =>
  (allTravelerKeys as readonly string[]).includes(key) ? `${key}${gender}` : key

const percent = (key: string) => key.endsWith('_')
/** As the game shows it: 46.6 for 46.6% */
const shown = (key: string, value: number) =>
  percent(key) ? Math.round(value * 1000) / 10 : Math.round(value * 10) / 10

const MAX_LEVEL = 90
const MAX_ASCENSION = 6

const SOURCES: Record<KqmWeaponSource, string> = {
  gacha: 'limited banner',
  starglitter: 'Starglitter shop',
  standard: 'standard wishes',
  bp: 'Battle Pass',
  craft: 'craftable',
  event: 'past event',
  fishing: 'fishing',
  quest: 'quest',
  console: 'console',
}
export function weaponSource(key: WeaponKey) {
  const source = kqmWeaponSource(key)
  // (KQM's list, where a banner's are those it does not name, leaves out most below 4★)
  return source === 'gacha' && getWeaponStat(key).rarity < 4
    ? 'common'
    : SOURCES[source]
}

/** A weapon's stats at level 90 */
export function weaponStats(key: WeaponKey) {
  const { lvlCurves, ascensionBonus } = getWeaponStat(key)
  return Object.fromEntries(
    lvlCurves.flatMap(({ key: stat, base, curve }) => {
      if (!stat || !base) return []
      const value =
        base * allStats.weapon.expCurve[curve][MAX_LEVEL]! +
        (ascensionBonus[stat]?.[MAX_ASCENSION] ?? 0)
      return [[stat, stat === 'atk' ? Math.round(value) : shown(stat, value)]]
    })
  ) as Record<string, number>
}

/** A character's stats at level 90 without gear: base HP, ATK, DEF and what ascending adds */
export function characterStats(key: CharacterKey) {
  const { lvlCurves, ascensionBonus } = getCharStat(key)
  const base = Object.fromEntries(
    lvlCurves.map(({ key: stat, base, curve }) => [
      stat,
      Math.round(
        base * allStats.char.expCurve[curve][MAX_LEVEL]! +
          (ascensionBonus[stat]?.[MAX_ASCENSION] ?? 0)
      ),
    ])
  )
  const ascension = Object.fromEntries(
    Object.entries(ascensionBonus).flatMap(([stat, values]) => {
      const value = values?.[MAX_ASCENSION] ?? 0
      return ['hp', 'atk', 'def'].includes(stat) || !value
        ? []
        : [[stat, shown(stat, value)]]
    })
  )
  return { ...base, ...ascension } as Record<string, number>
}

export const setTextOf = async (key: ArtifactSetKey, text: ReadText) =>
  (await text(`artifact_${key}_gen`)) as {
    setEffects?: Record<string, GameText>
  }

interface WeaponText {
  passiveName?: string
  passiveDescription?: Record<string, GameText>
}

export async function weaponEffect(
  key: WeaponKey,
  refinement: number,
  text: ReadText
) {
  const { passiveName, passiveDescription } = (await text(
    `weapon_${key}_gen`
  )) as WeaponText
  const effect = plainText(passiveDescription?.[refinement - 1])
  return effect ? { name: passiveName ?? '', effect } : undefined
}

export async function setEffects(key: ArtifactSetKey, text: ReadText) {
  const { setEffects = {} } = await setTextOf(key, text)
  return Object.fromEntries(
    Object.entries(setEffects).map(([pieces, effect]) => [
      `${pieces}-piece`,
      plainText(effect),
    ])
  )
}

export interface FoundCharacter {
  kind: 'character'
  name: string
  rarity: number
  element: ElementKey
  weaponType: WeaponTypeKey
}
export interface FoundWeapon {
  kind: 'weapon'
  name: string
  rarity: number
  weaponType: WeaponTypeKey
  statsAtLevel90: Record<string, number>
  effect: string
}
export interface FoundSet {
  kind: 'artifact set'
  name: string
  rarity: number
  effects: Record<string, string>
}
export type FoundItem = FoundCharacter | FoundWeapon | FoundSet

export async function allItems(
  names: AgentNames,
  text: ReadText
): Promise<FoundItem[]> {
  const weapons = await Promise.all(
    allWeaponKeys
      .filter((key) => !KQM_NOT_IN_GAME.includes(key))
      .map(async (key): Promise<FoundWeapon> => {
        const { rarity, weaponType } = getWeaponStat(key)
        return {
          kind: 'weapon',
          name: names.weaponName(key),
          rarity,
          weaponType,
          statsAtLevel90: weaponStats(key),
          effect: (await weaponEffect(key, 1, text))?.effect ?? '',
        }
      })
  )
  const sets = await Promise.all(
    allArtifactSetKeys.map(
      async (key): Promise<FoundSet> => ({
        kind: 'artifact set',
        name: names.setName(key),
        rarity: Math.max(...getArtSetStat(key).rarities),
        effects: await setEffects(key, text),
      })
    )
  )
  return [
    ...names.characters.map(
      ({ characterKey, name }): FoundCharacter => ({
        kind: 'character',
        name,
        rarity: getCharStat(characterKey).rarity,
        element: getCharEle(characterKey),
        weaponType: getCharWeaponType(characterKey),
      })
    ),
    ...weapons,
    ...sets,
  ]
}

const TALENTS = ['auto', 'skill', 'burst'] as const
const PASSIVES = [
  'passive1',
  'passive2',
  'passive3',
  'passive',
  'lockedPassive',
  'sprint',
] as const

/** Everything about a character: stats, talents with their numbers, passives, constellations */
export async function characterDetails(
  key: CharacterKey,
  talentLevel: number,
  gender: GenderKey,
  names: AgentNames,
  text: ReadText
) {
  const sheet = sheetKey(key, gender)
  const written = (await text(`char_${sheet}_gen`)) as Record<
    string,
    TalentText | undefined
  >
  const params = allStats.char.skillParam[
    sheet as keyof typeof allStats.char.skillParam
  ] as unknown as Record<string, number[][]>
  const { rarity, region, weaponType } = getCharStat(key)
  const signature = signatureWeapons[key]
  return {
    kind: 'character' as const,
    name: names.characterName(key),
    rarity,
    element: getCharEle(key),
    weaponType,
    ...(region && { region }),
    ...(signature && { signatureWeapon: names.weaponName(signature) }),
    statsAtLevel90: characterStats(key),
    talentLevel,
    talents: TALENTS.flatMap((slot) => {
      const talent = written[slot]
      return talent
        ? [
            {
              talent: slot,
              name: plainText(talent.name),
              description: talentText(talent),
              numbers: talentNumbers(talent, params[slot] ?? [], talentLevel),
            },
          ]
        : []
    }),
    passives: PASSIVES.flatMap((slot) => {
      const passive = written[slot]
      return passive?.name
        ? [{ name: plainText(passive.name), description: talentText(passive) }]
        : []
    }),
    constellations: [1, 2, 3, 4, 5, 6].flatMap((level) => {
      const constellation = written[`constellation${level}`]
      return constellation
        ? [
            {
              level,
              name: plainText(constellation.name),
              description: talentText(constellation),
            },
          ]
        : []
    }),
  }
}

export async function weaponDetails(
  key: WeaponKey,
  refinement: number,
  names: AgentNames,
  text: ReadText
) {
  const { rarity, weaponType } = getWeaponStat(key)
  const passive = await weaponEffect(key, refinement, text)
  return {
    kind: 'weapon' as const,
    name: names.weaponName(key),
    rarity,
    weaponType,
    from: weaponSource(key),
    statsAtLevel90: weaponStats(key),
    ...(passive && { refinement, passive }),
  }
}

export async function setDetails(
  key: ArtifactSetKey,
  names: AgentNames,
  text: ReadText
) {
  return {
    kind: 'artifact set' as const,
    name: names.setName(key),
    rarities: getArtSetStat(key).rarities,
    effects: await setEffects(key, text),
  }
}
