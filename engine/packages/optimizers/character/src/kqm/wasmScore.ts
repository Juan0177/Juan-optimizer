import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { KqmFormulaIR } from './formulaIR.js'
import { operations } from './formulaIR.js'
import type { KqmTries } from './tries.js'
import { setFirstTry, TRIES } from './tries.js'
import type { WasmMath } from './wasmCode.js'
import {
  canGoWide,
  getLocal,
  oneAtATime,
  twoAtATime,
  WasmCode,
} from './wasmCode.js'
import type { Many } from './wasmValues.js'
import { countUses, NOTHING, valueWriter } from './wasmValues.js'

/*
 * A problem's score as WebAssembly, in two functions over one memory. A search tries substats: all
 * that does not hang on them (the sets, the main stats' bonuses) is calculated once for them
 * (`f`), and `s` scores many tries from it, two at a time where the browser can. A proof tries CRIT
 * stats alone, with the other substats in what is calculated once.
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
/** Address 0 */
const start = (code: WasmCode) => {
  code.byte(0x41) // i32.const
  code.byte(0)
}
/** A number, or two next to each other, from the address on the stack */
const load = (code: WasmCode, place: number, wide = false) => {
  if (wide) {
    code.byte(0xfd) // v128.load
    code.byte(0)
  } else code.byte(0x2b) // f64.load
  address(code, place, wide ? 4 : 3)
}
/** The value on the stack to the address below it */
const store = (code: WasmCode, place: number, wide = false) => {
  if (wide) {
    code.byte(0xfd) // v128.store
    code.byte(0x0b)
  } else code.byte(0x39) // f64.store
  address(code, place, wide ? 4 : 3)
}

/** How far a requirement is from being met, as a share of it (`value` is written twice) */
function shortfall(
  code: WasmCode,
  m: WasmMath,
  min: number,
  value: () => void
) {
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

/** A module's functions, each with the locals it declares */
function moduleOf(
  head: readonly number[],
  functions: readonly {
    code: WasmCode
    locals: readonly (readonly [count: number, type: number])[]
  }[]
) {
  const bodies = new WasmCode()
  bodies.byte(functions.length)
  for (const { code, locals } of functions) {
    const declared = new WasmCode()
    declared.byte(locals.length)
    for (const [count, type] of locals) {
      declared.unsigned(count)
      declared.byte(type)
    }
    bodies.unsigned(declared.length + code.length)
    bodies.append(declared)
    bodies.append(code)
  }
  const module = new WasmCode()
  module.append(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, ...head, 10]))
  module.unsigned(bodies.length)
  module.append(bodies)
  return new WebAssembly.Module(module.written())
}

