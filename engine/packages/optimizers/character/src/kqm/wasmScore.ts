import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { KqmFormulaIR } from './formulaIR.js'
import { operations } from './formulaIR.js'
import type { KqmTries } from './tries.js'
import { TRIES } from './tries.js'
import type { WasmMath } from './wasmCode.js'
import {
  canGoWide,
  getLocal,
  oneAtATime,
  setLocal,
  twoAtATime,
  WasmCode,
} from './wasmCode.js'

/*
 * A problem's score as WebAssembly, in two functions over one memory. A search tries substats: all
 * that does not hang on them (the sets, the main stats' bonuses) is calculated once for them
 * (`f`), and `s` scores many tries from it, two at a time where the browser can.
 */

/** Where things are in the memory, in numbers: each substat's tries, the results, what is fixed */
const TOTALS = allSubstatKeys.length * TRIES
const DEFICITS = TOTALS + TRIES
const FIXED = DEFICITS + TRIES
const PAGES = 4
const NUMBERS_A_PAGE = 8192
/** After what the tries use: a problem's stats and then its values (`wasmValues`) */
const PLAIN = PAGES * NUMBERS_A_PAGE
const PLAIN_PAGES = 1

const NOTHING = {
  add: 0,
  mul: 1,
  min: Number.POSITIVE_INFINITY,
  max: Number.NEGATIVE_INFINITY,
}
type Many = keyof typeof NOTHING
const isMany = (op: string): op is Many => op in NOTHING
const fold: Record<Many, (a: number, b: number) => number> = {
  add: (a, b) => a + b,
  mul: (a, b) => a * b,
  min: Math.min,
  max: Math.max,
}

