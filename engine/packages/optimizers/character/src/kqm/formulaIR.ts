import type { FormulaTape, OptNode } from '@genshin-optimizer/gi/wr'
import {
  forEachNodes,
  precomputeSource,
  tapeOperations,
} from '@genshin-optimizer/gi/wr'
import type { DagArg, DagStmt } from './analyzeConvex.js'
import type { KqmFormulaDag } from './formulaDag.js'
import { formulaDag } from './formulaDag.js'

export const operations = [
  'read',
  'add',
  'mul',
  'min',
  'max',
  'threshold',
  'res',
  'sum_frac',
] as const

/** Postorder instructions. A read takes a column, other operands and outputs are
 * instruction indices or ~constantIndex. The first nTerms outputs are damage. */
export interface KqmFormulaIR {
  ops: Uint8Array
  starts: Uint32Array
  args: Int32Array
  constants: Float64Array
  outputs: Int32Array
  columns: string[]
}

export function kqmFormulaIR(formulas: OptNode[]): KqmFormulaIR {
  const ids = new Map<OptNode, number>()
  const ref = (node: OptNode) => ids.get(node)!
  const ops: number[] = []
  const starts = [0]
  const args: number[] = []
  const constants: number[] = []
  const columns = new Map<string, number>()
  forEachNodes(
    formulas,
    () => {},
    (node) => {
      if (node.operation === 'const') {
        // precomputeSource stringifies literal -0 as 0.
        ids.set(node, ~constants.length)
        constants.push(node.value === 0 ? 0 : node.value)
        return
      }
      ids.set(node, ops.length)
      ops.push(operations.indexOf(node.operation))
      if (node.operation === 'read') {
        const key = node.path[1]
        if (!columns.has(key)) columns.set(key, columns.size)
        args.push(columns.get(key)!)
      } else {
        for (const operand of node.operands) args.push(ref(operand))
      }
      starts.push(args.length)
    }
  )
  return {
    ops: Uint8Array.from(ops),
    starts: Uint32Array.from(starts),
    args: Int32Array.from(args),
    constants: Float64Array.from(constants),
    outputs: Int32Array.from(formulas, ref),
    columns: [...columns.keys()],
  }
}

/** `graph` for stats in another order: `placeOf` a stat in `columns`, which has all it reads */
export function graphReading(
  graph: KqmFormulaIR,
  columns: string[],
  placeOf: (column: string) => number
): KqmFormulaIR {
  const args = graph.args.slice()
  const read = operations.indexOf('read')
  for (const [step, op] of graph.ops.entries())
    if (op === read) {
      const at = graph.starts[step]
      args[at] = placeOf(graph.columns[args[at]])
    }
  return { ...graph, args, columns }
}

/** By a tape's operation: ours (-1: a constant, which is no instruction here) */
const ofTape = tapeOperations.map((op) =>
  op === 'const' ? -1 : operations.indexOf(op)
)

/** These steps of a tape, with the steps they need, as a graph */
export function tapeFormulaIR(
  tape: FormulaTape,
  outputs: readonly number[]
): KqmFormulaIR {
  const read = tapeOperations.indexOf('read')
  const { starts, args } = tape
  const used = new Uint8Array(tape.size)
  for (const id of outputs) used[id] = 1
  let steps = 0
  let operandCount = 0
  let constantCount = 0
  for (let id = tape.size - 1; id >= 0; id--) {
    if (!used[id]) continue
    if (ofTape[tape.ops[id]] < 0) {
      constantCount++
      continue
    }
    steps++
    operandCount += starts[id + 1] - starts[id]
    if (tape.ops[id] !== read)
      for (let i = starts[id]; i < starts[id + 1]; i++) used[args[i]] = 1
  }
  const graph: KqmFormulaIR = {
    ops: new Uint8Array(steps),
    starts: new Uint32Array(steps + 1),
    args: new Int32Array(operandCount),
    constants: new Float64Array(constantCount),
    outputs: new Int32Array(outputs.length),
    columns: [],
  }
  /** Where each step went */
  const places = new Int32Array(tape.size)
  const columns = new Map<number, number>()
  let step = 0
  let operand = 0
  let known = 0
  for (let id = 0; id < tape.size; id++) {
    if (!used[id]) continue
    const code = ofTape[tape.ops[id]]
    if (code < 0) {
      graph.constants[known] = tape.values[id]
      places[id] = ~known++
      continue
    }
    if (tape.ops[id] === read) {
      const from = args[starts[id]]
      let column = columns.get(from)
      if (column === undefined) {
        column = graph.columns.push(tape.columns[from]) - 1
        columns.set(from, column)
      }
      graph.args[operand++] = column
    } else
      for (let i = starts[id]; i < starts[id + 1]; i++)
        graph.args[operand++] = places[args[i]]
    graph.ops[step] = code
    places[id] = step++
    graph.starts[step] = operand
  }
  outputs.forEach((id, i) => {
    graph.outputs[i] = places[id]
  })
  return graph
}

