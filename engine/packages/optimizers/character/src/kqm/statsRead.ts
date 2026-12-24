import { allMainStatKeys, allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { KqmFormulaIR } from './formulaIR.js'
import { operations } from './formulaIR.js'

/** The stats an artifact can have, as bits: the substats first, in `allSubstatKeys` order */
const ARTIFACT_STATS: readonly string[] = [
  ...new Set<string>([...allSubstatKeys, ...allMainStatKeys]),
]
const BITS = new Map(ARTIFACT_STATS.map((key, i) => [key, 1 << i]))

/** The bit of a stat an artifact can have (0: a set, or another stat) */
export const statBit = (key: string) => BITS.get(key) ?? 0

/** How much of the damage passes enemy RES */
export function throughRes(res: number): number {
  if (res < 0) return 1 - res / 2
  if (res >= 0.75) return 1 / (res * 4 + 1)
  return 1 - res
}

/**
 * The stats artifacts give (`statBit`) that the damage and the requirements hang on with the sets
 * in `stats`, whatever those stats are: what only another set's effect reads is not among them
 */
export function statsRead(
  { ops, starts, args, constants, outputs, columns }: KqmFormulaIR,
  nTerms: number,
  stats: Float64Array
): { damage: number; needs: number } {
  const bits = columns.map(statBit)
  /** What each instruction hangs on, and its value where that is nothing */
  const read = new Int32Array(ops.length)
  const values = new Float64Array(ops.length)
  const readBy = (id: number) => (id < 0 ? 0 : read[id])
  const numberOf = (id: number) => (id < 0 ? constants[~id] : values[id])
  for (let i = 0; i < ops.length; i++) {
    const start = starts[i]
    const end = starts[i + 1]
    const x = args[start]
    const op = operations[ops[i]]
    if (op === 'read') {
      read[i] = bits[x]
      values[i] = stats[x]
      continue
    }
    if (op === 'threshold' && !readBy(x) && !readBy(args[start + 1])) {
      const met = numberOf(x) >= numberOf(args[start + 1])
      const chosen = args[start + (met ? 2 : 3)]
      read[i] = readBy(chosen)
      values[i] = numberOf(chosen)
      continue
    }
    let hangs = 0
    let sum = 0
    let product = 1
    let least = Number.POSITIVE_INFINITY
    let most = Number.NEGATIVE_INFINITY
    for (let j = start; j < end; j++) {
      const by = readBy(args[j])
      hangs |= by
      if (by) continue
      const value = numberOf(args[j])
      sum += value
      product *= value
      least = Math.min(least, value)
      most = Math.max(most, value)
    }
    read[i] = op === 'mul' && !product ? 0 : hangs
    if (op === 'add') values[i] = sum
    else if (op === 'mul') values[i] = product
    else if (op === 'min') values[i] = least
    else if (op === 'max') values[i] = most
    else if (op === 'res') values[i] = throughRes(sum)
    else if (op === 'sum_frac') values[i] = numberOf(x) / sum
  }
  let damage = 0
  let needs = 0
  outputs.forEach((id, i) => {
    if (i < nTerms) damage |= readBy(id)
    else needs |= readBy(id)
  })
  return { damage, needs }
}
