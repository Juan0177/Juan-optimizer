import { objKeyMap, objMap, range } from '@genshin-optimizer/common/util'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type {
  ArtSetExclusion,
  ArtSetExclusionKey,
} from '@genshin-optimizer/gi/db'
import type { ArtifactsBySlot, RequestFilter } from './common.js'

export function* filterFeasiblePerm(
  filters: Iterable<RequestFilter>,
  _artSets: ArtifactsBySlot
): Iterable<RequestFilter> {
  const artSets = objMap(
    _artSets.values,
    (values) => new Set(values.map((v) => v.set))
  )
  filter_loop: for (const filter of filters) {
    for (const [slot, f] of Object.entries(filter)) {
      const available = artSets[slot]!
      switch (f.kind) {
        case 'required':
          if ([...f.sets].every((s) => !available.has(s))) continue filter_loop
          break
        case 'exclude':
          if ([...available].every((s) => f.sets.has(s!))) continue filter_loop
          break
        case 'id':
          break
      }
    }
    yield filter
  }
}

export function exclusionToAllowed(
  exclusion: number[] | undefined
): Set<number> {
  return new Set(
    exclusion?.includes(2)
      ? exclusion.includes(4)
        ? [0, 1]
        : [0, 1, 4, 5]
      : exclusion?.includes(4)
        ? [0, 1, 2, 3]
        : [0, 1, 2, 3, 4, 5]
  )
}

/**
 * A *disjoint* set of `RequestFilter` satisfying the exclusion rules.
 *
 * With `available` (the sets each slot has artifacts of), branches that would put a set in a
 * slot without artifacts of it are cut as they are generated: the result is that of
 * `filterFeasiblePerm` on the full set, without enumerating (and dropping) the rest, which can
 * be millions of filters when many sets are limited to one piece.
 */
