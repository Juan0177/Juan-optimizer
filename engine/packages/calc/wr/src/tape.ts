import type { OptNode } from './optimization'
import { constant } from './utils'

/** The steps of a `FormulaTape`, by number */
export const tapeOperations = [
  'const',
  'read',
  'add',
  'mul',
  'min',
  'max',
  'threshold',
  'res',
  'sum_frac',
] as const
const CONST = 0
const READ = 1
const ADD = 2
const MUL = 3
const MIN = 4
const MAX = 5
const THRESHOLD = 6
const RES = 7
const SUM_FRAC = 8
const codes = new Map<string, number>(tapeOperations.map((op, i) => [op, i]))

const resistance = (res: number) =>
  res < 0 ? 1 - res / 2 : res >= 0.75 ? 1 / (res * 4 + 1) : 1 - res

/** An array of at least this length that starts as `array` does (the same one, if it has it) */
export const grown = <T extends Int32Array | Float64Array | Uint8Array>(
  array: T,
  length: number
): T => {
  if (length <= array.length) return array
  const larger = new (array.constructor as new (n: number) => T)(
    Math.max(length, array.length * 2)
  )
  larger.set(array)
  return larger
}

/**
 * Formulas as one list of steps, each after the ones it takes, equal steps once. Steps are
 * simplified as they are added: known parts are computed, so formulas made from others with some
 * reads filled in (`TapeFiller`) come out as small as they can be.
 */
export class FormulaTape {
  /** How many steps there are */
  size = 0
  ops = new Uint8Array(1024)
  /** Where each step's operands start in `args` (they end where the next one's start) */
  starts = new Int32Array(1025)
  /** Operands, as step numbers; a read's column */
  args = new Int32Array(4096)
  /** A constant's value */
  values = new Float64Array(1024)
  /** The reads' names, by column */
  readonly columns: string[] = []
  private readonly columnOf = new Map<string, number>()
  private readonly constants = new Map<number, number>()
  private table = new Int32Array(4096)
  private operands = new Int32Array(256)

  column(name: string): number {
    let column = this.columnOf.get(name)
    if (column === undefined) {
      column = this.columns.length
      this.columns.push(name)
      this.columnOf.set(name, column)
    }
    return column
  }
  constant(value: number): number {
    // (-0 is 0)
    const number = value === 0 ? 0 : value
    let id = this.constants.get(number)
    if (id === undefined) {
      id = this.append(CONST, 0)
      this.values[id] = number
      this.constants.set(number, id)
    }
    return id
  }
  read(name: string): number {
    this.operands[0] = this.column(name)
    return this.interned(READ, 1)
  }
  isConstant(id: number): boolean {
    return this.ops[id] === CONST
  }

  add(...operands: number[]): number {
    return this.step(ADD, operands, operands.length)
  }
  mul(...operands: number[]): number {
    return this.step(MUL, operands, operands.length)
  }

  /** A formula this many times (a product takes the number as one more factor) */
  times(id: number, factor: number): number {
    if (factor === 1) return id
    const by = this.constant(factor)
    if (this.ops[id] !== MUL) return this.mul(id, by)
    const operands = this.args.slice(this.starts[id], this.starts[id + 1])
    return this.mul(...operands, by)
  }

  /** The step `code` of the first `count` of `operands` (step numbers), simplified */
  step(code: number, operands: ArrayLike<number>, count: number): number {
    const { ops, values } = this
    switch (code) {
      case ADD:
      case MUL:
      case MIN:
      case MAX: {
        const none =
          code === ADD
            ? 0
            : code === MUL
              ? 1
              : code === MIN
                ? Number.POSITIVE_INFINITY
                : Number.NEGATIVE_INFINITY
        let known = none
        let kept = 0
        if (this.operands.length < count + 1)
          this.operands = grown(this.operands, count + 1)
        const { operands: own } = this
        for (let i = 0; i < count; i++) {
          const id = operands[i]
          if (ops[id] !== CONST) {
            own[kept++] = id
            continue
          }
          const value = values[id]
          if (code === ADD) known += value
          else if (code === MUL) known *= value
          else if (code === MIN) known = Math.min(known, value)
          else known = Math.max(known, value)
        }
        if (!Number.isFinite(known)) {
          // (a sum or a product that is not a number stays so; a bound that nothing passes)
          if (code === ADD || Number.isNaN(known)) return this.constant(known)
          if (code === MIN ? known < 0 : code === MAX && known > 0)
            return this.constant(known)
        } else if (code === MUL && known === 0) return this.constant(0)
        if (known !== none) own[kept++] = this.constant(known)
        if (!kept) return this.constant(known)
        if (kept === 1) return this.operands[0]
        sortFirst(this.operands, kept)
        return this.interned(code, kept)
      }
      case THRESHOLD: {
        const [value, at, pass, fail] = [
          operands[0],
          operands[1],
          operands[2],
          operands[3],
        ]
        if (pass === fail) return pass
        if (ops[value] === CONST && ops[at] === CONST)
          return values[value] >= values[at] ? pass : fail
        break
      }
      case RES:
        if (ops[operands[0]] === CONST)
          return this.constant(resistance(values[operands[0]]))
        break
      case SUM_FRAC:
        if (ops[operands[0]] === CONST && ops[operands[1]] === CONST) {
          const x = values[operands[0]]
          return this.constant(x / (x + values[operands[1]]))
        }
        break
      default:
        throw new Error(`Unknown step ${code}`)
    }
    for (let i = 0; i < count; i++) this.operands[i] = operands[i]
    return this.interned(code, count)
  }

