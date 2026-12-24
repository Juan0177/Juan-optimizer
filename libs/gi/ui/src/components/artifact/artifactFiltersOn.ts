import {
  type FilterOption,
  initialFilterOption,
} from '@genshin-optimizer/gi/schema'
import { wornByCount } from '../gear/wornBy'

const sameValue = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((x) => b.includes(x))
    : a === b

/** What a filter is counted as: a range (low and high) is one */
const filterGroup: Partial<Record<keyof FilterOption, string>> = {
  levelLow: 'level',
  levelHigh: 'level',
  rvLow: 'rv',
  rvHigh: 'rv',
}
const wornByKeys: (keyof FilterOption)[] = [
  'showEquipped',
  'showInventory',
  'locations',
]

/** What of an artifact list's filters is on: how many in the panel, and whether any at all */
export function artifactFiltersOn(
  option: FilterOption,
  none = initialFilterOption()
) {
  const keys = new Set([...Object.keys(none), ...Object.keys(option)])
  const changed = [...keys].filter(
    (key) =>
      !wornByKeys.includes(key as keyof FilterOption) &&
      !sameValue(
        option[key as keyof FilterOption],
        none[key as keyof FilterOption]
      )
  ) as (keyof FilterOption)[]
  const wornBy = wornByCount(option)
  const panel = changed.filter(
    (key) =>
      // (the sets and slots are in the toolbar; `useMaxRV` only says how the RV range counts)
      !['artSetKeys', 'slotKeys', 'useMaxRV'].includes(key)
  )
  return {
    panel: new Set(panel.map((key) => filterGroup[key] ?? key)).size + wornBy,
    any: changed.length + wornBy > 0,
  }
}
