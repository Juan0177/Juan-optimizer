import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import type { SetPlan } from './setPlans'
import { allSlots, SLOTS } from './setPlans'
import { setRuleOf } from './setRules'
import type { WholeTeam } from './wholeTeam'

/**
 * Each member optimized with the pieces it may wear in rows, slot by slot and a set at a time, and
 * the stats each gives it
 */
export function createWearers({ keepsRules, own, pieces }: WholeTeam) {
  return own.map((member, m) => {
    const { gives, ruled, rules, setColumns, slots, steps } = member
    const setKeys = [...setColumns.keys()]
    const places = new Map(setKeys.map((key, set) => [key, set]))
    const setOf = (i: number) => places.get(pieces[i].setKey)!
    const rows = Int32Array.from(
      slots.flatMap((slot) => [...slot].sort((x, y) => setOf(x) - setOf(y)))
    )
    const from = [0]
    for (const slot of slots) from.push(from[from.length - 1] + slot.length)
    const sets = Int32Array.from(rows, setOf)

    const live = Int32Array.from(steps, ([column]) => column)
    const width = live.length
    const stats = new Float64Array(rows.length * width)
    const average = new Float64Array(width)
    for (let s = 0; s < SLOTS; s++)
      for (let r = from[s]; r < from[s + 1]; r++) {
        const { at, values } = gives.get(rows[r])!
        for (const [q, column] of at.entries()) {
          const j = live.indexOf(column)
          if (j < 0) continue
          stats[r * width + j] = values[q]
          average[j] += values[q] / (from[s + 1] - from[s])
        }
      }

    const groups = new Int32Array(SLOTS * setKeys.length + 1)
    for (let s = 0, r = 0; s < SLOTS; s++)
      for (let set = 0; set < setKeys.length; set++) {
        while (r < from[s + 1] && sets[r] === set) r++
        groups[s * setKeys.length + set + 1] = r
      }

    return {
      m,
      /** The piece (its place in `pieces`) of each row, and the row of each piece */
      rows,
      rowOf: new Map([...rows].map((i, r) => [i, r])),
      /** Where the rows of each slot start */
      from,
      /** The set of each row, its place in `setKeys` */
      sets,
      setKeys,
      setColumns: [...setColumns.values()],
      /** Where the rows of each set start: all sets of a slot, then those of the next */
      groups,
      /** The slots each set has a piece for */
      slotsWith: setKeys.map(
        (_, set) =>
          new Set(
            allSlots.filter((s) => {
              const g = s * setKeys.length + set
              return groups[g + 1] > groups[g]
            })
          )
      ),
      /** The columns of the stats the pieces give, `width` of them, and what each row gives */
      live,
      width,
      stats,
      /** A usual piece in each slot */
      average,
      /** What each row counts for (`createPieceRanks`) */
      weights: new Float64Array(rows.length),
      allowed: ruled
        ? (arts: readonly Pick<ICachedArtifact, 'setKey'>[]) =>
            keepsRules(m, arts)
        : undefined,
      keeps: setRuleOf(setKeys, rules),
      /** With set rules: the most pieces of each set they allow */
      caps: ruled
        ? Int8Array.from(setKeys, (setKey) => {
            let most = 1
            for (let n = 2; n <= SLOTS; n++)
              if (keepsRules(m, Array(n).fill({ setKey }))) most = n
            return most
          })
        : undefined,
      /** The sets worth a look, once asked for */
      plans: undefined as readonly SetPlan[] | undefined,
    }
  })
}
export type Wearer = ReturnType<typeof createWearers>[number]

/** The stats some rows give together (-1: an empty slot) */
export const statsOfRows = (
  { stats, width }: Wearer,
  rows: readonly number[],
  into = new Float64Array(width)
) => {
  into.fill(0)
  for (const r of rows)
    if (r >= 0) for (let j = 0; j < width; j++) into[j] += stats[r * width + j]
  return into
}
