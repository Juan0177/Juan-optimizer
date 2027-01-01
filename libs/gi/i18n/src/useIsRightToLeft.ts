import { useSyncExternalStore } from 'react'
import { i18n } from './i18n'
import { isRightToLeft } from './siteLanguage'

const onLanguage = (changed: () => void) => {
  i18n.on('languageChanged', changed)
  return () => i18n.off('languageChanged', changed)
}
const isIt = () => isRightToLeft(i18n.language ?? '')

/** Is the page in a language written from right to left? */
export const useIsRightToLeft = () => useSyncExternalStore(onLanguage, isIt)
