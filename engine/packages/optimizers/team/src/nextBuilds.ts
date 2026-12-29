import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { kqmFormulaIR, kqmProblem } from '@genshin-optimizer/gi/solver'
import type { SearchProblem, SeedBuild } from './searchProblem'
import { missOf, pacer } from './searchProblem'

type Worn = readonly Pick<ICachedArtifact, 'setKey'>[]

/** The sets a build has a bonus of: 2 pieces or more, at 2 or 4 */
const bonusesOf = (arts: Worn) => {
  const counts = new Map<string, number>()
  for (const { setKey } of arts)
    counts.set(setKey, (counts.get(setKey) ?? 0) + 1)
  return [...counts]
    .filter(([, n]) => n >= 2)
    .map(([setKey, n]) => ({ setKey, n: n >= 4 ? 4 : 2 }))
}
const bonusKey = (arts: Worn) =>
  bonusesOf(arts)
    .map(({ setKey, n }) => `${setKey}${n}`)
    .sort()
    .join()

/** Whether a build has the same set bonuses as `arts` */
export function wearsSetsOf(arts: Worn) {
  const own = bonusKey(arts)
  return (build: Worn) => bonusKey(build) === own
}

/**
 * Pieces of a slot tried along with another slot's, of each set the build has a bonus of and of the
 * others: by damage, and by each requirement
 */
const PAIRED = 10
const PAIRED_BY_NEED = 5
/** A build this close to its requirements is a step on the way to ones that meet them */
const CLOSE = 0.1

interface Known {
  build: number[]
  value: number
  tried?: boolean
}

/**
 * The best `count` builds of `problem` around `from` (one of them), the best first. From each build
 * known, every piece is tried in its slot, and the likely ones in two slots at once (a requirement
 * one piece gives up, another makes up for); again from each one that is among the best, until none
 * is new. Near enough, not a proof: it can miss one that takes three other pieces at once. A build
 * with an empty slot has none.
 */
