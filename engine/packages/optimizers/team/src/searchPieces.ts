import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import type { SearchedBuilds } from './searchProblem'
import { SLOTS } from './setPlans'

type Values = ReturnType<SearchedBuilds['values']>

/** The pieces of a search, slot by slot and in each slot set by set */
export interface SearchPieces {
  /** (an empty slot: a piece without stats) */
  pieces: (ICachedArtifact | undefined)[]
  /** Where the pieces of each slot start */
  from: Int32Array
  setKeys: string[]
  /** Each piece's set, by its place in `setKeys` (-1: none) */
  sets: Int32Array
  /** The stats some piece gives and a formula reads: where the formulas have them */
  live: Int32Array
  /** Those of the pieces: every piece's first stat, then every piece's second one, and so on */
  stats: Float64Array
}

const slotOf = new Map<string, number>(
  allArtifactSlotKeys.map((slotKey, s) => [slotKey, s])
)
const statIds = new Map<string, number>()
interface Row {
  keys: string[]
  /** The same as numbers */
  ids: number[]
  amounts: number[]
}
/** A piece's stats as lists, read once: hundreds of pieces are read for each search */
const rows = new WeakMap<Values, Row>()
function rowOf(values: Values): Row {
  let row = rows.get(values)
  if (row) return row
  row = { keys: [], ids: [], amounts: [] }
  for (const key in values) {
    if (!values[key]) continue
    let id = statIds.get(key)
    if (id === undefined) statIds.set(key, (id = statIds.size))
    row.keys.push(key)
    row.ids.push(id)
    row.amounts.push(values[key])
  }
  rows.set(values, row)
  return row
}

export function readPieces(
  { arts, values }: Pick<SearchedBuilds, 'arts' | 'values'>,
  columnOf: (key: string) => number
): SearchPieces {
  const setIds = new Map<string, number>()
  /** Each artifact's slot and set */
  const slots = new Int32Array(arts.length)
  const setsOf = new Int32Array(arts.length)
  for (let i = 0; i < arts.length; i++) {
    const { slotKey, setKey } = arts[i]
    let set = setIds.get(setKey)
    if (set === undefined) setIds.set(setKey, (set = setIds.size))
    slots[i] = slotOf.get(slotKey)!
    setsOf[i] = set
  }
  const setCount = setIds.size
  /** Where the next piece of each slot and set goes */
  const next = new Int32Array(SLOTS * setCount)
  for (let i = 0; i < arts.length; i++) next[slots[i] * setCount + setsOf[i]]++
  const from = new Int32Array(SLOTS + 1)
  for (let s = 0; s < SLOTS; s++) {
    let end = from[s]
    for (let at = s * setCount; at < (s + 1) * setCount; at++) {
      const own = next[at]
      next[at] = end
      end += own
    }
    from[s + 1] = Math.max(end, from[s] + 1)
  }
  const count = from[SLOTS]
  const pieces = new Array<ICachedArtifact | undefined>(count).fill(undefined)
  const given = new Array<Row | undefined>(count)
  const sets = new Int32Array(count).fill(-1)
  /** Each stat's place among the live ones (-1: nothing reads it), once some piece gives it */
  const places: number[] = []
  const live: number[] = []
  for (let i = 0; i < arts.length; i++) {
    const at = next[slots[i] * setCount + setsOf[i]]++
    const row = rowOf(values(arts[i]))
    pieces[at] = arts[i]
    sets[at] = setsOf[i]
    given[at] = row
    for (let k = 0; k < row.keys.length; k++) {
      const id = row.ids[k]
      if (places[id] !== undefined) continue
      const key = row.keys[k]
      const column = setIds.has(key) ? -1 : columnOf(key)
      places[id] = column < 0 ? -1 : live.push(column) - 1
    }
  }
  const stats = new Float64Array(live.length * count)
  for (let i = 0; i < count; i++) {
    const row = given[i]
    if (!row) continue
    const { ids, amounts } = row
    for (let k = 0; k < ids.length; k++) {
      const place = places[ids[k]]
      if (place >= 0) stats[place * count + i] = amounts[k]
    }
  }
  return {
    pieces,
    from,
    setKeys: [...setIds.keys()],
    sets,
    live: Int32Array.from(live),
    stats,
  }
}
