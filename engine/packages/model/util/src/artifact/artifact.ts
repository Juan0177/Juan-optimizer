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

const rollsByInitialCache = new Map<string, number[][]>()
/**
 * The ways a substat's rolls add up to its displayed value, by first roll: one per first roll and
 * roll count (`getSubstatRolls` has one per roll count, which may not start with a known first
 * roll). With `initialValue`, only those that start with it; none when it can't be the first.
 */
export function getSubstatRollsByInitial(
  substatKey: SubstatKey,
  substatValue: number,
  rarity: ArtifactRarity,
  initialValue?: number
): number[][] {
  const unit = getUnitStr(substatKey)
  const target = artDisplayValue(substatValue, unit)
  const cacheKey = `${substatKey},${rarity},${target}`
  let all = rollsByInitialCache.get(cacheKey)
  if (!all) {
    all = findRollsByInitial(substatKey, substatValue, rarity)
    rollsByInitialCache.set(cacheKey, all)
  }
  const first =
    initialValue === undefined ? undefined : artDisplayValue(initialValue, unit)
  return all
    .filter(
      ([roll]) => first === undefined || artDisplayValue(roll, unit) === first
    )
    .map((rolls) => [...rolls])
}

function findRollsByInitial(
  substatKey: SubstatKey,
  substatValue: number,
  rarity: ArtifactRarity
): number[][] {
  const counts = new Set(
    getSubstatRolls(substatKey, substatValue, rarity).map((r) => r.length)
  )
  if (!counts.size) return []
  const maxRolls = Math.max(...counts)
  const percent = getUnitStr(substatKey) === '%'
  const target = artDisplayValue(substatValue, getUnitStr(substatKey))
  const rollValues = getSubstatValuesPercent(substatKey, rarity)
  // (the game adds and rounds in 32-bit floats, as the roll table's generator does)
  const tiers = coreStats.art.sub[rarity][substatKey].map((roll) =>
    percent ? Math.fround(Math.fround(roll) * 100) : roll
  )
  const display = (value: number) =>
    percent
      ? (Math.round(Math.fround(value * 10)) / 10).toFixed(1)
      : Math.round(value).toFixed(0)

  const found = new Map<string, { rolls: number[]; plain: boolean }>()
  const rolls: number[] = []
  const visit = (sum: number, plainSum: number, first: number) => {
    if (counts.has(rolls.length) && display(sum) === target) {
      const id = `${first},${rolls.length}`
      // (one whose plain sum shows the same value too, where there is one)
      const plain = artDisplayValue(plainSum, percent ? '%' : '') === target
      const previous = found.get(id)
      if (!previous || (plain && !previous.plain))
        found.set(id, { rolls: [...rolls], plain })
    }
    if (rolls.length === maxRolls || sum > substatValue + 1) return
    tiers.forEach((tier, i) => {
      rolls.push(rollValues[i])
      visit(Math.fround(sum + tier), plainSum + rollValues[i], first)
      rolls.pop()
    })
  }
  tiers.forEach((tier, i) => {
    rolls.push(rollValues[i])
    visit(Math.fround(tier), rollValues[i], i)
    rolls.pop()
  })
  return [...found.values()].map(({ rolls }) => rolls)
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
