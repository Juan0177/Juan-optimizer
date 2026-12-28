import type { TFunction } from 'i18next'

/**
 * Juan-optimizer: le frasi del simulatore si traducono con `useSimText` di `gi/i18n` (simText.json
 * di Stellar); qui resta solo il passo automatico "Entry" della timeline nella lingua del sito.
 */
export function stepText(t: TFunction, text: string): string {
  return text === 'Entry'
    ? (t('page_team:teamOpt.sim.entry', { defaultValue: 'Entry' }) as string)
    : text
}
