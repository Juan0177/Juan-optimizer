import {
  type CharacterKey,
  charKeyToLocGenderedCharKey,
  type GenderKey,
} from '@genshin-optimizer/gi/consts'
import { Translate } from '@genshin-optimizer/gi/i18n'

export function CharacterName({
  characterKey,
  gender = 'F',
}: {
  characterKey: CharacterKey
  gender: GenderKey
}) {
  const cKey = charKeyToLocGenderedCharKey(characterKey, gender)
  return <Translate ns="charNames_gen" key18={cKey} />
}