function compile(
  graph: KqmFormulaIR,
  nTerms: number,
  mins: readonly number[],
  math: WasmMath,
  size: number,
  tried: readonly string[]
) {
  const { ops, starts, args, constants, outputs, columns } = graph
  const wide = math === twoAtATime
  const damage = Array.from(outputs.subarray(0, nTerms))
  const requirements = Array.from(outputs.subarray(nTerms))
  const rows = columns.map((key) =>
    tried.includes(key)
      ? (allSubstatKeys as readonly string[]).indexOf(key)
      : -1
  )
  /** Each fixed column's place */
  const places = new Int32Array(columns.length)
  let used = FIXED
  rows.forEach((row, i) => {
    if (row < 0) places[i] = used++
  })
  used += used % 2
  /** Room for a number, twice where two are calculated at a time */
  const room = () => {
    const place = used
    used += wide ? 2 : 1
    return place
  }

  /** The values that hang on a substat: `s` works them out, `f` the others */
  const changes = new Uint8Array(ops.length)
  for (let i = 0; i < ops.length; i++)
    if (operations[ops[i]] === 'read')
      changes[i] = rows[args[starts[i]]] >= 0 ? 1 : 0
    else
      for (let j = starts[i]; j < starts[i + 1] && !changes[i]; j++)
        if (args[j] >= 0) changes[i] = changes[args[j]]
  const hangs = (id: number) => id >= 0 && !!changes[id]

  const own = new WasmCode()
  /** The constants of `s` and their places: a browser loads one faster than it makes it */
  const numbers = new Map<number, number>()
  const ownMath: WasmMath = {
    ...math,
    constant(code, value) {
      if (!value) {
        math.constant(code, value)
        return
      }
      let place = numbers.get(value)
      if (place === undefined) numbers.set(value, (place = room()))
      start(code)
      load(code, place, wide)
    },
  }
  /** What `f` keeps for `s`: these values as one, or their shortfall */
  const kept = new Map<
    string,
    { place: number; op: Many | 'shortfall'; ids: readonly number[] }
  >()
  const loadKept = (op: Many | 'shortfall', ids: readonly number[]) => {
    const key = `${op}${ids}`
    let keep = kept.get(key)
    if (!keep) kept.set(key, (keep = { place: room(), op, ids }))
    start(own)
    load(own, keep.place, wide)
  }
  const others = (op: Many, ids: readonly number[]) => {
    if (ids.length === 1) op = 'add'
    if (ids.every((id) => id < 0))
      ownMath.constant(
        own,
        ids.map((id) => constants[~id]).reduce(fold[op], NOTHING[op])
      )
    else loadKept(op, ids)
  }

  const uses = new Int32Array(ops.length)
  for (const id of damage) if (hangs(id)) uses[id]++
  for (const id of requirements) if (hangs(id)) uses[id] += 2
  countUses(graph, hangs, uses)
  own.byte(0x03) // loop
  own.byte(0x40)
  const changing = valueWriter(
    graph,
    {
      code: own,
      math: ownMath,
      has: hangs,
      read(column) {
        getLocal(own, 1)
        load(own, rows[column] * TRIES, wide)
      },
      others,
      together: true,
    },
    uses,
    2
  )
  getLocal(own, 1)
  others(
    'add',
    damage.filter((id) => !hangs(id))
  )
  for (const id of damage)
    if (hangs(id)) {
      changing.write(id)
      math.add(own)
    }
  store(own, TOTALS, wide)
  getLocal(own, 1)
  const met = requirements.flatMap((id, j) => (hangs(id) ? [] : [j]))
  if (met.length) loadKept('shortfall', met)
  else math.constant(own, 0)
  requirements.forEach((id, j) => {
    if (!hangs(id)) return
    shortfall(own, ownMath, mins[j], () => changing.write(id))
    math.add(own)
  })
  store(own, DEFICITS, wide)
  // the next ones
  getLocal(own, 1)
  own.byte(0x41)
  own.byte(wide ? 16 : 8)
  own.byte(0x6a) // i32.add
  own.byte(0x22)
  own.unsigned(1)
  getLocal(own, 0)
  own.byte(0x49) // i32.lt_u
  own.byte(0x0d) // br_if 0
  own.byte(0)
  own.byte(0x0b)
  own.byte(0x0b)
  if (used > size) return undefined

  const fixed = new WasmCode()
  const fixedUses = new Int32Array(ops.length)
  for (const { op, ids } of kept.values())
    for (const id of ids) {
      const value = op === 'shortfall' ? requirements[id] : id
      if (value >= 0) fixedUses[value] += op === 'shortfall' ? 2 : 1
    }
  countUses(graph, (id) => id >= 0, fixedUses)
  const staying = valueWriter(
    graph,
    {
      code: fixed,
      math: oneAtATime,
      has: (id) => id >= 0,
      read(column) {
        start(fixed)
        load(fixed, places[column])
      },
      others: (_, [id]) => oneAtATime.constant(fixed, constants[~id]),
      together: false,
    },
    fixedUses,
    0
  )
  for (const { place, op, ids } of kept.values()) {
    start(fixed)
    ids.forEach((id, i) => {
      if (op === 'shortfall')
        shortfall(fixed, oneAtATime, mins[id], () =>
          staying.write(requirements[id])
        )
      else staying.write(id)
      if (i) oneAtATime[op === 'shortfall' ? 'add' : op](fixed)
    })
    if (wide) {
      fixed.byte(0xfd) // f64x2.splat
      fixed.byte(0x14)
    }
    store(fixed, place, wide)
  }
  fixed.byte(0x0b)

  // f: () -> (), s: (i32) -> (), over the memory e.m
  const module = moduleOf(
    [
      1, 8, 2, 0x60, 0, 0, 0x60, 1, 0x7f, 0, 2, 8, 1, 1, 101, 1, 109, 2, 0, 1,
      3, 3, 2, 0, 1, 7, 9, 2, 1, 102, 0, 0, 1, 115, 0, 1,
    ],
    [
      { code: fixed, locals: [[staying.end(), oneAtATime.type]] },
      {
        code: own,
        locals: [
          [1, 0x7f],
          [changing.end() - 2, math.type],
        ],
      },
    ]
  )
  return { module, numbers }
}

