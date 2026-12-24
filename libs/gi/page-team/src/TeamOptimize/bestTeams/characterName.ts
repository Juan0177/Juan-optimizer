// juanlab: find the best teams, a character's name, the Traveler's with the element
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { TFunction } from 'i18next'
import { memberName } from '../ui'

/** As `memberName`, but the Travelers are told apart: Lumine (Geo) */
export const characterName = (
  t: TFunction,
  characterKey: CharacterKey,
  gender: GenderKey
) =>
  characterKey.startsWith('Traveler')
    ? t(
        `charNames_gen:${characterKey}${gender}`,
        memberName(t, characterKey, gender)
      )
    : memberName(t, characterKey, gender)

/** For a narrow place, beside the portrait: a Traveler by the element, as in the character picker */
export const shortName = (name: string) => name.match(/\((.+)\)$/)?.[1] ?? name
