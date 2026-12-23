import type { KqmStage } from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptStage } from '@genshin-optimizer/engine/optimizers/team'
import { statName } from '@genshin-optimizer/gi/ui'
import type { TFunction } from 'i18next'

const compact = new Intl.NumberFormat('en', {
  notation: 'compact',
  maximumFractionDigits: 2,
})
const compactPrecise = new Intl.NumberFormat('en', {
  notation: 'compact',
  maximumFractionDigits: 3,
})

/** Damage per rotation, short: 12.4K, 3.45M */
export function formatDamage(value: number | undefined, precise = false) {
  if (value === undefined || !Number.isFinite(value)) return '–'
  return (precise ? compactPrecise : compact).format(value)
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

const compactShort = new Intl.NumberFormat('en', {
  notation: 'compact',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})
/** Damage per rotation, or per second, with one decimal: 284.9K, 1.6K, 3.5M */
export function formatRateShort(
  value: number | undefined,
  rotationTime: number | undefined
) {
  if (value === undefined || !Number.isFinite(value)) return '–'
  const v = rotationTime ? value / rotationTime : value
  return Math.abs(v) < 1000 ? whole.format(v) : compactShort.format(v)
}
/** A share of the total with one decimal: 76.8%, 0.4% (under 0.1: <0.1%) */
export function formatShare(ratio: number) {
  if (!Number.isFinite(ratio) || ratio <= 0) return '0%'
  const pct = ratio * 100
  return pct < 0.1 ? '<0.1%' : `${pct.toFixed(1)}%`
}

const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 })
/** Damage per rotation, or per second, in full: 63,592 (as precise as `formatRate`'s 63.592K) */
export function formatRateFull(
  value: number | undefined,
  rotationTime: number | undefined
) {
  if (value === undefined || !Number.isFinite(value)) return '–'
  return whole.format(rotationTime ? value / rotationTime : value)
}

/** A relative change: +9.6%, −0.4% */
export function formatGain(ratio: number) {
  if (!Number.isFinite(ratio)) return '–'
  const pct = ratio * 100
  const digits = Math.abs(pct) < 10 ? 1 : 0
  const text = Math.abs(pct).toFixed(digits)
  if (text === (0).toFixed(digits)) return '±0%'
  return `${pct > 0 ? '+' : '−'}${text}%`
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