const appended = <T extends Uint8Array | Uint32Array | Int32Array>(
  to: T,
  value: number
): T => {
  const longer = new (to.constructor as new (length: number) => T)(
    to.length + 1
  )
  longer.set(to)
  longer[to.length] = value
  return longer
}

/** `ir` with one more output: the amount of a stat that the artifacts give */
export function withStatOutput(ir: KqmFormulaIR, key: string): KqmFormulaIR {
  const read = operations.indexOf('read')
  const known = ir.columns.indexOf(key)
  const column = known < 0 ? ir.columns.length : known
  let step = ir.ops.findIndex(
    (op, i) => op === read && ir.args[ir.starts[i]] === column
  )
  if (step >= 0) return { ...ir, outputs: appended(ir.outputs, step) }
  step = ir.ops.length
  return {
    ...ir,
    ops: appended(ir.ops, read),
    starts: appended(ir.starts, ir.args.length + 1),
    args: appended(ir.args, column),
    outputs: appended(ir.outputs, step),
    columns: known < 0 ? [...ir.columns, key] : ir.columns,
  }
}

function operands<T>(ir: KqmFormulaIR, i: number, ref: (id: number) => T): T[] {
  const result: T[] = []
  for (let j = ir.starts[i]; j < ir.starts[i + 1]; j++)
    result.push(ref(ir.args[j]))
  return result
}

/** The instructions these outputs need, in order */
function stepsOf(ir: KqmFormulaIR, outputs: Int32Array): number[] {
  const { ops, starts, args } = ir
  const used = new Uint8Array(ops.length)
  for (const id of outputs) if (id >= 0) used[id] = 1
  const steps: number[] = []
  for (let i = ops.length - 1; i >= 0; i--) {
    if (!used[i]) continue
    steps.push(i)
    if (operations[ops[i]] === 'read') continue
    for (let j = starts[i]; j < starts[i + 1]; j++)
      if (args[j] >= 0) used[args[j]] = 1
  }
  return steps.reverse()
}

const [READ, ADD, MUL, MIN, MAX, THRESHOLD, RES] = operations.keys()

/**
 * The outputs (or some of them) for stats in `columns` order, an instruction at a time: for a
 * value now and then. The instructions are numbers in a row (operation, result, how many operands,
 * the operands), the constants after the results.
 */
export function graphValues(
  ir: KqmFormulaIR,
  outputs: Int32Array = ir.outputs
): (stats: Float64Array) => Float64Array {
  const { ops, starts, args, constants } = ir
  const place = (id: number) => (id < 0 ? ops.length + ~id : id)
  const steps = stepsOf(ir, outputs)
  const size = steps.reduce((sum, i) => sum + 3 + starts[i + 1] - starts[i], 0)
  const code = new Int32Array(size)
  let length = 0
  for (const i of steps) {
    const op = ops[i]
    const start = starts[i]
    const end = starts[i + 1]
    code[length++] = op
    code[length++] = i
    code[length++] = end - start
    for (let j = start; j < end; j++)
      code[length++] = op === READ ? args[j] : place(args[j])
  }
  const values = new Float64Array(ops.length + constants.length)
  values.set(constants, ops.length)
  const places = Int32Array.from(outputs, place)
  return (stats) => {
    for (let at = 0; at < size; ) {
      const op = code[at]
      const to = code[at + 1]
      const end = at + 3 + code[at + 2]
      let j = at + 3
      let value: number
      if (op === MUL) {
        value = 1
        while (j < end) value *= values[code[j++]]
      } else if (op === ADD) {
        value = 0
        while (j < end) value += values[code[j++]]
      } else if (op === READ) value = stats[code[j]]
      else if (op === MIN) {
        value = Number.POSITIVE_INFINITY
        while (j < end) value = Math.min(value, values[code[j++]])
      } else if (op === MAX) {
        value = Number.NEGATIVE_INFINITY
        while (j < end) value = Math.max(value, values[code[j++]])
      } else if (op === THRESHOLD)
        value =
          values[code[j]] >= values[code[j + 1]]
            ? values[code[j + 2]]
            : values[code[j + 3]]
      else if (op === RES) {
        const res = values[code[j]]
        value =
          res < 0 ? 1 - res / 2 : res >= 0.75 ? 1 / (res * 4 + 1) : 1 - res
      } else {
        const part = values[code[j]]
        value = part / (part + values[code[j + 1]])
      }
      values[to] = value
      at = end
    }
    const out = new Float64Array(places.length)
    for (let i = 0; i < places.length; i++) out[i] = values[places[i]]
    return out
  }
}

