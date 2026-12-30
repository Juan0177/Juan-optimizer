/*
 * Lists of buff states ({owner, path, value}) and limits ({owner, path, hits}), each written once.
 *
 * Played attacks carry the state of every buff the simulation follows, again in each stat snapshot
 * and each reaction contributor: megabytes of the same few strings. Packed, each buff and each
 * value is written once (`refs`, `values`) and every distinct list once (`lists`: numbers); a list
 * is packed only when all its entries have exactly those fields, anything else is kept as it is.
 */

/** Packed lists, and the data they were taken from */
export interface PackedRefLists {
  /** Each buff: its owner and path */
  refs: string[]
  /** Each state value */
  values: string[]
  /** Each distinct list: pairs of a buff's index and a value's index (states) or a hit count (limits) */
  lists: number[][]
  /** The data, its lists replaced by `{ $s: list }` (states) or `{ $l: list }` (limits) */
  data: unknown
}

const SEP = '\u0000'
const PATH_SEP = '\u0001'

export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** `make`, each key's answer kept: what is in many places is read, or made, once */
function kept<K, V>(make: (key: K) => V): (key: K) => V {
  const answers = new Map<K, V>()
  return (key) => {
    let answer = answers.get(key)
    if (answer === undefined) {
      answer = make(key)
      answers.set(key, answer)
    }
    return answer
  }
}

/**
 * What an entry of a states or limits list has beside its buff, its only other field (`undefined`:
 * it is no such entry)
 */
function fieldOf(v: unknown): 'value' | 'hits' | undefined {
  if (!isObject(v) || Object.keys(v).length !== 3) return undefined
  const { owner, path, value, hits } = v
  if (typeof owner !== 'string' || !Array.isArray(path)) return undefined
  if (!path.every((p) => typeof p === 'string')) return undefined
  if (typeof value === 'string') return 'value'
  return typeof hits === 'number' ? 'hits' : undefined
}

/** `data` with its states and limits lists packed; `keep`: the object fields written at all */
export function packRefLists(
  data: unknown,
  keep: (key: string) => boolean = () => true
): PackedRefLists {
  const refs: string[] = []
  const refIndex = new Map<string, number>()
  const values: string[] = []
  const valueIndex = new Map<string, number>()
  const lists: number[][] = []
  const listIndex = new Map<string, number>()
  const intern = (table: string[], index: Map<string, number>, key: string) => {
    let i = index.get(key)
    if (i === undefined) {
      i = table.length
      table.push(key)
      index.set(key, i)
    }
    return i
  }
  const list = (numbers: number[]) => {
    const key = numbers.join()
    let i = listIndex.get(key)
    if (i === undefined) {
      i = lists.length
      lists.push(numbers)
      listIndex.set(key, i)
    }
    return i
  }
  const fieldIn = kept(fieldOf)
  const pairOf = kept((e: unknown): readonly number[] => {
    const { owner, path, value, hits } = e as Record<string, unknown>
    const ref = `${owner}${SEP}${(path as string[]).join(PATH_SEP)}`
    return [
      intern(refs, refIndex, ref),
      typeof hits === 'number'
        ? hits
        : intern(values, valueIndex, value as string),
    ]
  })
  const packedOf = kept((v: object) => {
    if (!Array.isArray(v))
      return Object.fromEntries(
        Object.entries(v)
          .filter(([k]) => keep(k))
          .map(([k, child]) => [k, walk(child)])
      )
    const field = fieldIn(v[0])
    if (!field || !v.every((e) => fieldIn(e) === field)) return v.map(walk)
    const i = list(v.flatMap(pairOf))
    return field === 'value' ? { $s: i } : { $l: i }
  })
  const walk = (v: unknown): unknown =>
    typeof v === 'object' && v !== null ? packedOf(v) : v
  const packed = walk(data)
  return { refs, values, lists, data: packed }
}

/** The data `packRefLists` packed, its lists back: one that was in several places is one there again */
export function unpackRefLists(packed: PackedRefLists): unknown {
  const refs = packed.refs.map((ref) => {
    const [owner, path] = ref.split(SEP)
    return { owner, path: path ? path.split(PATH_SEP) : [] }
  })
  const listsOf = (field: string, second: (i: number) => unknown) => {
    const entries = refs.map((ref) =>
      kept((i: number) => ({ ...ref, [field]: second(i) }))
    )
    return kept((i: unknown) => {
      const numbers = packed.lists[i as number] ?? []
      const out: object[] = []
      for (let j = 0; j + 1 < numbers.length; j += 2)
        out.push(entries[numbers[j]](numbers[j + 1]))
      return out
    })
  }
  const statesAt = listsOf('value', (i) => packed.values[i])
  const limitsAt = listsOf('hits', (hits) => hits)
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk)
    if (!isObject(v)) return v
    const keys = Object.keys(v)
    if (keys.length === 1 && keys[0] === '$s') return statesAt(v['$s'])
    if (keys.length === 1 && keys[0] === '$l') return limitsAt(v['$l'])
    return Object.fromEntries(keys.map((k) => [k, walk(v[k])]))
  }
  return walk(packed.data)
}