export async function nextBuilds(
  problem: SearchProblem,
  from: readonly ICachedArtifact[],
  count: number,
  isCancelled: () => boolean = () => false
): Promise<SeedBuild[]> {
  const { objective, constraints, values } = problem
  const own = new Map(from.map((art) => [art.slotKey, art]))
  if (count < 1 || own.size < allArtifactSlotKeys.length) return []
  const pace = pacer()
  const formulas = [objective, ...constraints.map((c) => c.value)]
  // (compiled: by default `valuesAt` walks the formulas, some 20 times slower)
  const { columns, columnOf, valuesAt } = kqmProblem(
    {
      graph: kqmFormulaIR(formulas),
      nTerms: formulas.length,
      mins: [],
      scales: [],
    },
    'auto',
    'javascript'
  )
  const width = columns.length
  const mins = constraints.map((c) => c.min)

  const setKeys = [
    ...new Set<string>([...problem.arts, ...from].map((art) => art.setKey)),
  ]
  const allowed = problem.rules?.(setKeys)
  const isSet = new Uint8Array(width)
  for (const setKey of setKeys) {
    const k = columnOf(setKey)
    if (k >= 0) isSet[k] = 1
  }

  const pieces: ICachedArtifact[] = []
  const sets: number[] = []
  const stats: Float64Array[] = []
  const inSlot = allArtifactSlotKeys.map((slotKey) => {
    const mine = own.get(slotKey)!
    const others = problem.arts.filter(
      (art) => art.slotKey === slotKey && art.id !== mine.id
    )
    return [mine, ...others].map((art) => {
      const row = new Float64Array(width)
      const given = values(art)
      for (const key in given) {
        const k = columnOf(key)
        if (k >= 0) row[k] = given[key]
      }
      stats.push(row)
      sets.push(setKeys.indexOf(art.setKey))
      return pieces.push(art) - 1
    })
  })

  const known: Known[] = []
  /** Builds that just miss a requirement, worth more than the last of `known` */
  const close: Known[] = []
  const seen = new Set<string>()
  const lastOf = (list: Known[]) =>
    list.length < count ? Number.NEGATIVE_INFINITY : list[count - 1].value
  const offer = (build: () => number[], at: Float64Array) => {
    const value = at[0]
    if (!(value > lastOf(known))) return
    let miss = 0
    for (let c = 0; c < mins.length; c++) miss += missOf(at[c + 1], mins[c])
    const list = miss === 0 ? known : close
    if (miss > CLOSE || !(value > lastOf(list))) return
    const next = build()
    const key = next.join()
    if (seen.has(key)) return
    seen.add(key)
    if (allowed && !allowed(next.map((i) => sets[i]))) return
    const place = list.findIndex((k) => k.value < value)
    list.splice(place < 0 ? list.length : place, 0, { build: next, value })
    list.length = Math.min(list.length, count)
  }

  const point = new Float64Array(width)
  const without = new Float64Array(width)
  const swapsOf = (build: readonly number[]) => {
    const swapped = (slots: readonly number[], put: readonly number[]) => () =>
      build.map((i, s) => {
        const at = slots.indexOf(s)
        return at < 0 ? i : put[at]
      })
    const sumBut = (slots: readonly number[]) => {
      without.fill(0)
      for (const [s, i] of build.entries())
        if (!slots.includes(s))
          for (let k = 0; k < width; k++) without[k] += stats[i][k]
    }
    const worn = build.map((i) => pieces[i])
    const bonuses = new Set(bonusesOf(worn).map(({ setKey }) => setKey))
    const likely = inSlot.map((list, s) => {
      sumBut([s])
      const mine = stats[build[s]]
      const groups = new Map<string, { i: number; at: Float64Array }[]>()
      for (const i of list) {
        for (let k = 0; k < width; k++) point[k] = without[k] + stats[i][k]
        offer(swapped([s], [i]), valuesAt(point))
        // (by its stats alone: another slot's piece can make up for a set bonus it breaks)
        for (let k = 0; k < width; k++)
          if (isSet[k]) point[k] = without[k] + mine[k]
        const { setKey } = pieces[i]
        const group = bonuses.has(setKey) ? setKey : ''
        const scored = { i, at: valuesAt(point).slice() }
        const those = groups.get(group)
        if (those) those.push(scored)
        else groups.set(group, [scored])
      }
      const picked = new Set<number>()
      for (const group of groups.values())
        for (const [term, most] of [
          [0, PAIRED],
          ...mins.map((_, c) => [c + 1, PAIRED_BY_NEED]),
        ])
          for (const { i } of group
            .sort((x, y) => y.at[term] - x.at[term])
            .slice(0, most))
            picked.add(i)
      return [...picked]
    })
    for (let a = 0; a < likely.length; a++)
      for (let b = a + 1; b < likely.length; b++) {
        sumBut([a, b])
        for (const i of likely[a])
          for (const j of likely[b]) {
            for (let k = 0; k < width; k++)
              point[k] = without[k] + stats[i][k] + stats[j][k]
            offer(swapped([a, b], [i, j]), valuesAt(point))
          }
      }
  }

  swapsOf(inSlot.map(([mine]) => mine))
  for (;;) {
    await pace()
    if (isCancelled()) return []
    const next =
      known.find((k) => !k.tried) ??
      close.find((k) => !k.tried && k.value > lastOf(known))
    if (!next) break
    next.tried = true
    swapsOf(next.build)
  }
  // (builds worth the same: in the same order whichever one the search starts from)
  const worth = (value: number) => Number(value.toPrecision(10))
  const idsOf = (arts: readonly ICachedArtifact[]) =>
    arts.map((a) => a.id).join()
  return known
    .map(({ build, value }) => ({
      arts: build.map((i) => pieces[i]),
      value,
      feasible: true,
    }))
    .sort(
      (a, b) =>
        worth(b.value) - worth(a.value) ||
        (idsOf(a.arts) < idsOf(b.arts) ? -1 : 1)
    )
}