// Expand only for exact searches. Preserve the parser's conservative failure on nonfinite literals.
export function analysisDag(
  ir: KqmFormulaIR,
  nTerms: number
): KqmFormulaDag | undefined {
  if (!ir.constants.every(Number.isFinite)) return
  const ref = (id: number): DagArg =>
    id < 0 ? { kind: 'const', value: ir.constants[~id] } : { kind: 'ref', id }
  const stmts = Array.from(ir.ops, (code, i): DagStmt => {
    const op = operations[code]
    if (op === 'read') return { op, col: ir.args[ir.starts[i]] }
    const args = operands(ir, i, ref)
    switch (op) {
      case 'threshold': {
        const [val, thr, pass, fail] = args
        return { op, val, thr, pass, fail }
      }
      case 'sum_frac':
        return { op, a: args[0], b: args[1] }
      case 'res':
        return { op, arg: args[0] }
      default:
        return { op, args }
    }
  })
  return formulaDag(stmts, Array.from(ir.outputs, ref), ir.columns, nTerms)
}

/** A parsed formula as a graph */
export function graphOfDag(dag: KqmFormulaDag): KqmFormulaIR {
  const args: number[] = []
  const starts = [0]
  const constants: number[] = []
  const ref = (arg: DagArg) =>
    arg.kind === 'ref' ? arg.id : ~(constants.push(arg.value) - 1)
  const operandsOf = (s: DagStmt): number[] => {
    switch (s.op) {
      case 'read':
        return [s.col]
      case 'threshold':
        return [s.val, s.thr, s.pass, s.fail].map(ref)
      case 'sum_frac':
        return [s.a, s.b].map(ref)
      case 'res':
        return [ref(s.arg)]
      default:
        return s.args.map(ref)
    }
  }
  for (const s of dag.stmts) {
    args.push(...operandsOf(s))
    starts.push(args.length)
  }
  const outputs = dag.outputs.map(ref)
  return {
    ops: Uint8Array.from(dag.stmts, (s) => operations.indexOf(s.op)),
    starts: Uint32Array.from(starts),
    args: Int32Array.from(args),
    constants: Float64Array.from(constants),
    outputs: Int32Array.from(outputs),
    columns: [...dag.columns],
  }
}

// Reuse the original JS compiler only when requested or when Wasm is unavailable.
export function referenceSource(ir: KqmFormulaIR): string {
  const nodes: OptNode[] = []
  const ref = (id: number): OptNode =>
    id < 0
      ? {
          operation: 'const',
          type: 'number',
          operands: [],
          value: ir.constants[~id],
        }
      : nodes[id]
  ir.ops.forEach((code, i) => {
    const operation = operations[code]
    if (operation === 'read') {
      const key = ir.columns[ir.args[ir.starts[i]]]
      nodes.push({ operation, type: 'number', operands: [], path: ['', key] })
    } else {
      const args = operands(ir, i, ref)
      if (operation === 'threshold') {
        const [x, y, pass, fail] = args
        nodes.push({ operation, operands: [x, y, pass, fail] })
      } else nodes.push({ operation, operands: args })
    }
  })
  return precomputeSource(Array.from(ir.outputs, ref), {}, (r) => r.path[1], 1)
}
