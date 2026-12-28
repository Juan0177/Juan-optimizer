// crawl an object, calling a callback on every object that passes a validation function
export function crawlObject<T, O>(
  obj: Record<string, T> | T,
  keys: string[] = [],
  validate: (o: unknown, keys: string[]) => boolean,
  cb: (o: O, keys: string[]) => void
) {
  if (validate(obj as T, keys)) cb(obj as O, keys)
  else
    obj &&
      typeof obj === 'object' &&
      Object.entries(obj).forEach(([key, val]) =>
        crawlObject(val, [...keys, key], validate, cb)
      )
}

// crawl an object, calling a callback on every object that passes a validation function
export async function crawlObjectAsync<T, O>(
  obj: Record<string, T> | T,
  keys: string[] = [],
  validate: (o: unknown, keys: string[]) => boolean,
  cb: (o: O, keys: string[]) => Promise<void>
) {
  if (validate(obj as T, keys)) await cb(obj as O, keys)
  else if (obj && typeof obj === 'object') {
    for (const [key, val] of Object.entries(obj)) {
      crawlObjectAsync(val, [...keys, key], validate, cb)
    }
  }
}

// assign a value to a nested object, creating the path if it doesn't exist yet. obj.[keys...] = value
export function layeredAssignment<T, Obj>(
  obj: Obj,
  keys: readonly (number | string)[],
  value: T
): Obj {
  keys.reduce(
    (accu, key, i, arr) => {
      if (i === arr.length - 1) {
        accu[key] = value
        return accu
      }
      if (!accu[key]) accu[key] = {}
      return accu[key] as Record<number | string, unknown>
    },
    obj as Record<number | string, unknown>
  )
  return obj
}

export function objMap<K extends string | number, V, V2>(
  obj: Record<K, V>,
  f: (v: V, k: K, i: number) => V2
): Record<K, V2>
export function objMap<K extends string | number, V, V2>(
  obj: Partial<Record<K, V>>,
  f: (v: V, k: K, i: number) => V2
): Partial<Record<K, V2>>
export function objMap<K extends string | number, V, V2>(
  obj: Record<K, V>,
  f: (v: V, k: K, i: number) => V2
): Record<K, V2> {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v], i) => [k, f(v as V, k as K, i)])
  ) as Record<K, V2>
}

/**
 * Generate an object from an array of keys, and a function that maps the key to a value
 * @param keys
 * @param map
 * @returns
 */
export function objKeyMap<K extends string | number, V>(
  keys: readonly K[],
  map: (key: K, i: number) => V
): Record<K, V> {
  return Object.fromEntries(keys.map((k, i) => [k, map(k, i)])) as Record<K, V>
}

export function objKeyValMap<K, K2 extends string | number, V>(
  items: readonly K[],
  map: (item: K, i: number) => [K2, V]
): Record<K2, V> {
  return Object.fromEntries(items.map((t, i) => map(t, i))) as Record<K2, V>
}

//multiplies every numerical value in the obj by a multiplier.
export function objMultiplication(obj: Record<string, unknown>, multi: number) {
  if (multi === 1) return obj
  Object.keys(obj).forEach((prop: any) => {
    if (typeof obj[prop] === 'object')
      objMultiplication(
        (obj as Record<string, Record<string, unknown>>)[prop],
        multi
      )
    if (typeof obj[prop] === 'number')
      obj[prop] = (obj as Record<string, number>)[prop] * multi
  })
  return obj
}
//delete the value denoted by the path. Will also delete empty objects as well.
export function deletePropPath(
  obj: Record<string, unknown>,
  path: readonly string[]
) {
  const tempPath = [...path]
  const lastKey = tempPath.pop()
  if (!lastKey) return
  const objPathed = objPathValue(obj, tempPath)
  delete objPathed?.[lastKey]
}

//get the value in a nested object, giving array of path
export function objPathValue(
  obj: object | undefined,
  keys: readonly string[]
): any {
  if (!obj || !keys) return undefined
  return keys.reduce((a, k) => (a as any)?.[k], obj)
}

/**
 * Whether two values hold the same data (plain objects and arrays, `undefined` as a value).
 * `known`: the objects found the same so far, so that shared parts are compared once.
 */
