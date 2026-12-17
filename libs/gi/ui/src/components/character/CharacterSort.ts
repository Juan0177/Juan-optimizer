import type { FilterConfigs, SortConfigs } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { i18n } from '@genshin-optimizer/gi/i18n'
import { getCharEle, getCharStat } from '@genshin-optimizer/gi/stats'
import type { CharacterNameSearchFieldsCache } from './characterNameSearchFields'
import { characterMatchesNameSearch } from './characterNameSearchFields'
export const characterSortKeys = [
  'new',
  'level',
  'rarity',
  'name',
  'favorite',
] as const
export type CharacterSortKey = (typeof characterSortKeys)[number]

export function characterSortConfigs(
  database: ArtCharDatabase
): SortConfigs<CharacterSortKey, CharacterKey> {
  return {
    new: (ck) => (database.chars.get(ck as CharacterKey) ? 0 : 1),
    name: (ck) =>
      i18n
        .t(`charNames_gen:${charKeyToLocGenderedCharKey(ck, database.gender)}`)
        .toString(),
    level: (ck) => {
      const char = database.chars.get(ck as CharacterKey)
      return char ? char.level * (char.ascension + 1) : 0
    },
    rarity: (ck) => getCharStat(ck).rarity ?? 0,
    favorite: (ck) => (database.charMeta.get(ck).favorite ? 1 : 0),
  }
}

export const characterFilterKeys = [
  'element',
  'weaponType',
  'rarity',
  'name',
  'new',
] as const
export type CharacterFilterKey = (typeof characterFilterKeys)[number]

export type CharacterFilterConfigs = FilterConfigs<
  CharacterFilterKey,
  CharacterKey
>
export function characterFilterConfigs(
  database: ArtCharDatabase,
  nameSearchFields?: CharacterNameSearchFieldsCache
): CharacterFilterConfigs {
  return {
    element: (ck, filter) => filter.includes(getCharEle(ck)),
    weaponType: (ck, filter) => filter.includes(getCharStat(ck).weaponType),
    rarity: (ck, filter) => filter.includes(getCharStat(ck).rarity),
    name: (ck, filter) => {
      if (nameSearchFields) {
        return characterMatchesNameSearch(nameSearchFields, ck, filter)
      }
      const filterLower = filter?.toLowerCase()
      return (
        filter === undefined ||
        filter === '' ||
        // the Traveler answers to Aether and Lumine whichever one is picked
        (['F', 'M'] as const).some((gender) =>
          i18n
            .t(`charNames_gen:${charKeyToLocGenderedCharKey(ck, gender)}`)
            .toLowerCase()
            .includes(filterLower ?? '')
        )
      )
    },
    new: (ck, filter) =>
      filter === undefined ||
      filter === (database.chars.get(ck as CharacterKey) ? 'no' : 'yes'),
  }
}

export const characterSortMap: Partial<
  Record<CharacterSortKey, CharacterSortKey[]>
> = {
  name: ['favorite', 'name'],
  level: ['favorite', 'level', 'rarity', 'name'],
  rarity: ['favorite', 'rarity', 'level', 'name'],
}
