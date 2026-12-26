import type { RotationWordStep } from '@genshin-optimizer/engine/sim'
import { actionWords, repeatOf } from './rotationWordParts'
import { wrapped } from './rotationWriting'

/*
 * Two changes of one rotation put together: what a search found out about a change is worth trying
 * on the rotation another change led to, and several good ones at once
 */

/** A range of a list replaced by other items */
interface Change<T> {
  from: number
  to: number
  as: T[]
}

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i])

/** The changes that make `b` of `a`, the fewest (by their longest common subsequence) */
export function changesTo<T>(a: readonly T[], b: readonly T[]): Change<T>[] {
  // (most differ in a word or two: what they start and end with is quickly told)
  const most = Math.min(a.length, b.length)
  let head = 0
  while (head < most && a[head] === b[head]) head++
  let tail = 0
  while (
    tail < most - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  )
    tail++
  return coreChanges(
    a.slice(head, a.length - tail),
    b.slice(head, b.length - tail)
  ).map(({ from, to, as }) => ({ from: from + head, to: to + head, as }))
}

function coreChanges<T>(a: readonly T[], b: readonly T[]): Change<T>[] {
  const n = a.length
  const m = b.length
  const common = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      common[i][j] =
        a[i] === b[j]
          ? common[i + 1][j + 1] + 1
          : Math.max(common[i + 1][j], common[i][j + 1])
  const changes: Change<T>[] = []
  let i = 0
  let j = 0
  const alike = () => i < n && j < m && a[i] === b[j]
  while (i < n || j < m) {
    if (alike()) {
      i++
      j++
      continue
    }
    const from = i
    const at = j
    while ((i < n || j < m) && !alike())
      if (j >= m || (i < n && common[i + 1][j] >= common[i][j + 1])) i++
      else j++
    changes.push({ from, to: i, as: b.slice(at, j) })
  }
  return changes
}

/**
 * `base` with what `a` and what `b` change of it; undefined where they change the same place,
 * unless `both` makes one of what each has in place of the same items
 */
function mergeLists<T>(
  base: readonly T[],
  a: readonly T[],
  b: readonly T[],
  both?: (was: T[], a: T[], b: T[]) => T[] | undefined
): T[] | undefined {
  const changes: (Change<T> & { by: string })[] = []
  for (const change of [
    ...changesTo(base, a).map((c) => ({ ...c, by: 'a' })),
    ...changesTo(base, b).map((c) => ({ ...c, by: 'b' })),
  ].sort((x, y) => x.from - y.from || x.to - y.to)) {
    const { from, to, by } = change
    const last = changes[changes.length - 1]
    if (last && last.by !== by && last.from === from && last.to === to) {
      const [ofA, ofB] = by === 'b' ? [last, change] : [change, last]
      const as = to > from && both?.(base.slice(from, to), ofA.as, ofB.as)
      if (!as) return undefined
      changes[changes.length - 1] = { from, to, as, by: 'both' }
    } else changes.push(change)
  }
  const merged: T[] = []
  let at = 0
  let last: (typeof changes)[number] | undefined
  for (const change of changes) {
    if (change.from < at) return undefined
    // (both put something at the same place: which goes first is anyone's guess)
    if (last && last.by !== change.by && change.from === last.from)
      return undefined
    merged.push(...base.slice(at, change.from), ...change.as)
    at = change.to
    last = change
  }
  return [...merged, ...base.slice(at)]
}

/**
 * A repeated combo that two changes make something else of: repeated more or less often by one with
 * the words of the other, else both, copy by copy
 */
function mergeGroups(was: string[], a: string[], b: string[]) {
  const [group, inA, inB] = [was, a, b].map((words) =>
    words.length === 1 ? repeatOf(words[0]) : undefined
  )
  if (group && inA && inB) {
    const isRepeats = [inA, inB].map((own) => own.inner === group.inner)
    if (isRepeats.every(Boolean)) return undefined
    if (isRepeats[0] && inB.times === group.times)
      return [`${inA.times}[${inB.inner}]`]
    if (isRepeats[1] && inA.times === group.times)
      return [`${inB.times}[${inA.inner}]`]
  }
  return mergeLists(actionWords(was), actionWords(a), actionWords(b))
}

