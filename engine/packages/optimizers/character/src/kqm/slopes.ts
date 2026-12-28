import type { KqmFormulaIR } from './formulaIR.js'
import { operations } from './formulaIR.js'

const [READ, ADD, MUL, MIN, MAX, THRESHOLD, RES, SHARE] = operations.keys()

/**
 * `ir` with more outputs: how much each of its outputs changes with each of these columns (for the
 * first output all of them, then for the next). All of them take a few times what the outputs
 * alone do, however many columns: each instruction passes on what its result counts for to its
 * operands, the last one first. (Where a threshold is passed, a slope says nothing of the step.)
 */
export function withSlopes(
  ir: KqmFormulaIR,
  by: readonly number[]
): KqmFormulaIR {
  const ops = Array.from(ir.ops)
  const starts = Array.from(ir.starts)
  const args = Array.from(ir.args)
  const constants = Array.from(ir.constants)
  const constant = (value: number) => ~(constants.push(value) - 1)
  const zero = constant(0)
  const one = constant(1)
  const step = (op: number, operands: readonly number[]) => {
    args.push(...operands)
    starts.push(args.length)
    return ops.push(op) - 1
  }
  const times = (factors: readonly number[]) => {
    const rest = factors.filter((id) => id !== one)
    if (rest.includes(zero)) return zero
    return rest.length > 1 ? step(MUL, rest) : (rest[0] ?? one)
  }
  const size = ir.ops.length
  const operandsOf = (i: number) =>
    Array.from(ir.args.subarray(ir.starts[i], ir.starts[i + 1]))

  const wanted = new Map(by.map((column, j) => [column, j]))
  /** Whether a result hangs on one of the columns */
  const varies = new Uint8Array(size)
  const isVaried = (id: number) => id >= 0 && varies[id] === 1
  for (let i = 0; i < size; i++)
    varies[i] = Number(
      ir.ops[i] === READ
        ? wanted.has(ir.args[ir.starts[i]])
        : operandsOf(i).some(isVaried)
    )
  const inverses = new Map<number, number>()
  /** 1 over the sum of an instruction's two operands */
  const inverseOf = (i: number, operands: readonly number[]) => {
    let inverse = inverses.get(i)
    if (inverse === undefined) {
      inverse = step(SHARE, [one, step(ADD, [...operands, constant(-1)])])
      inverses.set(i, inverse)
    }
    return inverse
  }
  /** What the operands of an instruction count for, when its result counts for `share` */
  const passOn = (
    i: number,
    share: number,
    give: (id: number, share: number) => void
  ) => {
    const operands = operandsOf(i)
    const varied = operands.filter(isVaried)
    switch (ir.ops[i]) {
      case ADD:
        for (const id of varied) give(id, share)
        break
      case MUL: {
        const rest = times([share, ...operands.filter((id) => !isVaried(id))])
        for (const [k, id] of varied.entries())
          give(id, times([rest, ...varied.filter((_, n) => n !== k)]))
        break
      }
      case MIN:
        for (const id of varied) give(id, step(THRESHOLD, [i, id, share, zero]))
        break
      case MAX:
        for (const id of varied) give(id, step(THRESHOLD, [id, i, share, zero]))
        break
      case THRESHOLD: {
        const [value, least, pass, fail] = operands
        if (isVaried(pass))
          give(pass, step(THRESHOLD, [value, least, share, zero]))
        if (isVaried(fail))
          give(fail, step(THRESHOLD, [value, least, zero, share]))
        break
      }
      case RES: {
        // (1 - x/2 below 0, 1 / (4x + 1) from 0.75, else 1 - x)
        const [x] = operands
        const high = step(MUL, [constant(-4), i, i])
        const above = step(THRESHOLD, [x, constant(0.75), high, constant(-1)])
        const slope = step(THRESHOLD, [x, zero, above, constant(-0.5)])
        give(x, times([share, slope]))
        break
      }
      default: {
        // x / (x + c)
        const [x, c] = operands
        const inverse = times([share, inverseOf(i, operands)])
        if (isVaried(x)) {
          const other = step(ADD, [one, step(MUL, [constant(-1), i])])
          give(x, times([inverse, other]))
        }
        if (isVaried(c)) give(c, times([inverse, i, constant(-1)]))
      }
    }
  }

  const outputs = Array.from(ir.outputs)
  for (const output of ir.outputs) {
    const shares = new Map<number, number[]>()
    const found = by.map((): number[] => [])
    if (isVaried(output)) shares.set(output, [one])
    for (let i = output; i >= 0; i--) {
      const parts = shares.get(i)
      if (!parts) continue
      const share = parts.length > 1 ? step(ADD, parts) : parts[0]
      if (ir.ops[i] === READ) {
        found[wanted.get(ir.args[ir.starts[i]])!].push(share)
        continue
      }
      passOn(i, share, (id, part) => {
        if (part === zero) return
        const had = shares.get(id)
        if (had) had.push(part)
        else shares.set(id, [part])
      })
    }
    for (const parts of found)
      outputs.push(parts.length > 1 ? step(ADD, parts) : (parts[0] ?? zero))
  }
  return {
    ops: Uint8Array.from(ops),
    starts: Uint32Array.from(starts),
    args: Int32Array.from(args),
    constants: Float64Array.from(constants),
    outputs: Int32Array.from(outputs),
    columns: ir.columns,
  }
}
