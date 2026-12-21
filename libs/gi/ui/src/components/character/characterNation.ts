import {
  allRegionKeys,
  type CharacterKey,
  type RegionKey,
} from '@genshin-optimizer/gi/consts'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import { selectableCharacterKeys } from './selectableCharacters'

// The combat region counts Zibai toward Moonsign and omits some Snezhnaya
// affiliations. Keep the picker consistent across search, filtering and labels.
const pickerNations: Partial<Record<CharacterKey, RegionKey>> = {
  Zibai: 'liyue',
  Sandrone: 'snezhnaya',
  Alyosha: 'snezhnaya',
  Odette: 'snezhnaya',
  Vesna: 'snezhnaya',
  Vodyanitsa: 'snezhnaya',
  Mitya: 'snezhnaya',
  Valeriy: 'snezhnaya',
  Anastasya: 'snezhnaya',
  Danica: 'snezhnaya',
}

export function pickerNation(key: CharacterKey): RegionKey | 'other' {
  return pickerNations[key] ?? getCharStat(key).region ?? 'other'
}

// Only offer nations represented in this build.
const represented = new Set(selectableCharacterKeys.map(pickerNation))
export const nations = [...allRegionKeys, 'other' as const].filter((nation) =>
  represented.has(nation)
)
