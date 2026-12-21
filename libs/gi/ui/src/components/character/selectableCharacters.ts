import {
  allCharacterKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'

// Keep legacy saves readable without offering Somnia for new selections.
export function isSelectableCharacter(key: CharacterKey | '') {
  return key !== '' && key !== 'Somnia'
}

export const selectableCharacterKeys = allCharacterKeys.filter(
  isSelectableCharacter
)
export type SelectableCharacterKey = (typeof selectableCharacterKeys)[number]