  /** A formula's step (`known`: the steps of formulas added before) */
  addFormula(formula: OptNode, known: WeakMap<OptNode, number>): number {
    let id = known.get(formula)
    if (id !== undefined) return id
    switch (formula.operation) {
      case 'const':
        id = this.constant(formula.value)
        break
      case 'read':
        id = this.read(formula.path[1])
        break
      default: {
        const operands = (formula.operands as readonly OptNode[]).map((o) =>
          this.addFormula(o, known)
        )
        id = this.step(codes.get(formula.operation)!, operands, operands.length)
      }
    }
    known.set(formula, id)
    return id
  }

  /** These steps as formulas (reads under `dyn`) */
  formulas(ids: ArrayLike<number>): OptNode[] {
    const made: (OptNode | undefined)[] = []
    const make = (id: number): OptNode => {
      const known = made[id]
      if (known) return known
      const operation = tapeOperations[this.ops[id]]
      let node: OptNode
      if (operation === 'const') node = constant(this.values[id])
      else if (operation === 'read')
        node = {
          operation,
          type: 'number',
          operands: [],
          path: ['dyn', this.columns[this.args[this.starts[id]]]],
        } as OptNode
      else {
        const operands: OptNode[] = []
        for (let i = this.starts[id]; i < this.starts[id + 1]; i++)
          operands.push(make(this.args[i]))
        node = { operation, operands } as unknown as OptNode
      }
      made[id] = node
      return node
    }
    return Array.from(ids, make)
  }

  private append(code: number, count: number): number {
    const id = this.size++
    if (id >= this.ops.length) {
      this.ops = grown(this.ops, id + 1)
      this.values = grown(this.values, id + 1)
      this.starts = grown(this.starts, this.ops.length + 1)
    }
    const from = this.starts[id]
    const to = from + count
    this.args = grown(this.args, to)
    for (let i = 0; i < count; i++) this.args[from + i] = this.operands[i]
    this.ops[id] = code
    this.starts[id + 1] = to
    return id
  }

  /** The step with the first `count` of `this.operands`: the one there is, or a new one */
  private interned(code: number, count: number): number {
    if (this.size * 2 >= this.table.length) this.rehash()
    const { operands, table } = this
    const mask = table.length - 1
    let at = hashOf(code, operands, 0, count) & mask
    for (let id = table[at] - 1; id >= 0; id = table[at] - 1) {
      if (
        this.ops[id] === code &&
        this.starts[id + 1] - this.starts[id] === count
      ) {
        const from = this.starts[id]
        let same = true
        for (let i = 0; i < count && same; i++)
          same = this.args[from + i] === operands[i]
        if (same) return id
      }
      at = (at + 1) & mask
    }
    const id = this.append(code, count)
    table[at] = id + 1
    return id
  }
  private rehash() {
    const table = new Int32Array(this.table.length * 2)
    const mask = table.length - 1
    for (let id = 0; id < this.size; id++) {
      if (this.ops[id] === CONST) continue
      const from = this.starts[id]
      let at =
        hashOf(this.ops[id], this.args, from, this.starts[id + 1] - from) & mask
      while (table[at]) at = (at + 1) & mask
      table[at] = id + 1
    }
    this.table = table
  }
}

