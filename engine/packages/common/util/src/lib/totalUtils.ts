import { objMap } from './object'

type Entry = {
  total: number
  current: number
}
type CatTotalKey = string | number | symbol
// A helper function to generate multiple `current/total` formated string object with categories using a single callback
/** A category's totals: its own keys by name, any key by index (as the callbacks read them) */
type CatRecord<T extends CatTotalKey, V> = Record<T, V> & Record<CatTotalKey, V>
export function bulkCatTotal<
  C extends Record<CatTotalKey, readonly CatTotalKey[]>,
>(
  catTotals: C,
  cb: (ctMap: { [K in keyof C]: CatRecord<C[K][number], Entry> }) => void
): { [K in keyof C]: CatRecord<C[K][number], string> } {
  const ctMap = objMap(catTotals, (keys) => catTotalObj(keys)) as {
    [K in keyof C]: CatRecord<C[K][number], Entry>
  }
  cb(ctMap)
  return objMap(ctMap, (ct) => catTotalToStringObj(ct)) as {
    [K in keyof C]: CatRecord<C[K][number], string>
  }
}
// A helper function to generate a `current/total` formated string object with categories
export function catTotal<T extends CatTotalKey>(
  keys: readonly T[],
  cb: (ct: Record<T, Entry>) => void
) {
  const ct = catTotalObj(keys)
  cb(ct)
  return catTotalToStringObj(ct)
}

function catTotalObj<T extends CatTotalKey>(
  keys: readonly T[]
): Record<T, Entry> {
  return Object.fromEntries(
    keys.map((k) => [k, { total: 0, current: 0 }])
  ) as Record<T, Entry>
}

function catTotalToStringObj<T extends CatTotalKey>(tot: Record<T, Entry>) {
  return objMap(tot, ({ total, current }) =>
    current === total
      ? total.toLocaleString()
      : `${current.toLocaleString()}/${total.toLocaleString()}`
  ) as Record<T, string>
}
