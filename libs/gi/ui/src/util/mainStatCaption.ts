import type { TFunction } from 'i18next'
import { statName, statNameNoBonus } from './statName'

const captionShort: Record<string, [string, string]> = {
  eleMas: ['teamOpt.short.eleMas', 'EM'],
  enerRech_: ['teamOpt.short.enerRech_', 'ER'],
  critRate_: ['teamOpt.short.critRate_', 'CR'],
  critDMG_: ['teamOpt.short.critDMG_', 'CD'],
  heal_: ['teamOpt.short.heal_', 'Healing'],
}

/** A main stat in a few letters: HP, ATK%, EM, ER, CR, CD, Electro (`t`: of `page_team`) */
export function mainStatCaption(key: string, t: TFunction) {
  const short = captionShort[key]
  if (short) return t(short[0], short[1])
  if (/^(atk|hp|def)$/.test(key)) return statName(key)
  if (/^(atk|hp|def)_$/.test(key)) return `${statName(key.slice(0, -1))}%`
  return statNameNoBonus(key).replace(/ DMG$|^DGT /, '')
}