export function* artSetPerm(
  exclusion: ArtSetExclusion,
  artSets: Set<ArtifactSetKey>,
  available?: Partial<Record<ArtifactSlotKey, Set<ArtifactSetKey | undefined>>>
): Iterable<RequestFilter> {
  /**
   * This generation algorithm is separated into two parts:
   * - "Shape" generation
   *   - It first generates all build "shapes", e.g., AABBC, ABBCD
   *   - It then filters the generated shapes according to the rainbow exclusion, e.g., removes ABBCD if excluding 3 rainbows
   *   - It then merges the remaining shapes into wildcards, e.g. AABAA + AABAB + AABAC => AABA*
   * - Shape filling
   *   - From the given shapes, it tries to fill in all non-rainbow slots, e.g., slots A and B of AABBC, with actual artifacts
   *   - It then fills the rainbow slots, e.g., slot C of AABBC while ensuring the exclusion rule of each sets
   */
  const allowedRainbows = exclusionToAllowed(exclusion.rainbow)
  // (with no set at 4 pieces: two 2-piece bonuses turned off leave only 2 or more mixed pieces)
  const fourlessRainbows = exclusion.twoTwo?.length
    ? new Set([...allowedRainbows].filter((n) => n >= 2))
    : allowedRainbows
  let shapes: number[][] = []
  function populateShapes(
    current: number[],
    list: Set<number>,
    rainbows: number[]
  ) {
    if (current.length === 5) {
      const most = Math.max(
        ...current.map((g) => current.filter((h) => h === g).length)
      )
      if ((most >= 4 ? allowedRainbows : fourlessRainbows).has(rainbows.length))
        shapes.push(current)
      return
    }
    for (const i of list)
      populateShapes(
        [...current, i],
        list,
        rainbows.filter((j) => j !== i)
      )
    populateShapes(
      [...current, current.length],
      new Set([...list, current.length]),
      [...rainbows, current.length]
    )
  }
  populateShapes([0], new Set([0]), [0])
  function indexOfShape(shape: number[], replacing: number) {
    if (range(replacing + 1, 4).some((i) => shape[i] !== 5)) return undefined
    shape = [...shape]
    shape[replacing] = 5
    return shape.reduce((a, b) => a * 6 + b, 0)
  }
  for (let replacing = 4; replacing >= 0; replacing--) {
    const required: Map<number, number> = new Map()
    for (const shape of shapes) {
      const id = indexOfShape(shape, replacing)
      if (id === undefined) continue
      required.set(
        id,
        (required.get(id) ?? new Set(shape.slice(0, replacing)).size + 1) - 1
      )
    }
    for (const [id, remaining] of required.entries()) {
      if (remaining === 0) {
        const shape = [
          ...shapes.find((shape) => indexOfShape(shape, replacing) === id)!,
        ]
        shape[replacing] = 5
        shapes = shapes.filter((shape) => indexOfShape(shape, replacing) !== id)
        shapes.push(shape)
      }
    }
  }

  // Shapes are now calculated and merged, proceed to fill in the sets

  const noFilter = { kind: 'exclude' as const, sets: new Set<ArtifactSetKey>() }
  const result: RequestFilter = objKeyMap(allArtifactSlotKeys, (_) => noFilter)

  const counts = {
    ...objMap(exclusion as Record<ArtSetExclusionKey, (2 | 4)[]>, (_) => 0),
    ...objKeyMap([...artSets], () => 0),
  }
  const allowedCounts = objMap(
    exclusion as Record<ArtSetExclusionKey, (2 | 4)[]>,
    exclusionToAllowed
  )
  // Allowed piece counts as bit masks (bit `n`: `n` pieces allowed), for the sets with a rule
  const ruled = [...artSets].filter(
    (set) => allowedCounts[set as ArtSetExclusionKey]
  )
  const allowedMask: Partial<Record<ArtifactSetKey, number>> = {}
  for (const set of ruled)
    allowedMask[set] = [...allowedCounts[set as ArtSetExclusionKey]!].reduce(
      (mask, n) => mask | (1 << n),
      0
    )
  // One (immutable) filter object per set and per excluded list, shared by every yielded filter:
  // there can be millions of them, and consumers dedupe slot filters by identity.
  const requiredOf: Partial<
    Record<ArtifactSetKey, { kind: 'required'; sets: Set<ArtifactSetKey> }>
  > = {}
  const required1 = (set: ArtifactSetKey) =>
    (requiredOf[set] ??= { kind: 'required', sets: new Set([set]) })
  const excludeOf = new Map<
    string,
    { kind: 'exclude'; sets: Set<ArtifactSetKey> }
  >()
  const excludeFilter = (sets: Set<ArtifactSetKey>) => {
    const key = [...sets].sort().join(',')
    let f = excludeOf.get(key)
    if (!f) excludeOf.set(key, (f = { kind: 'exclude', sets }))
    return f
  }
  /** Whether every slot (index) of `slots` has artifacts of `set` */
  const fits = (slots: number[], set: ArtifactSetKey) =>
    !available ||
    slots.every((j) => available[allArtifactSlotKeys[j]]?.has(set) ?? false)

  function* check(shape: number[]) {
    const used: Set<ArtifactSetKey> = new Set(),
      rainbows: number[] = []
    let groupped: number[][] = []
    for (const i of shape) {
      groupped.push([])
      if (i === 5) rainbows.push(groupped.length - 1)
      else groupped[i].push(groupped.length - 1)
    }
    groupped = groupped
      .filter((v) => v.length)
      .sort((a, b) => b.length - a.length)
    let usableRainbows = rainbows.length

    // Inception.. because js doesn't like functions inside a for-loop
    function* check(i: number): IterableIterator<RequestFilter> {
      if (i === groupped.length) return yield* check_free(0)

      for (const set of artSets) {
        if (used.has(set)) continue
        if (!fits(groupped[i], set)) continue
        const length = groupped[i].length,
          allowedSet = allowedCounts[set as ArtSetExclusionKey]
        let requiredRainbows = 0

        if (allowedSet && !allowedSet.has(length)) {
          // Look ahead and see if we have enough rainbows to fill to the next `allowedSet` if we use the current set
          requiredRainbows =
            (range(length + 1, 5).find((l) => allowedSet.has(l)) ?? 6) - length
          if (requiredRainbows > usableRainbows) continue // Not enough rainbows. Next..
        }

        used.add(set)
        counts[set] = groupped[i].length
        groupped[i].forEach(
          (j) => (result[allArtifactSlotKeys[j]] = required1(set))
        )
        usableRainbows -= requiredRainbows

        yield* check(i + 1)

        usableRainbows += requiredRainbows
        counts[set] = 0
        used.delete(set)
      }
    }
    // We separate filling rainbow slots from groupped slots because it has an entirely
    // different set of rules regarding what can be filled and what states to be kept.
    function* check_free(i: number): IterableIterator<RequestFilter> {
      const remaining = rainbows.length - i,
        isolated: ArtifactSetKey[] = [],
        missing: ArtifactSetKey[] = [],
        rejected: ArtifactSetKey[] = []
      let required = 0
      for (const set of ruled) {
        const mask = allowedMask[set]!,
          count = counts[set]
        // no allowed count within count+1..count+remaining
        if (((mask >> (count + 1)) & ((1 << remaining) - 1)) === 0)
          rejected.push(set)
        else if (!(mask & (1 << count))) {
          let next = count + 1
          while (!(mask & (1 << next))) next++
          required += next - count
          missing.push(set)
          // some count within count..count+remaining not allowed
        } else if ((~mask >> count) & ((1 << (remaining + 1)) - 1))
          isolated.push(set)
      }
      if (required > remaining) return
      if (i === rainbows.length) {
        yield { ...result }
        return
      }
      const slot = [rainbows[i]]
      if (required === remaining) {
        for (const set of missing) {
          if (!fits(slot, set)) continue
          counts[set]++
          result[allArtifactSlotKeys[rainbows[i]]] = required1(set)
          yield* check_free(i + 1)
          counts[set]--
        }
        return
      }
      for (const set of [...isolated, ...missing]) {
        if (!fits(slot, set)) continue
        counts[set]++
        result[allArtifactSlotKeys[rainbows[i]]] = required1(set)
        yield* check_free(i + 1)
        counts[set]--
      }
      const excluded = new Set([...missing, ...rejected, ...isolated])
      // some set the slot has must be left
      if (
        available &&
        [...(available[allArtifactSlotKeys[rainbows[i]]] ?? [])].every((set) =>
          excluded.has(set!)
        )
      )
        return
      result[allArtifactSlotKeys[rainbows[i]]] = excludeFilter(excluded)
      yield* check_free(i + 1)
    }
    yield* check(0)
  }
  for (const shape of shapes) yield* check(shape)
}