/** Every formula's value from the stats (`PLAIN`), written after them */
function compileValues(graph: KqmFormulaIR) {
  const { ops, constants, outputs, columns } = graph
  if (columns.length + outputs.length > PLAIN_PAGES * NUMBERS_A_PAGE)
    return undefined
  const code = new WasmCode()
  const uses = new Int32Array(ops.length)
  for (const id of outputs) if (id >= 0) uses[id]++
  countUses(graph, (id) => id >= 0, uses)
  const values = valueWriter(
    graph,
    {
      code,
      math: oneAtATime,
      has: (id) => id >= 0,
      read(column) {
        start(code)
        load(code, PLAIN + column)
      },
      others: (_, [id]) => oneAtATime.constant(code, constants[~id]),
      together: false,
    },
    uses,
    0
  )
  outputs.forEach((id, i) => {
    start(code)
    values.write(id)
    store(code, PLAIN + columns.length + i)
  })
  code.byte(0x0b)
  // v: () -> (), over the memory e.m
  return moduleOf(
    [
      1, 4, 1, 0x60, 0, 0, 2, 8, 1, 1, 101, 1, 109, 2, 0, 1, 3, 2, 1, 0, 7, 5,
      1, 1, 118, 0, 0,
    ],
    [{ code, locals: [[values.end(), oneAtATime.type]] }]
  )
}

interface SharedMemory {
  memory: WebAssembly.Memory
  values: Float64Array
  totals: Float64Array
  deficits: Float64Array
  plain: Float64Array
  /** The problem whose constants and fixed part it holds */
  holds?: object
}
// Two memories per thread for every problem's scorers (all substats, CRIT alone: a proof asks both
// by turns): a Chrome tab keeps only ~125 Wasm memories alive across the page and its workers, and
// a run compiles hundreds of problems.
const shared = new Map<readonly string[], SharedMemory>()
function sharedMemory(tried: readonly string[] = allSubstatKeys) {
  let own = shared.get(tried)
  if (!own) {
    const memory = new WebAssembly.Memory({ initial: PAGES + PLAIN_PAGES })
    const values = new Float64Array(memory.buffer, 0, PLAIN)
    own = {
      memory,
      values,
      totals: values.subarray(TOTALS, TOTALS + TRIES),
      deficits: values.subarray(DEFICITS, DEFICITS + TRIES),
      plain: new Float64Array(memory.buffer).subarray(PLAIN),
    }
    shared.set(tried, own)
  }
  return own
}

/** A problem's two functions, ready to score tries: two at a time (`wide`), or one */
function scorerOf(
  graph: KqmFormulaIR,
  nTerms: number,
  mins: readonly number[],
  wide: boolean,
  tried: readonly string[]
): Pick<KqmTries, 'fix' | 'score'> | undefined {
  const on = sharedMemory(tried)
  const { values } = on
  const compiled = compile(
    graph,
    nTerms,
    mins,
    wide ? twoAtATime : oneAtATime,
    values.length,
    tried
  )
  if (!compiled) return undefined
  const { module, numbers } = compiled
  const { f: fixedPart, s: score } = new WebAssembly.Instance(module, {
    e: { m: on.memory },
  }).exports as { f: () => void; s: (bytes: number) => void }
  const fixedColumns = graph.columns.flatMap((key, i) =>
    tried.includes(key) ? [] : [i]
  )
  const self = {}
  return {
    fix(stats) {
      let same = on.holds === self
      for (let i = 0; i < fixedColumns.length; i++) {
        const value = stats[fixedColumns[i]]
        if (values[FIXED + i] === value) continue
        values[FIXED + i] = value
        same = false
      }
      if (same) return
      if (on.holds !== self)
        for (const [number, place] of numbers) {
          values[place] = number
          if (wide) values[place + 1] = number
        }
      on.holds = self
      fixedPart()
    },
    score: (count) => score(count * 8),
  }
}

/** Builds scored one by one before a problem has code of its own for them (Full proves its best with many) */
const ONES = 2000

/**
 * The problem's tries scored by WebAssembly (undefined: this browser cannot), which differ in the
 * substats of `tried` alone. A term that is no number makes the result none too.
 */
export function wasmTries(
  graph: KqmFormulaIR,
  nTerms: number,
  mins: readonly number[],
  tried: readonly string[] = allSubstatKeys
): KqmTries | undefined {
  if (typeof WebAssembly === 'undefined') return undefined
  try {
    const { values, totals, deficits } = sharedMemory(tried)
    const wide = canGoWide()
    const many = scorerOf(graph, nTerms, mins, wide, tried)
    if (!many) return undefined
    const rows = allSubstatKeys.map((key) =>
      tried.includes(key) ? graph.columns.indexOf(key) : -1
    )
    const first = { rows, values }
    let ones = many
    let left = wide ? ONES : 0
    return {
      ...many,
      rows,
      values,
      totals,
      deficits,
      one(stats) {
        if (left && !--left)
          ones = scorerOf(graph, nTerms, mins, false, tried) ?? many
        ones.fix(stats)
        setFirstTry(first, stats)
        ones.score(1)
      },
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