export function sameData(
  a: unknown,
  b: unknown,
  known = new Map<object, object>()
): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  if (known.get(a) === b) return true
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  for (const key of keys)
    if (
      !(key in b) ||
      !sameData(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key],
        known
      )
    )
      return false
  known.set(a, b)
  return true
}

/**
 * `next`, with what holds the same data as in `last` kept as `last`'s own objects: a part that
 * didn't change stays the same object, all of it `last` itself when nothing did. Changes neither.
 */
export function keepSame<T>(last: unknown, next: T): T {
  if (Object.is(last, next)) return next
  if (typeof last !== 'object' || typeof next !== 'object' || !last || !next)
    return next
  if (Array.isArray(last) !== Array.isArray(next)) return next
  const before = last as Record<string, unknown>
  const after = next as Record<string, unknown>
  const keys = Object.keys(after)
  const keysBefore = Object.keys(before)
  let isSame = keys.length === keysBefore.length
  let kept: Record<string, unknown> | undefined
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]
    const value = keepSame(before[key], after[key])
    if (value !== after[key]) {
      kept ??= (Array.isArray(next) ? [...next] : { ...next }) as Record<
        string,
        unknown
      >
      kept[key] = value
    }
    // (in another order: not the same)
    if (isSame && (keysBefore[i] !== key || !Object.is(value, before[key])))
      isSame = false
  }
  return (isSame ? last : (kept ?? next)) as T
}

export function objClearEmpties(o: Record<string, unknown>) {
  for (const k in o) {
    if (typeof o[k] !== 'object') continue
    objClearEmpties(o[k] as Record<string, unknown>)
    if (!Object.keys(o[k] as Record<string, unknown>).length) delete o[k]
  }
}

export const getObjectKeysRecursive = (obj: unknown): string[] =>
  typeof obj === 'object'
    ? Object.values(obj as Record<string, unknown>)
        .flatMap(getObjectKeysRecursive)
        .concat(Object.keys(obj as Record<string, unknown>))
    : typeof obj === 'string'
      ? [obj]
      : []

export function deepFreeze<T>(obj: T, layers = 5): T {
  if (layers === 0) return obj
  if (obj && typeof obj === 'object')
    Object.values(Object.freeze(obj)).forEach((o) => deepFreeze(o, layers - 1))
  return obj
}

export class ObjNotMatchError extends Error {
  readonly extraKeys: string[]
  readonly missingKeys: string[]

  constructor(extraKeys: string[], missingKeys: string[], message?: string) {
    if (!message)
      message = `obj did not match keys. missing: ${missingKeys}. extraneous: ${extraKeys}`
    super(message)
    this.extraKeys = extraKeys
    this.missingKeys = missingKeys
  }
}

/**
 * Checks if an object has exactly the keys provided.
 * Narrows the object type using a type predicate on success.
 * Throws an error otherwise
 * @param obj Object to check
 * @param keys Exact keys to be present in the object
 */
export function verifyObjKeys<K extends string, V>(
  obj: Partial<Record<K, V>>,
  keys: readonly K[]
): asserts obj is Record<K, V> {
  const extraKeys = extraneousObjKeys(obj, keys)
  const missingKeys = missingObjKeys(obj, keys)
  if (extraKeys.length > 0 || missingKeys.length > 0) {
    throw new ObjNotMatchError(extraKeys, missingKeys)
  }
}

export function extraneousObjKeys<K extends string, V>(
  obj: Partial<Record<K, V>>,
  keys: readonly K[]
) {
  return Object.keys(obj).filter(
    (k) => !(keys as readonly string[]).includes(k)
  )
}

export function missingObjKeys<K extends string, V>(
  obj: Partial<Record<K, V>>,
  keys: readonly K[]
) {
  return keys.filter((k) => !(Object.keys(obj) as string[]).includes(k))
}

/**
 * Removes all fields from an object whose values are `undefined`, in place.
 *
 * @param obj - The object from which `undefined` fields should be removed.
 * @returns `obj` with all `undefined` fields removed.
 */

export function removeUndefinedFields<K extends string, V>(
  obj: Record<K, V>
): Record<K, V> {
  Object.keys(obj).forEach(
    (key) => obj[key as K] === undefined && delete obj[key as K]
  )
  return obj
}