/** Each step's value, for the reads' values (by column) */
export function tapeValues(
  { ops, starts, args, values: constants, size }: FormulaTape,
  reads: ArrayLike<number>
): Float64Array {
  const values = new Float64Array(size)
  for (let id = 0; id < size; id++) {
    const start = starts[id]
    const end = starts[id + 1]
    let value: number
    switch (ops[id]) {
      case CONST:
        value = constants[id]
        break
      case READ:
        value = reads[args[start]]
        break
      case ADD:
        value = 0
        for (let i = start; i < end; i++) value += values[args[i]]
        break
      case MUL:
        value = 1
        for (let i = start; i < end; i++) value *= values[args[i]]
        break
      case MIN:
        value = Number.POSITIVE_INFINITY
        for (let i = start; i < end; i++)
          value = Math.min(value, values[args[i]])
        break
      case MAX:
        value = Number.NEGATIVE_INFINITY
        for (let i = start; i < end; i++)
          value = Math.max(value, values[args[i]])
        break
      case THRESHOLD:
        value =
          values[
            args[
              values[args[start]] >= values[args[start + 1]]
                ? start + 2
                : start + 3
            ]
          ]
        break
      case RES:
        value = resistance(values[args[start]])
        break
      default: {
        const x = values[args[start]]
        value = x / (x + values[args[start + 1]])
      }
    }
    values[id] = value
  }
  return values
}

function hashOf(code: number, args: Int32Array, from: number, count: number) {
  let hash = code + 1
  for (let i = 0; i < count; i++) {
    hash = Math.imul(hash ^ args[from + i], 0x9e3779b1)
    hash ^= hash >>> 15
  }
  return hash
}

/** The first `count` numbers in order (few, mostly in order already) */
function sortFirst(numbers: Int32Array, count: number) {
  if (count > 32) {
    numbers.subarray(0, count).sort()
    return
  }
  for (let i = 1; i < count; i++) {
    const x = numbers[i]
    let j = i - 1
    for (; j >= 0 && numbers[j] > x; j--) numbers[j + 1] = numbers[j]
    numbers[j + 1] = x
  }
}

/** Which of two numbers has the bit of the `i`-th */
const half = (i: number) => (i >> 5) & 1

/**
 * Copies formulas from one tape to another with reads filled in. What was copied stays for as long
 * as the reads it takes become the same: only what a change reaches is copied again.
 */
export class TapeFiller {
  private readonly to: FormulaTape
  private readonly from: FormulaTape
  private readonly changing: (column: string) => boolean
  private value?: (column: string) => number | undefined
  private name: (column: string) => string = (column) => column
  /** By column of `from`: what it becomes, a step of the other tape (-1: a read of its name) */
  private given: Int32Array = new Int32Array(0)
  /** The columns that change, and by column its number among them (-1: it does not) */
  private readonly changes: number[] = []
  private readonly changeOf: number[] = []
  /** How much of `from` it has gone through: its steps and columns */
  private known = 0
  private columns = 0
  /** By step of `from`: the changing columns it takes, two numbers' bits (from the 65th on, shared) */
  private takes = new Int32Array(0)
  /** By step: its copy, and the last round it is known to be right in (-1: none yet) */
  private copied = new Int32Array(0)
  private rightIn = new Int32Array(0)
  /** What the changing columns became in each round (`enter`), one round after another */
  private rounds = new Int32Array(0)
  private round = 0
  /** By round: the columns that differ from the current one (as `takes`), and when that was told */
  private differs = new Int32Array(512)
  private toldIn = new Int32Array(256)
  private stack = new Int32Array(1024)
  private top = 0

  constructor(
    from: FormulaTape,
    to: FormulaTape,
    /** The columns that get other values (`enter`) */
    changing: (column: string) => boolean = () => false
  ) {
    this.from = from
    this.to = to
    this.changing = changing
    this.follow()
  }

  /** The value of each column (undefined: it stays a read), also of the columns added later */
  fill(value: (column: string) => number | undefined) {
    this.value = value
    for (let i = 0; i < this.columns; i++) this.fillColumn(i)
  }
  /** What the columns that stay reads are called in the other tape */
  rename(name: (column: string) => string) {
    this.name = name
  }
  /** From here on the changing columns become these steps of the other tape (in their order) */
  enter(steps: ArrayLike<number>) {
    const { changes, given } = this
    const count = changes.length
    let same = this.round > 0
    for (let i = 0; i < count && same; i++)
      same = given[changes[i]] === steps[i]
    if (same) return
    const from = ++this.round * count
    this.rounds = grown(this.rounds, from + count)
    for (let i = 0; i < count; i++)
      given[changes[i]] = this.rounds[from + i] = steps[i]
  }
  private fillColumn(column: number) {
    if (this.changeOf[column] >= 0) return
    const value = this.value?.(this.from.columns[column])
    this.given[column] = value === undefined ? -1 : this.to.constant(value)
  }

