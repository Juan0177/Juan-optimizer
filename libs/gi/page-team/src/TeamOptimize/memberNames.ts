import type { RotationMember } from '@genshin-optimizer/engine/sim'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import type { i18n } from 'i18next'

/** `useMemberNames` outside a page */
export function memberNamesOf(
  members: readonly { characterKey: CharacterKey }[],
  i18n: i18n,
  gender: GenderKey
): RotationMember[] {
  return members.map(({ characterKey }) => ({
    characterKey,
    name: i18n.t(
      `charNames_gen:${charKeyToLocGenderedCharKey(characterKey, gender)}`
    ),
  }))
}
