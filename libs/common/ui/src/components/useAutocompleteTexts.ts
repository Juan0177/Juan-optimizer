import { useTranslation } from 'react-i18next'

/** An Autocomplete's own texts (its arrow, its clear button, nothing found) */
export function useAutocompleteTexts() {
  const { t } = useTranslation('common', { useSuspense: false })
  return {
    openText: t('autocomplete.open', 'Open'),
    closeText: t('close', 'Close'),
    clearText: t('clear', 'Clear'),
    noOptionsText: t('autocomplete.none', 'No options'),
  }
}