/** A place in the memory (after the address on the stack: 0, or a try's) */
const address = (code: WasmCode, place: number, align: number) => {
  code.byte(align)
  code.unsigned(place * 8)
}
/** The number at a place */
const load = (code: WasmCode, place: number) => {
  code.byte(0x41) // i32.const 0
  code.byte(0)
  code.byte(0x2b) // f64.load
  address(code, place, 3)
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

function compile(
  { ops, starts, args, constants, outputs, columns }: KqmFormulaIR,
  nTerms: number,
  mins: readonly number[],
  math: WasmMath,
  size: number
) {
  const count = ops.length
  const rows = columns.map((key) =>
    (allSubstatKeys as readonly string[]).indexOf(key)
  )
  /** Each fixed column's place */
  const places = new Int32Array(columns.length)
  let used = FIXED
  rows.forEach((row, i) => {
    if (row < 0) places[i] = used++
  })
  /** Each instruction's local: in `s` when it hangs on a substat, else in `f` */
  const locals = new Int32Array(count)
  const changes = new Uint8Array(count)
  let fixedLocals = 0
  let ownLocals = 2
  for (let i = 0; i < count; i++) {
    if (operations[ops[i]] === 'read')
      changes[i] = rows[args[starts[i]]] >= 0 ? 1 : 0
    else
      for (let j = starts[i]; j < starts[i + 1] && !changes[i]; j++)
        if (args[j] >= 0) changes[i] = changes[args[j]]
    locals[i] = changes[i] ? ownLocals++ : fixedLocals++
  }
  const hangs = (id: number) => id >= 0 && !!changes[id]

  const fixed = new WasmCode()
  const own = new WasmCode()
  /** What `f` keeps for `s`: by what it is */
  const kept = new Map<string, number>()
  const keep = (key: string, value: () => void) => {
    let place = kept.get(key)
    if (place === undefined) {
      kept.set(key, (place = used++))
      fixed.byte(0x41) // i32.const 0
      fixed.byte(0)
      value()
      fixed.byte(0x39) // f64.store
      address(fixed, place, 3)
    }
    own.byte(0x41)
    own.byte(0)
    if (math === twoAtATime) {
      own.byte(0xfd) // v128.load64_splat
      own.byte(0x0a)
    } else own.byte(0x2b) // f64.load
    address(own, place, 3)
  }
  const fixedValue = (id: number) =>
    id < 0
      ? oneAtATime.constant(fixed, constants[~id])
      : getLocal(fixed, locals[id])
  /** Fixed operands as one value for `s` */
  const constantOf = (op: Many, ids: readonly number[]) => {
    if (ids.length === 1) op = 'add'
    if (ids.every((id) => id < 0))
      math.constant(
        own,
        ids.map((id) => constants[~id]).reduce(fold[op], NOTHING[op])
      )
    else
      keep(`${op}${ids}`, () =>
        ids.forEach((id, i) => {
          fixedValue(id)
          if (i) oneAtATime[op](fixed)
        })
      )
  }
  const ownValue = (id: number) => {
    if (hangs(id)) getLocal(own, locals[id])
    else constantOf('add', [id])
  }

  own.byte(0x03) // loop
  own.byte(0x40)
  for (let i = 0; i < count; i++) {
    const op = operations[ops[i]]
    const start = starts[i]
    const end = starts[i + 1]
    if (op === 'read') {
      const column = args[start]
      if (changes[i]) {
        getLocal(own, 1)
        if (math === twoAtATime) {
          own.byte(0xfd) // v128.load
          own.byte(0)
          address(own, rows[column] * TRIES, 4)
        } else {
          own.byte(0x2b)
          address(own, rows[column] * TRIES, 3)
        }
      } else load(fixed, places[column])
    } else if (!isMany(op)) {
      if (changes[i]) calculate(own, math, op, args, start, ownValue)
      else calculate(fixed, oneAtATime, op, args, start, fixedValue)
    } else if (changes[i]) {
      const stays: number[] = []
      let first = true
      for (let j = start; j < end; j++) {
        if (!hangs(args[j])) {
          stays.push(args[j])
          continue
        }
        getLocal(own, locals[args[j]])
        if (!first) math[op](own)
        first = false
      }
      if (stays.length) {
        constantOf(op, stays)
        math[op](own)
      }
    } else if (start === end) oneAtATime.constant(fixed, NOTHING[op])
    else
      for (let j = start; j < end; j++) {
        fixedValue(args[j])
        if (j > start) oneAtATime[op](fixed)
      }
    setLocal(changes[i] ? own : fixed, locals[i])
  }

  const store = (place: number) => {
    if (math === twoAtATime) {
      own.byte(0xfd) // v128.store
      own.byte(0x0b)
      address(own, place, 4)
    } else {
      own.byte(0x39)
      address(own, place, 3)
    }
  }
  const damage = Array.from(outputs.subarray(0, nTerms))
  const requirements = Array.from(outputs.subarray(nTerms))
  getLocal(own, 1)
  const stays = damage.filter((id) => !hangs(id))
  constantOf('add', stays)
  for (const id of damage)
    if (hangs(id)) {
      getLocal(own, locals[id])
      math.add(own)
    }
  store(TOTALS)

  /** How far a requirement is from being met, as a share of it */
  const shortfall = (
    code: WasmCode,
    m: WasmMath,
    min: number,
    value: () => void
  ) => {
    m.constant(code, 0)
    m.constant(code, min)
    value()
    m.sub(code)
    m.constant(code, Math.max(Math.abs(min), 1e-9))
    m.div(code)
    value()
    m.constant(code, min)
    m.choose(code)
  }
  getLocal(own, 1)
  const met = requirements.flatMap((id, j) => (hangs(id) ? [] : [j]))
  if (met.length)
    keep('deficit', () =>
      met.forEach((j, i) => {
        shortfall(fixed, oneAtATime, mins[j], () => fixedValue(requirements[j]))
        if (i) oneAtATime.add(fixed)
      })
    )
  else math.constant(own, 0)
  requirements.forEach((id, j) => {
    if (!hangs(id)) return
    shortfall(own, math, mins[j], () => getLocal(own, locals[id]))
    math.add(own)
  })
  store(DEFICITS)

  // the next ones
  getLocal(own, 1)
  own.byte(0x41)
  own.byte(math === twoAtATime ? 16 : 8)
  own.byte(0x6a) // i32.add
  own.byte(0x22)
  own.unsigned(1)
  getLocal(own, 0)
  own.byte(0x49) // i32.lt_u
  own.byte(0x0d) // br_if 0
  own.byte(0)
  own.byte(0x0b)
  own.byte(0x0b)
  fixed.byte(0x0b)
  if (used > size) return undefined

  const module = new WasmCode()
  // f: () -> (), s: (i32) -> (), over the memory e.m
  module.append(
    new Uint8Array([
      0, 97, 115, 109, 1, 0, 0, 0, 1, 8, 2, 0x60, 0, 0, 0x60, 1, 0x7f, 0, 2, 8,
      1, 1, 101, 1, 109, 2, 0, 1, 3, 3, 2, 0, 1, 7, 9, 2, 1, 102, 0, 0, 1, 115,
      0, 1, 10,
    ])
  )
  const bodies = new WasmCode()
  bodies.byte(2)
  const body = (code: WasmCode, declared: readonly [number, number][]) => {
    const head = new WasmCode()
    head.byte(declared.length)
    for (const [count, type] of declared) {
      head.unsigned(count)
      head.byte(type)
    }
    bodies.unsigned(head.length + code.length)
    bodies.append(head)
    bodies.append(code)
  }
  body(fixed, [[fixedLocals, oneAtATime.type]])
  body(own, [
    [1, 0x7f],
    [ownLocals - 2, math.type],
  ])
  module.unsigned(bodies.length)
  module.append(bodies)
  return new WebAssembly.Module(module.written())
}

/** Every formula's value from the stats (`PLAIN`), written after them */
function compileValues({
  ops,
  starts,
  args,
  constants,
  outputs,
  columns,
}: KqmFormulaIR) {
  if (columns.length + outputs.length > PLAIN_PAGES * NUMBERS_A_PAGE)
    return undefined
  const code = new WasmCode()
  const value = (id: number) =>
    id < 0 ? oneAtATime.constant(code, constants[~id]) : getLocal(code, id)
  for (let i = 0; i < ops.length; i++) {
    const op = operations[ops[i]]
    const start = starts[i]
    const end = starts[i + 1]
    if (op === 'read') load(code, PLAIN + args[start])
    else if (!isMany(op)) calculate(code, oneAtATime, op, args, start, value)
    else if (start === end) oneAtATime.constant(code, NOTHING[op])
    else
      for (let j = start; j < end; j++) {
        value(args[j])
        if (j > start) oneAtATime[op](code)
      }
    setLocal(code, i)
  }
  outputs.forEach((id, i) => {
    code.byte(0x41)
    code.byte(0)
    value(id)
    code.byte(0x39)
    address(code, PLAIN + columns.length + i, 3)
  })
  code.byte(0x0b)

  const body = new WasmCode()
  body.byte(1)
  body.unsigned(ops.length)
  body.byte(oneAtATime.type)
  body.append(code)
  const bodies = new WasmCode()
  bodies.byte(1)
  bodies.unsigned(body.length)
  bodies.append(body)
  const module = new WasmCode()
  // v: () -> (), over the memory e.m
  module.append(
    new Uint8Array([
      0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 0x60, 0, 0, 2, 8, 1, 1, 101, 1, 109,
      2, 0, 1, 3, 2, 1, 0, 7, 5, 1, 1, 118, 0, 0, 10,
    ])
  )
  module.unsigned(bodies.length)
  module.append(bodies)
  return new WebAssembly.Module(module.written())
}

// One memory per thread for every problem's scorer: a Chrome tab keeps only ~125 Wasm memories
// alive across the page and its workers, and a run compiles hundreds of problems.
let shared:
  | {
      memory: WebAssembly.Memory
      values: Float64Array
      totals: Float64Array
      deficits: Float64Array
      plain: Float64Array
      /** The problem whose fixed part it holds */
      holds?: object
    }
  | undefined
function sharedMemory() {
  if (!shared) {
    const memory = new WebAssembly.Memory({ initial: PAGES + PLAIN_PAGES })
    const values = new Float64Array(memory.buffer, 0, PLAIN)
    shared = {
      memory,
      values,
      totals: values.subarray(TOTALS, TOTALS + TRIES),
      deficits: values.subarray(DEFICITS, DEFICITS + TRIES),
      plain: new Float64Array(memory.buffer).subarray(PLAIN),
    }
  }
  return shared
}

/**
 * The problem's tries scored by WebAssembly (undefined: this browser cannot). A term that is no
 * number makes the result none too.
 */
export function wasmTries(
  graph: KqmFormulaIR,
  nTerms: number,
  mins: readonly number[]
): KqmTries | undefined {
  if (typeof WebAssembly === 'undefined') return undefined
  try {
    const on = sharedMemory()
    const { values, totals, deficits } = on
    const module = compile(
      graph,
      nTerms,
      mins,
      canGoWide() ? twoAtATime : oneAtATime,
      values.length
    )
    if (!module) return undefined
    const { f: fixedPart, s: score } = new WebAssembly.Instance(module, {
      e: { m: on.memory },
    }).exports as { f: () => void; s: (bytes: number) => void }
    const { columns } = graph
    const rows = allSubstatKeys.map((key) => columns.indexOf(key))
    const fixedColumns = columns.flatMap((key, i) =>
      (allSubstatKeys as readonly string[]).includes(key) ? [] : [i]
    )
    const self = {}
    return {
      rows,
      values,
      totals,
      deficits,
      fix(stats) {
        let same = on.holds === self
        for (let i = 0; i < fixedColumns.length; i++) {
          const value = stats[fixedColumns[i]]
          if (values[FIXED + i] === value) continue
          values[FIXED + i] = value
          same = false
        }
        if (same) return
        on.holds = self
        fixedPart()
      },
      score: (count) => score(count * 8),
    }
  } catch {
    // Browser policy and synchronous compilation limits vary by worker and module size.
    return undefined
  }
}

/**
 * Every formula's value, for stats in `columns` order, by WebAssembly (undefined: this browser
 * cannot): the same array each time
 */
export function wasmValues(
  graph: KqmFormulaIR
): ((stats: Float64Array) => Float64Array) | undefined {
  if (typeof WebAssembly === 'undefined') return undefined
  try {
    const { memory, plain } = sharedMemory()
    const module = compileValues(graph)
    if (!module) return undefined
    const { v: calculateAll } = new WebAssembly.Instance(module, {
      e: { m: memory },
    }).exports as { v: () => void }
    const count = graph.columns.length
    const values = new Float64Array(graph.outputs.length)
    return (stats) => {
      for (let i = 0; i < count; i++) plain[i] = stats[i]
      calculateAll()
      for (let i = 0; i < values.length; i++) values[i] = plain[count + i]
      return values
    }
  } catch {
    return undefined
  }
}
