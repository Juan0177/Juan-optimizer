import type { KqmStage } from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptStage } from '@genshin-optimizer/engine/optimizers/team'
import { statName } from '@genshin-optimizer/gi/ui'
import type { TFunction } from 'i18next'
import i18next from 'i18next'

const compact = new Intl.NumberFormat('en', {
  notation: 'compact',
  maximumFractionDigits: 2,
})
const compactPrecise = new Intl.NumberFormat('en', {
  notation: 'compact',
  maximumFractionDigits: 3,
})

/** Damage per rotation, short: 12.4K, 3.45M (12,4K and 3,45M in Italian: the site's decimal separator) */
export function formatDamage(value: number | undefined, precise = false) {
  if (value === undefined || !Number.isFinite(value)) return '–'
  return localizeDecimal(
    (precise ? compactPrecise : compact).format(value),
    siteLocale()
  )
}

/** Damage per rotation, or per second (DPS) when the rotation's length is known */
/** A rotation's length when the team has none set (seconds) */
export const defaultRotationTime = 20

export function formatRate(
  value: number | undefined,
  rotationTime: number | undefined,
  precise = false
) {
  return formatDamage(
    value !== undefined && rotationTime ? value / rotationTime : value,
    precise
  )
}

/** The site's language, for numbers ('en' before i18next is ready, as in tests) */
function siteLocale() {
  return (i18next.isInitialized && i18next.language) || 'en'
}

const compactShort = new Intl.NumberFormat('en', {
  notation: 'compact',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})
/** Damage per rotation, or per second, with one decimal: 284.9K, 1.6K, 3.5M (284,9K in Italian) */
export function formatRateShort(
  value: number | undefined,
  rotationTime: number | undefined
) {
  if (value === undefined || !Number.isFinite(value)) return '–'
  const v = rotationTime ? value / rotationTime : value
  // juanlab: in the site's language
  return Math.abs(v) < 1000
    ? formatRateFull(v, undefined, siteLocale())
    : localizeDecimal(compactShort.format(v), siteLocale())
}
/** A share of the total with one decimal: 76.8%, 0.4% (under 0.1: <0.1%; 76,8% in Italian) */
export function formatShare(ratio: number) {
  if (!Number.isFinite(ratio) || ratio <= 0) return '0%'
  const pct = ratio * 100
  return pct < 0.1 ? `<${siteDecimal(0.1)}%` : `${siteDecimal(pct)}%`
}

const wholeFormats = new Map<string, Intl.NumberFormat>()
/** Damage per rotation, or per second, in full: 63,592 (as precise as `formatRate`'s 63.592K); `locale`: the language's grouping (63.592) */
export function formatRateFull(
  value: number | undefined,
  rotationTime: number | undefined,
  locale = 'en'
) {
  if (value === undefined || !Number.isFinite(value)) return '–'
  let whole = wholeFormats.get(locale)
  if (!whole) {
    whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
    wholeFormats.set(locale, whole)
  }
  return whole.format(rotationTime ? value / rotationTime : value)
}

const isEnglish = (locale: string | undefined) =>
  !locale || locale.toLowerCase().startsWith('en')

/** A number written with a point ("19.4", "+0.8%") in the language's decimal separator ("19,4"); English: as is */
export function localizeDecimal(text: string, locale?: string) {
  if (isEnglish(locale)) return text
  const sep =
    new Intl.NumberFormat(locale)
      .formatToParts(1.1)
      .find((p) => p.type === 'decimal')?.value ?? '.'
  return text.replace('.', sep)
}

/** juanlab: a number with `digits` decimals, written as the site's language writes it ("1.5", "1,5") */
export function siteDecimal(value: number, digits = 1) {
  return localizeDecimal(value.toFixed(digits), siteLocale())
}

/** juanlab: a length of time in seconds with one decimal, as the site's language writes it ("9.7s", "9,7 s") */
export function siteSeconds(value: number) {
  return secondsText(value.toFixed(1), siteLocale())
}

/** A length of time in seconds, `text` its number: "19.4s"; in other languages "19,4 s" */
export function secondsText(text: string, locale?: string) {
  return isEnglish(locale) ? `${text}s` : `${localizeDecimal(text, locale)} s`
}

/** A relative change: +9.6%, −0.4% */
export function formatGain(ratio: number, locale?: string) {
  if (!Number.isFinite(ratio)) return '–'
  const pct = ratio * 100
  const digits = Math.abs(pct) < 10 ? 1 : 0
  const text = Math.abs(pct).toFixed(digits)
  if (text === (0).toFixed(digits)) return '±0%'
  return `${pct > 0 ? '+' : '−'}${localizeDecimal(text, locale)}%`
}

/** What a Team optimize or KQM run is doing (translated as `teamOpt.run.stage`) */
export const stageNames: Record<TeamOptStage | KqmStage, string> = {
  find: 'Finding builds',
  improve: 'Improving builds',
  swap: 'Swapping gear',
  rank: 'Ranking gear',
  check: 'Final check',
}

/** Hits per rotation: integers as they are, averages with up to two decimals */
export function formatHits(hits: number) {
  return Number.isInteger(hits) ? `${hits}` : `${Math.round(hits * 100) / 100}`
}

/** A main stat's short name; HP%, ATK% and DEF% keep their % (their names alone read as flat) */
export function mainStatLabel(key: string) {
  const name = statName(key)
  return ['hp_', 'atk_', 'def_'].includes(key) && !name.includes('%')
    ? `${name}%`
    : name
}

const captionShort: Record<string, [string, string]> = {
  eleMas: ['teamOpt.short.eleMas', 'EM'],
  enerRech_: ['teamOpt.short.enerRech_', 'ER'],
  critRate_: ['teamOpt.short.critRate_', 'CR'],
  critDMG_: ['teamOpt.short.critDMG_', 'CD'],
  heal_: ['teamOpt.short.heal_', 'Healing'],
}
/** An artifact main stat under its piece: HP, ATK%, EM, ER, CR, CD, Electro */
export function mainStatCaption(key: string, t: TFunction) {
  const short = captionShort[key]
  if (short) return t(short[0], short[1])
  if (/^(atk|hp|def)$/.test(key)) return statName(key)
  if (/^(atk|hp|def)_$/.test(key)) return `${statName(key.slice(0, -1))}%`
  return statName(key).replace(/ DMG Bonus$/, '')
}
