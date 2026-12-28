import type { MainStatKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import { i18n } from '@genshin-optimizer/gi/i18n'
import { KeyMap } from '@genshin-optimizer/gi/keymap'
import { statPercent } from '../components/stat/statPercent'

/**
 * A stat's name in the current language, for display: the `keymap` namespace (official game
 * terms, e.g. "Elemental Mastery" is 元素精通 in Chinese), else KeyMap's English name (also for
 * keys no translation has yet). KeyMap itself stays English: some code relies on its strings.
 */
export function statName(key: string): string {
  const english = KeyMap.get(key)
  if (!i18n.isInitialized) return english
  return i18n.t(key, { ns: 'keymap', defaultValue: english })
}

/** A stat's name without "Bonus": Hydro DMG, Healing (in French the word comes first) */
export function statNameNoBonus(key: string): string {
  const name = statName(key)
    .replace(/ Bonus$/, '')
    .replace(/^Bonus (de |d’|d')/, '')
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** "Lv. 90" in the current language */
export function levelText(level: string | number): string {
  if (!i18n.isInitialized) return `Lv. ${level}`
  return i18n.t('levelShort', {
    ns: 'ui',
    defaultValue: 'Lv. {{level}}',
    level,
    interpolation: { escapeValue: false },
  })
}

/**
 * juanlab: an artifact stat's name for display: `statName` plus "%" for HP%/ATK%/DEF%, whose names
 * are the flat stats' ("ATT" for both ATK and ATK% in Italian)
 */
export function artifactStatName(key: string): string {
  return `${statName(key)}${statPercent(key as MainStatKey | SubstatKey)}`
}