/** A visit's words with two changes of them, wherever in a repeated combo they are */
function mergeWords(
  base: readonly string[],
  a: readonly string[],
  b: readonly string[]
): string[] | undefined {
  let clash = false
  const words =
    mergeLists(base, a, b, (...parts) => {
      const both = mergeGroups(...parts)
      clash ||= !both
      return both
    }) ??
    (clash
      ? undefined
      : mergeLists(actionWords(base), actionWords(a), actionWords(b)))
  const merged = words && wrapped(words)
  return merged && !same(merged, wrapped(base)) ? merged : undefined
}

const loopsBack = (steps: readonly RotationWordStep[]) =>
  !steps[steps.length - 1]?.words.length

/** Each step's name: its member and which of the member's visits it is */
function visitIds(steps: readonly RotationWordStep[]) {
  const visits = new Map<string, number>()
  return steps.map(({ characterKey }) => {
    const nth = (visits.get(characterKey) ?? 0) + 1
    visits.set(characterKey, nth)
    return `${characterKey} ${nth}`
  })
}

/**
 * `base` with what `a` changes of it and what `b` does, or undefined when they change the same
 * thing. Steps are told apart by member and visit, so a step moved takes a change of its words
 * along; the loop back goes to whoever plays first.
 */
export function mergeRotations(
  base: readonly RotationWordStep[],
  a: readonly RotationWordStep[],
  b: readonly RotationWordStep[]
): RotationWordStep[] | undefined {
  const cut = (steps: readonly RotationWordStep[]) =>
    loopsBack(steps) ? steps.slice(0, -1) : steps
  const versions = [base, a, b].map((steps) => {
    const own = cut(steps)
    const ids = visitIds(own)
    return { ids, byId: new Map(ids.map((id, i) => [id, own[i]])) }
  })
  const [was, inA, inB] = versions
  const order = same(was.ids, inA.ids)
    ? inB.ids
    : same(was.ids, inB.ids)
      ? inA.ids
      : mergeLists(was.ids, inA.ids, inB.ids)
  if (!order?.length || new Set(order).size !== order.length) return undefined
  const merged: RotationWordStep[] = []
  for (const id of order) {
    const step = was.byId.get(id)
    const [x, y] = [inA.byId.get(id), inB.byId.get(id)]
    if (!step || !x || !y) {
      // (a visit one of them adds, as it is; one it leaves out and the other changes is a clash)
      const own = x ?? y ?? step
      const other = step ? step : x && y ? y : own
      if (!own || !other || !same(own.words, other.words)) return undefined
      merged.push(own)
      continue
    }
    if (same(x.words, step.words)) merged.push(y)
    else if (same(y.words, step.words) || same(x.words, y.words)) merged.push(x)
    else {
      const words = mergeWords(step.words, x.words, y.words)
      if (!words?.length) return undefined
      merged.push({ ...step, words })
    }
  }
  const [{ characterKey, name }] = merged
  return loopsBack(base)
    ? [...merged, { characterKey, name, words: [] }]
    : merged
}

/**
 * `a` with the one visit that `b` plays another way than `base` as `b` has it, whatever `a` made of
 * it; undefined when `b` changes anything else, or `a` has no such visit
 */
export function withVisitOf(
  base: readonly RotationWordStep[],
  a: readonly RotationWordStep[],
  b: readonly RotationWordStep[]
): RotationWordStep[] | undefined {
  const [was, inA, inB] = [base, a, b].map(visitIds)
  if (!same(was, inB)) return undefined
  const changed = base.flatMap((step, i) =>
    same(step.words, b[i].words) ? [] : [i]
  )
  const at = inA.indexOf(was[changed[0]])
  if (changed.length !== 1 || at < 0) return undefined
  return a.map((step, i) =>
    i === at ? { ...step, words: b[changed[0]].words } : step
  )
}
