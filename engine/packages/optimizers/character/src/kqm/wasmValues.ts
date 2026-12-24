import type { KqmFormulaIR } from './formulaIR.js'
import { operations } from './formulaIR.js'
import type { WasmCode, WasmMath } from './wasmCode.js'
import { getLocal, setLocal, teeLocal } from './wasmCode.js'

/** The operations of any number of operands, and what each is of none */
export const NOTHING = {
  add: 0,
  mul: 1,
  min: Number.POSITIVE_INFINITY,
  max: Number.NEGATIVE_INFINITY,
}
export type Many = keyof typeof NOTHING
const isMany = (op: string): op is Many => op in NOTHING

/** A function of a problem's formulas: the values it works out, and where it has the others from */
export interface WasmPart {
  code: WasmCode
  math: WasmMath
  has(id: number): boolean
  read(column: number): void
  /** Operands it does not work out, as one value: together, or one by one in their order */
  others(op: Many, ids: readonly number[]): void
  together: boolean
}

/** How often an instruction reads an operand (`calculate`) */
const timesRead = (op: string, operand: number) =>
  op === 'res' ? 5 : op === 'sum_frac' && !operand ? 2 : 1

/** Completes how often each value of a part is needed, from how often its results are */
export function countUses(
  { ops, starts, args }: KqmFormulaIR,
  has: WasmPart['has'],
  uses: Int32Array
) {
  for (let i = ops.length - 1; i >= 0; i--) {
    const op = operations[ops[i]]
    if (!uses[i] || op === 'read') continue
    for (let j = starts[i]; j < starts[i + 1]; j++)
      if (has(args[j])) uses[args[j]] += timesRead(op, j - starts[i])
  }
}

/** Any instruction but a read or one of `Many`, with its operands' values */
function calculate(
  code: WasmCode,
  m: WasmMath,
  op: string,
  args: Int32Array,
  start: number,
  value: (id: number) => void
) {
  const x = args[start]
  switch (op) {
    case 'threshold':
      value(args[start + 2])
      value(args[start + 3])
      value(x)
      value(args[start + 1])
      m.choose(code)
      break
    case 'sum_frac':
      value(x)
      value(x)
      value(args[start + 1])
      m.add(code)
      m.div(code)
      break
    case 'res':
      // x < 0 ? 1 - x/2 : x >= .75 ? 1/(4*x + 1) : 1 - x
      m.constant(code, 1)
      value(x)
      m.constant(code, 0.5)
      m.mul(code)
      m.sub(code)
      m.constant(code, 1)
      value(x)
      m.constant(code, 4)
      m.mul(code)
      m.constant(code, 1)
      m.add(code)
      m.div(code)
      m.constant(code, 1)
      value(x)
      m.sub(code)
      value(x)
      m.constant(code, 0.75)
      m.choose(code)
      value(x)
      m.constant(code, 0)
      m.chooseLess(code)
      break
    default:
      throw new Error(`Unknown operation ${op}`)
  }
}

/** Values nested deeper than this are worked out before the rest (`write` goes down by itself) */
const DEEPEST = 200

/**
 * Writes a part's values where they are needed: one needed once is worked out there, the others
 * wait in a local until their last use (`uses`, counted down). With a local for each instruction,
 * thousands of them, a browser took 30 ms to compile a large team's problem, and its first code
 * was slow. `first`: the first local that is free.
 */
export function valueWriter(
  { ops, starts, args }: KqmFormulaIR,
  { code, math, has, read, others, together }: WasmPart,
  uses: Int32Array,
  first: number
) {
  const locals = new Int32Array(ops.length).fill(-1)
  const free: number[] = []
  let end = first
  const local = () => free.pop() ?? end++

  const work = (id: number) => {
    const op = operations[ops[id]]
    const from = starts[id]
    const to = starts[id + 1]
    if (op === 'read') read(args[from])
    else if (!isMany(op)) calculate(code, math, op, args, from, write)
    else if (from === to) math.constant(code, NOTHING[op])
    else {
      const elsewhere: number[] = []
      let any = false
      for (let j = from; j < to; j++) {
        if (together && !has(args[j])) {
          elsewhere.push(args[j])
          continue
        }
        write(args[j])
        if (any) math[op](code)
        any = true
      }
      if (elsewhere.length) {
        others(op, elsewhere)
        math[op](code)
      }
    }
  }
  const write = (id: number) => {
    if (!has(id)) {
      others('add', [id])
      return
    }
    uses[id]--
    if (locals[id] >= 0) {
      getLocal(code, locals[id])
      if (!uses[id]) free.push(locals[id])
      return
    }
    work(id)
    if (uses[id]) teeLocal(code, (locals[id] = local()))
  }

  const depths = new Uint8Array(ops.length)
  for (let i = 0; i < ops.length; i++) {
    if (!uses[i] || operations[ops[i]] === 'read') continue
    let depth = 0
    for (let j = starts[i]; j < starts[i + 1]; j++)
      if (has(args[j])) depth = Math.max(depth, depths[args[j]] + 1)
    if (depth === DEEPEST) {
      work(i)
      setLocal(code, (locals[i] = local()))
      depth = 0
    }
    depths[i] = depth
  }
  return {
    /** The value, on the stack */
    write,
    /** One past the last local */
    end: () => end,
  }
}
