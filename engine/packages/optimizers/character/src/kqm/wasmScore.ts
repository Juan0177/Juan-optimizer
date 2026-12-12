import type { KqmFormulaIR } from './formulaIR.js'
import { operations } from './formulaIR.js'

const binaryOp = { add: 0xa0, mul: 0xa2, min: 0xa4, max: 0xa5 }

// Unsigned LEB128 for section sizes, local indices and memory offsets.
function unsigned(bytes: number[], n: number) {
  while (n >= 128) {
    bytes.push((n & 127) | 128)
    n >>>= 7
  }
  bytes.push(n)
}

function compile(ir: KqmFormulaIR, nTerms: number, mins: number[]) {
  const { ops, starts, args, constants, outputs } = ir
  const body = [1]
  unsigned(body, ops.length)
  body.push(0x7c) // One f64 local per instruction, after the two pointer arguments.
  const bytes = new Uint8Array(8)
  const view = new DataView(bytes.buffer)
  function literal(value: number) {
    view.setFloat64(0, value, true)
    body.push(0x44, ...bytes)
  }
  function ref(id: number) {
    if (id < 0) literal(constants[~id])
    else {
      body.push(0x20)
      unsigned(body, id + 2)
    }
  }

  for (let i = 0; i < ops.length; i++) {
    const op = operations[ops[i]]
    const start = starts[i]
    const x = args[start]
    switch (op) {
      case 'read':
        body.push(0x20, 0, 0x2b, 3) // stats pointer, f64.load
        unsigned(body, x * 8)
        break
      case 'threshold':
        ref(args[start + 2])
        ref(args[start + 3])
        ref(x)
        ref(args[start + 1])
        body.push(0x66, 0x1b) // ge, select
        break
      case 'sum_frac':
        ref(x)
        ref(x)
        ref(args[start + 1])
        body.push(0xa0, 0xa3)
        break
      case 'res':
        // x < 0 ? 1 - x/2 : x >= .75 ? 1/(4*x + 1) : 1 - x
        literal(1)
        ref(x)
        literal(2)
        body.push(0xa3, 0xa1)
        literal(1)
        ref(x)
        literal(4)
        body.push(0xa2)
        literal(1)
        body.push(0xa0, 0xa3)
        literal(1)
        ref(x)
        body.push(0xa1)
        ref(x)
        literal(0.75)
        body.push(0x66, 0x1b)
        ref(x)
        literal(0)
        body.push(0x63, 0x1b)
        break
      default:
        if (start === starts[i + 1]) {
          literal(
            {
              min: Number.POSITIVE_INFINITY,
              max: Number.NEGATIVE_INFINITY,
              add: 0,
              mul: 1,
            }[op]
          )
          break
        }
        ref(x)
        for (let j = start + 1; j < starts[i + 1]; j++) {
          ref(args[j])
          body.push(binaryOp[op])
        }
    }
    body.push(0x21)
    unsigned(body, i + 2)
  }

  // A null deficit pointer requests raw outputs instead of a reduced score.
  body.push(0x20, 1, 0x45, 0x04, 0x40)
  outputs.forEach((id, i) => {
    body.push(0x20, 0)
    ref(id)
    body.push(0x39, 3)
    unsigned(body, i * 8)
  })
  literal(0)
  body.push(0x0f, 0x0b)

  // Match JS value || 0, including NaN and negative zero.
  function orZero(id: number) {
    if (id < 0) return literal(constants[~id] || 0)
    ref(id)
    literal(0)
    ref(id)
    ref(id)
    body.push(0x61)
    ref(id)
    literal(0)
    body.push(0x62, 0x71, 0x1b)
  }
  body.push(0x20, 1)
  literal(0)
  mins.forEach((min, j) => {
    const id = outputs[nTerms + j]
    ref(id)
    literal(min)
    body.push(0x66, 0x45, 0x04, 0x7c) // if (!(value >= min))
    literal(min)
    orZero(id)
    body.push(0xa1)
    literal(Math.max(Math.abs(min), 1e-9))
    body.push(0xa3, 0x05)
    literal(0)
    body.push(0x0b, 0xa0)
  })
  body.push(0x39, 3, 0)
  literal(0)
  for (let i = 0; i < nTerms; i++) {
    orZero(outputs[i])
    body.push(0xa0)
  }
  body.push(0x0b)

  // (stats: i32, deficit: i32) -> f64, importing memory as e.m and exporting s.
  const header = [
    0, 97, 115, 109, 1, 0, 0, 0, 1, 7, 1, 0x60, 2, 0x7f, 0x7f, 1, 0x7c, 2, 8, 1,
    1, 101, 1, 109, 2, 0, 1, 3, 2, 1, 0, 7, 5, 1, 1, 115, 0, 0, 10,
  ]
  const code = [1]
  unsigned(code, body.length)
  unsigned(header, code.length + body.length)
  const binary = new Uint8Array(header.length + code.length + body.length)
  binary.set(header)
  binary.set(code, header.length)
  binary.set(body, header.length + code.length)
  return new WebAssembly.Module(binary)
}

// One scratch memory per thread for every problem's scorer: a Chrome tab keeps only ~125 Wasm
// memories alive across the page and its workers, and a run compiles hundreds of problems.
let scratch: WebAssembly.Memory | undefined
let view = new Float64Array(0)
function scratchFor(slots: number) {
  const pages = Math.ceil(slots / 8192)
  if (!scratch) scratch = new WebAssembly.Memory({ initial: pages })
  const have = scratch.buffer.byteLength / 65536
  if (have < pages) scratch.grow(pages - have)
  return scratch
}
const scratchView = () => {
  if (view.buffer !== scratch!.buffer) view = new Float64Array(scratch!.buffer)
  return view
}

export function wasmScore(ir: KqmFormulaIR, nTerms: number, mins: number[]) {
  if (typeof WebAssembly === 'undefined') return
  try {
    const module = compile(ir, nTerms, mins)
    const deficit = Math.max(ir.columns.length, 1)
    const slots = Math.max(deficit + 1, ir.outputs.length)
    const instance = new WebAssembly.Instance(module, {
      e: { m: scratchFor(slots) },
    })
    const score = instance.exports['s'] as (
      stats: number,
      deficit: number
    ) => number
    // (the scratch is shared: values are copied out, as the JS formulas keep their own)
    const values = new Float64Array(ir.outputs.length)
    return {
      scoreAt(stats: Float64Array) {
        const buffer = scratchView()
        buffer.set(stats)
        const total = score(0, deficit * 8)
        return { total, deficit: buffer[deficit] }
      },
      valuesAt(stats: Float64Array) {
        const buffer = scratchView()
        buffer.set(stats)
        score(0, 0)
        values.set(buffer.subarray(0, values.length))
        return values
      },
    }
  } catch {
    // Browser policy and synchronous compilation limits vary by worker and module size.
    return undefined
  }
}
