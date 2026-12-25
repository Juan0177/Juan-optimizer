import { deepFreeze } from '@genshin-optimizer/common/util'
import type { ArtifactRarity, SubstatKey } from '@genshin-optimizer/gi/consts'
import { getSubstatRolls, getSubstatRollsByInitial } from './artifact'

export interface SubstatRolls {
  /** The ways its rolls add up to the value (none: no substat's value) */
  possible: number[][]
  /** They don't all have as many rolls */
  isAmbiguous: boolean
  fewest: number[] | undefined
}
/** By substat, rarity, value and first roll: an inventory has few that differ (frozen) */
const substatRollsCache = new Map<string, SubstatRolls>()
export function substatRolls(
  key: SubstatKey,
  value: number,
  rarity: ArtifactRarity,
  initialValue?: number
): SubstatRolls {
  const id = `${key},${rarity},${value},${initialValue}`
  let rolls = substatRollsCache.get(id)
  if (rolls) return rolls
  let possible = getSubstatRolls(key, value, rarity)
  // The recorded first roll first, where the value can start with it (while it is being edited
  // it may not fit yet)
  if (initialValue !== undefined && possible.length) {
    const matching = getSubstatRollsByInitial(key, value, rarity, initialValue)
    if (matching.length) possible = matching
  }
  rolls = deepFreeze({
    possible,
    isAmbiguous: new Set(possible.map((roll) => roll.length)).size > 1,
    fewest: possible.length
      ? possible.reduce((best, current) =>
          best.length < current.length ? best : current
        )
      : undefined,
  })
  substatRollsCache.set(id, rolls)
  return rolls
}