  /** Goes through what was added to `from` */
  private follow() {
    const { from } = this
    this.given = grown(this.given, from.columns.length)
    for (; this.columns < from.columns.length; this.columns++) {
      const changes = this.changing(from.columns[this.columns])
      this.changeOf[this.columns] = changes
        ? this.changes.push(this.columns) - 1
        : -1
      if (changes) this.given[this.columns] = -1
      else this.fillColumn(this.columns)
    }
    this.copied = grown(this.copied, from.size)
    this.takes = grown(this.takes, from.size * 2)
    this.rightIn = grown(this.rightIn, from.size)
    this.rightIn.fill(-1, this.known, from.size)
    for (let id = this.known; id < from.size; id++) {
      const start = from.starts[id]
      const end = from.starts[id + 1]
      const { takes } = this
      if (from.ops[id] === READ) {
        const change = this.changeOf[from.args[start]]
        if (change >= 0) takes[id * 2 + half(change)] = 1 << (change & 31)
      } else if (from.ops[id] !== CONST)
        for (let i = start; i < end; i++) {
          takes[id * 2] |= takes[from.args[i] * 2]
          takes[id * 2 + 1] |= takes[from.args[i] * 2 + 1]
        }
    }
    this.known = from.size
  }

  /** Whether a changing column that a step takes became something else than it was in a round */
  private isChanged(id: number, round: number): boolean {
    const { round: now, rounds, takes } = this
    if (!takes[id * 2] && !takes[id * 2 + 1]) return false
    if (this.toldIn.length <= now) {
      this.differs = grown(this.differs, (now + 1) * 2)
      this.toldIn = grown(this.toldIn, now + 1)
    }
    const { differs } = this
    if (this.toldIn[round] !== now) {
      const count = this.changes.length
      const then = round * count
      const current = now * count
      differs[round * 2] = differs[round * 2 + 1] = 0
      for (let i = 0; i < count; i++)
        if (rounds[then + i] !== rounds[current + i])
          differs[round * 2 + half(i)] |= 1 << (i & 31)
      this.toldIn[round] = now
    }
    return !!(
      (takes[id * 2] & differs[round * 2]) |
      (takes[id * 2 + 1] & differs[round * 2 + 1])
    )
  }

  /** A step of `from` in the other tape, with the values given */
  copy(id: number): number {
    if (id >= this.known) this.follow()
    return this.copyStep(id)
  }
  private copyStep(id: number): number {
    const { from, to, copied, rightIn, round: now } = this
    const right = rightIn[id]
    if (right === now) return copied[id]
    if (right >= 0 && !this.isChanged(id, right)) {
      rightIn[id] = now
      return copied[id]
    }
    const code = from.ops[id]
    let result: number
    if (code === CONST) result = to.constant(from.values[id])
    else if (code === READ) {
      const column = from.args[from.starts[id]]
      const given = this.given[column]
      result = given >= 0 ? given : to.read(this.name(from.columns[column]))
    } else {
      const start = from.starts[id]
      const count = from.starts[id + 1] - start
      if (code === THRESHOLD) {
        // (only the branch it takes, when that is known)
        const value = this.copyStep(from.args[start])
        const at = this.copyStep(from.args[start + 1])
        if (to.isConstant(value) && to.isConstant(at))
          result = this.copyStep(
            from.args[start + (to.values[value] >= to.values[at] ? 2 : 3)]
          )
        else
          result = to.step(
            code,
            [
              value,
              at,
              this.copyStep(from.args[start + 2]),
              this.copyStep(from.args[start + 3]),
            ],
            4
          )
      } else {
        const base = this.top
        this.top += count
        if (this.top > this.stack.length)
          this.stack = grown(this.stack, this.top)
        for (let i = 0; i < count; i++) {
          const operand = this.copyStep(from.args[start + i])
          this.stack[base + i] = operand
        }
        result = to.step(
          code,
          base ? this.stack.subarray(base, base + count) : this.stack,
          count
        )
        this.top = base
      }
    }
    copied[id] = result
    rightIn[id] = now
    return result
  }
}
