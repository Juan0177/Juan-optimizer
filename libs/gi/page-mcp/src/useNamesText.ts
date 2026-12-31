import {
  type CharacterKey,
  charKeyToLocGenderedCharKey,
} from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { htmlLang } from '@genshin-optimizer/gi/i18n'
import { useTranslation } from 'react-i18next'

/** Characters' names as a sentence has them: "Raiden Shogun, Bennett, and Xingqiu" */
export function useNamesText() {
  const { t, i18n } = useTranslation('charNames_gen')
  const { gender } = useDBMeta()
  return (...keys: CharacterKey[]) => {
    const names = keys.map((key) => t(charKeyToLocGenderedCharKey(key, gender)))
    // (Thai lists have no commas, and the names are Latin there)
    return i18n.language === 'th'
      ? names.join(', ')
      : new Intl.ListFormat(htmlLang(i18n.language)).format(names)
  }
}
