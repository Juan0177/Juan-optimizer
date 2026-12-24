import type { Unit } from '@genshin-optimizer/common/util'
import {
  getUnitStr,
  thousandsApart,
  toPercent,
} from '@genshin-optimizer/common/util'
import type {
  ArtifactRarity,
  ArtifactSetKey,
  MainStatKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactRarityKeys,
  allArtifactSetKeys,
  artMaxLevel,
} from '@genshin-optimizer/gi/consts'
import { coreStats } from '@genshin-optimizer/gi/stats'

export function artDisplayValue(value: number, unit: Unit): string {
  switch (unit) {
    case '%':
      return (Math.round(value * 10) / 10).toFixed(1)
    default:
      return Math.round(value).toFixed(0)
  }
}

/** `artDisplayValue` with its thousands apart: 4,780 (an input takes it without) */
export function artFigureText(value: number, unit: Unit): string {
  return thousandsApart(artDisplayValue(value, unit))
}

export function getSubstatValuesPercent(
  substatKey: SubstatKey,
  rarity: ArtifactRarity
) {
  return coreStats.art.sub[rarity][substatKey].map((v) =>
    toPercent(v, substatKey)
  )
}

export function getSubstatRolls(
  substatKey: SubstatKey,
  substatValue: number,
  rarity: ArtifactRarity
): number[][] {
  const rollData = getSubstatValuesPercent(substatKey, rarity)
  const table = coreStats.art.subRoll[rarity][substatKey]
  const lookupValue = artDisplayValue(substatValue, getUnitStr(substatKey))
  return (
    table[lookupValue as unknown as keyof typeof table]?.map((roll) =>
      roll.map((i) => rollData[i])
    ) ?? []
  )
}

// Sorts substat rolls for display; keeps initial value first if it exists.
export function sortedSubstatRolls(
  rolls: readonly number[],
  hasInitialValue: boolean
): number[] {
  if (!hasInitialValue || rolls.length <= 1)
    return [...rolls].sort((a, b) => a - b)
  const [initial, ...rest] = rolls
  return [initial, ...rest.sort((a, b) => a - b)]
}

export function getSubstatSummedRolls(
  rarity: ArtifactRarity,
  key: SubstatKey
): number[] {
  return Object.keys(coreStats.art.subRoll[rarity][key]).map((v) =>
    Number.parseFloat(v)
  )
}

export type RollSize = 'max' | 'mid' | 'min'

const substatCache = new Map<string, number>()
export function getSubstatValue(
  substatKey: SubstatKey,
  rarity: ArtifactRarity = 5,
  type: RollSize = 'max',
  percent = true
): number {
  const cacheKey = `${substatKey},${rarity},${type}`
  let value = substatCache.get(cacheKey)
  if (!value) {
    const substats = coreStats.art.sub[rarity][substatKey]
    value =
      type === 'max'
        ? Math.max(...substats)
        : type === 'min'
          ? Math.min(...substats)
          : substats.reduce((a, b) => a + b, 0) / substats.length
    substatCache.set(cacheKey, value)
  }
  return percent ? toPercent(value, substatKey) : value
}

/**
 * Raw number from the datamine.
 * @param rarity
 * @param statKey
 * @param level
 * @returns
 */
export function getMainStatValue(
  statKey: MainStatKey,
  rarity: ArtifactRarity,
  level: number
) {
  return coreStats.art.main[rarity][statKey][level]
}

/**
 * NOTE: this gives the toPercent value of the main stat
 * @param rarity
 * @param statKey
 * @returns
 */
export function getMainStatDisplayValues(
  rarity: ArtifactRarity,
  statKey: MainStatKey
): number[] {
  return coreStats.art.main[rarity][statKey].map((k: number) =>
    statKey === 'eleMas' ? Math.round(k) : toPercent(k, statKey)
  )
}

export function getMainStatDisplayValue(
  key: MainStatKey,
  rarity: ArtifactRarity,
  level: number
): number {
  const val = getMainStatValue(key, rarity, level)
  return key === 'eleMas' ? Math.round(val) : toPercent(val, key)
}

export function getMainStatDisplayStr(
  key: MainStatKey,
  rarity: ArtifactRarity,
  level: number,
  showUnit = true
): string {
  const unit = getUnitStr(key)
  return (
    artFigureText(getMainStatDisplayValue(key, rarity, level), unit) +
    (showUnit ? unit : '')
  )
}

export function getSubstatRange(rarity: ArtifactRarity, key: SubstatKey) {
  const values = Object.keys(coreStats.art.subRoll[rarity][key])
  const low = Number.parseFloat(values[0])
  const high = Number.parseFloat(values[values.length - 1])
  return { low, high }
}

export function getRollsRemaining(level: number, rarity: ArtifactRarity) {
  return Math.ceil((artMaxLevel[rarity] - level) / 4)
}

export const setKeysByRarities = Object.fromEntries(
  allArtifactRarityKeys.map((r) => [r, [] as ArtifactSetKey[]])
) as Record<ArtifactRarity, ArtifactSetKey[]>
allArtifactSetKeys.forEach((setKey) =>
  setKeysByRarities[
    Math.max(...coreStats.art.data[setKey].rarities) as ArtifactRarity
  ].push(setKey)
)
