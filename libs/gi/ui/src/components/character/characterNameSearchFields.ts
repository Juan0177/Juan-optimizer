import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import { i18n } from '@genshin-optimizer/gi/i18n'
import { getCharEle, getCharStat } from '@genshin-optimizer/gi/stats'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  matchesCommandSearchAny,
  normalizeCommandSearch,
  splitCamelCaseForSearch,
} from '../../util/commandPaletteSearch'
import { pickerNation } from './characterNation'
import { selectableCharacterKeys } from './selectableCharacters'

type CharacterSearchFields = {
  names: string[]
  traits: string[]
  nation: string
}

export type CharacterNameSearchFieldsCache = ReadonlyMap<
  CharacterKey,
  CharacterSearchFields
>

export function characterNameSearchFieldsFor(
  ck: CharacterKey,
  gender: GenderKey
): CharacterSearchFields {
  const locKey = charKeyToLocGenderedCharKey(ck, gender)
  const displayName = i18n.t(`charNames_gen:${locKey}` as const).toString()
  // the Traveler answers to Aether and Lumine whichever one is picked
  const otherLocKey = charKeyToLocGenderedCharKey(
    ck,
    gender === 'F' ? 'M' : 'F'
  )
  const otherName =
    otherLocKey !== locKey
      ? [i18n.t(`charNames_gen:${otherLocKey}` as const).toString()]
      : []
  const element = getCharEle(ck)
  const { weaponType } = getCharStat(ck)
  return {
    nation: normalizeCommandSearch(
      i18n.t(`page_character:picker.nations.${pickerNation(ck)}`)
    ),
    names: [displayName, ck, splitCamelCaseForSearch(ck), ...otherName].map(
      normalizeCommandSearch
    ),
    traits: [
      element,
      i18n.t(`sheet_gen:element.${element}`),
      weaponType,
      i18n.t(`page_weapon:weaponType.${weaponType}`),
    ].map(normalizeCommandSearch),
  }
}

export function buildCharacterNameSearchFieldsCache(
  gender: GenderKey
): CharacterNameSearchFieldsCache {
  const map = new Map<CharacterKey, CharacterSearchFields>()
  for (const ck of selectableCharacterKeys) {
    map.set(ck, characterNameSearchFieldsFor(ck, gender))
  }
  return map
}

export function characterMatchesNameSearch(
  searchFields: CharacterNameSearchFieldsCache,
  ck: CharacterKey,
  filter: string | undefined
): boolean {
  if (filter === undefined || filter === '') return true
  const fields = searchFields.get(ck)
  if (!fields) return false
  // Match traits by prefix so "yo" finds Yoimiya without every Cryo character.
  return normalizeCommandSearch(filter)
    .replace(/\bnod[ -]?krai\b/g, 'nod-krai')
    .split(/\s+/)
    .every(
      (term) =>
        fields.nation === term ||
        matchesCommandSearchAny(fields.names, term) ||
        fields.traits.some((trait) => trait.startsWith(term))
    )
}

/** Rebuild when locale / name namespaces load so search strings stay translated. */
export function useCharacterNameSearchFieldsCache(
  gender: GenderKey
): CharacterNameSearchFieldsCache | undefined {
  const { i18n: i18nInst } = useTranslation([
    'charNames_gen',
    'sheet_gen',
    'page_weapon',
    'page_character',
  ])
  const lang = i18nInst.resolvedLanguage ?? i18nInst.language
  const namesReady = i18nInst.hasResourceBundle(lang, 'charNames_gen')
  return useMemo(() => {
    if (!namesReady) return undefined
    return buildCharacterNameSearchFieldsCache(gender)
  }, [gender, lang, namesReady])
}
