type SortConfig<T> = (id: T) => number | string
export type SortConfigs<Keys extends string, T> = Record<Keys, SortConfig<T>>

/** For one sort: what it reads of each item is worked out once, however often the item is compared */
export function sortFunction<Keys extends string, T>(
  sortbyKeys: Keys[],
  ascending: boolean,
  configs: SortConfigs<Keys, T>,
  ascendingBypass: Keys[] = []
) {
  const columns = sortbyKeys.map((sortby) => ({
    direction: ascending && !ascendingBypass.includes(sortby) ? -1 : 1,
    read: remembered(configs[sortby]),
  }))
  return (a: T, b: T): number => {
    for (const { direction, read } of columns) {
      const aV = read(a)
      const bV = read(b)
      if (aV === bV) continue
      const diff =
        typeof aV === 'string' && typeof bV === 'string'
          ? aV.localeCompare(bV)
          : (bV as number) - (aV as number)
      if (diff !== 0) return direction * diff
    }
    return 0
  }
}

function remembered<T>(read: SortConfig<T>): SortConfig<T> {
  const values = new Map<T, number | string>()
  return (item) => {
    let value = values.get(item)
    if (value === undefined) {
      value = read(item)
      values.set(item, value)
    }
    return value
  }
}

type FilterConfig<T> = (
  obj: T,
  filter: any,
  filters: { [str: string]: any }
) => boolean
export type FilterConfigs<Keys extends string, T> = Record<
  Keys,
  FilterConfig<T>
>
export function filterFunction<Keys extends string, T>(
  filterOptions: Partial<Record<Keys, any>>,
  filterConfigs: FilterConfigs<Keys, T>
) {
  return (obj: T) =>
    Object.entries(filterOptions).every(
      ([optionKey, optionVal]) =>
        filterConfigs[optionKey as Keys] &&
        filterConfigs[optionKey as Keys](obj, optionVal, filterOptions)
    )
}
