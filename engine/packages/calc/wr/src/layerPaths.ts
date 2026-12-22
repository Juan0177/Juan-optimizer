import type { AnyNode, Data } from './type'

/**
 * The paths that `data` nodes set over the data around them (an attack's bonus stats, a formula's
 * element), a bit each (of two numbers): a few dozen, the same ones in every calculation. `known`:
 * how many there are so far.
 */
export const layerPaths = { known: 0 }
const MAX_BITS = 64
/** The most paths under one key that get a bit each: with more, or deeper ones, the key has one */
const MAX_PATHS = 24

export interface Paths {
  lo: number
  hi: number
}
const addBit = (to: Paths, bit: number) => {
  if (bit < 32) to.lo |= 1 << bit
  else if (bit < MAX_BITS) to.hi |= 1 << (bit - 32)
}

interface UnderKey {
  /** The bit of all the paths under it */
  all?: number
  paths: Map<string, number>
}
const byKey = new Map<string, UnderKey>()
const underKey = (key: string) => {
  let under = byKey.get(key)
  if (!under) byKey.set(key, (under = { paths: new Map() }))
  return under
}

/** Adds the bits of a read's path to `to` (none when no layer sets it) */
export function addReadPath(to: Paths, path: readonly string[]) {
  const under = byKey.get(path[0])
  if (!under) return
  if (under.all !== undefined) addBit(to, under.all)
  const bit = under.paths.get(
    path.length === 2 ? path[1] : path.slice(1).join('.')
  )
  if (bit !== undefined) addBit(to, bit)
}

const isNode = (value: object): value is AnyNode => 'operation' in value
let ids = 0
const constantIds = new Map<unknown, number>()
const objectIds = new WeakMap<object, number>()
/** A number for what a layer sets at a path: the same for equal constants (those above 0) */
function valueId(value: object): number {
  if (isNode(value) && value.operation === 'const' && !value.info) {
    let id = constantIds.get(value.value)
    if (id === undefined) constantIds.set(value.value, (id = ++ids))
    return id
  }
  let id = objectIds.get(value)
  if (id === undefined) objectIds.set(value, (id = -++ids))
  return id
}

/** What a layer sets: a bit and a value (`valueId`) for each path */
type LayerValues = readonly (readonly [bit: number, id: number])[]
const layers = new WeakMap<Data, LayerValues | null>()
/** What a layer sets (null when it sets more paths than there are bits for) */
export function valuesSetBy(layer: Data): LayerValues | null {
  const known = layers.get(layer)
  if (known !== undefined) return known
  const set: [number, number][] = []
  for (const [key, value] of Object.entries(layer) as [string, object][]) {
    if (!value) continue
    const under = underKey(key)
    const each: [string, object][] = isNode(value)
      ? [['', value]]
      : Object.entries(value).filter(([, v]) => v)
    if (each.length > MAX_PATHS || !each.every(([, v]) => isNode(v)))
      set.push([(under.all ??= layerPaths.known++), valueId(value)])
    else
      for (const [name, node] of each) {
        let bit = under.paths.get(name)
        if (bit === undefined) under.paths.set(name, (bit = layerPaths.known++))
        set.push([bit, valueId(node)])
      }
  }
  const values = set.some(([bit]) => bit >= MAX_BITS) ? null : set
  layers.set(layer, values)
  return values
}
