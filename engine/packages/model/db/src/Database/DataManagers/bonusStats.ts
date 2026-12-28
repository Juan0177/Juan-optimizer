import {
  allInputPremodKeys,
  type InputPremodKey,
} from '@genshin-optimizer/gi/wr-types'
import { isObject } from '../refLists'

export type BonusStats = Partial<Record<InputPremodKey, number>>

export const inputPremodKeySet: ReadonlySet<string> = new Set(
  allInputPremodKeys
)

/** Bonus stats with valid keys and finite values; undefined when none */
export function cleanBonusStats(stats: unknown): BonusStats | undefined {
  if (!isObject(stats)) return undefined
  const valid = Object.entries(stats).filter(
    ([key, value]) => inputPremodKeySet.has(key) && Number.isFinite(value)
  )
  return valid.length ? (Object.fromEntries(valid) as BonusStats) : undefined
}
