import { assertUnreachable, objPathValue } from '@genshin-optimizer/common/util'
import type { AnyNode, Data, NumNode, StrNode } from '@genshin-optimizer/gi/wr'
import { allOperations } from '@genshin-optimizer/gi/wr'

type Value = number | string | undefined
type Path = readonly string[]

/** A value that is the same in every reading */
const ALWAYS = -1
interface Known {
  value: Value
  /** The reading it was worked out in, if what changes between readings went into it */
  at: number
}

/** How far a value holds: in every reading, in this one, or in this one's hit mode alone */
const EVERY = 0
const READING = 1
const MODE = 2

/** One tree's readings: `next` before each, after what changes was put in the data */
interface Readings {
  count: number
  now: number
  /** The hit mode of this reading's attack that is asked for (`attack`) */
  mode: number
  /** How far what is being worked out holds, by what it read so far */
  holds: number
  /** A read of the builds or the buffs' states, and the layers of data it was looked up in */
  onRead: (path: Path, layers: readonly Data[]) => void
}
/** What an attack sets (`attack`), by where: the hits' own data, and these stats */
type AttackStats = ReadonlySet<string>
const statsSetBy = ({ premod = {}, total = {} }: Data): string[] => [
  ...Object.keys(premod).map((key) => `premod.${key}`),
  ...Object.keys(total).map((key) => `total.${key}`),
]

/**
 * The numbers `UIData` works out, without what it tells about them (names, units, formulas), for
 * the many readings of a play. The members' conditionals and artifact stats may be replaced in
 * the data between readings (and what an attack sets, `attack`): what does not read them is
 * worked out once.
 */
export class StatValues {
  private readonly nodes = new Map<AnyNode, Known>()
  private readonly children = new WeakMap<Data, StatValues>()
  private readonly attacks = new Map<
    string,
    { layer: Data; values: StatValues }
  >()
  private readonly origin: StatValues

  private constructor(
    private readonly layers: readonly Data[],
    private readonly readings: Readings,
    origin?: StatValues,
    /** The stats that an attack sets in one of the layers */
    private readonly attackStats?: AttackStats
  ) {
    this.origin = origin ?? this
  }

  /** Without data */
  static origin(onRead: Readings['onRead']) {
    return new StatValues([], {
      count: 0,
      now: 0,
      mode: 0,
      holds: EVERY,
      onRead,
    })
  }

  /** What changes has been replaced */
  next() {
    const { readings } = this
    readings.now = readings.mode = ++readings.count
  }

  /** With `data` over it (one for the same object) */
  child(data: Data): StatValues {
    let child = this.children.get(data)
    if (!child) {
      child = this.under(data, this.attackStats)
      this.children.set(data, child)
    }
    return child
  }
  private under(data: Data, attackStats?: AttackStats) {
    const layers = [data, ...this.layers]
    return new StatValues(layers, this.readings, this.origin, attackStats)
  }

  /**
   * With what an attack sets over it (`attackLayer`; its nodes are numbers). In one reading: the
   * same attack each time, in one hit mode after another.
   */
  attack(layer: Data): StatValues {
    const stats = statsSetBy(layer)
    const key = stats.join()
    let attack = this.attacks.get(key)
    if (!attack) {
      const own = {}
      attack = { layer: own, values: this.under(own, new Set(stats)) }
      this.attacks.set(key, attack)
    }
    Object.assign(attack.layer, layer)
    this.readings.mode = ++this.readings.count
    return attack.values
  }

  get(node: NumNode): number
  get(node: StrNode): string | undefined
  get(node: AnyNode): Value
  get(node: AnyNode): Value {
    if (node.operation === 'const') return node.value
    const { readings } = this
    const known = this.nodes.get(node)
    if (known?.at === ALWAYS) return known.value
    if (known?.at === readings.now) {
      if (readings.holds < READING) readings.holds = READING
      return known.value
    }
    if (known?.at === readings.mode) {
      readings.holds = MODE
      return known.value
    }
    const { holds } = readings
    readings.holds = EVERY
    const value = this.valueOf(node)
    const at =
      readings.holds === EVERY
        ? ALWAYS
        : readings.holds === READING
          ? readings.now
          : readings.mode
    if (readings.holds < holds) readings.holds = holds
    if (known) {
      known.value = value
      known.at = at
    } else this.nodes.set(node, { value, at })
    return value
  }

  /** How far what is read there holds */
  private tell(path: Path) {
    const { readings, attackStats } = this
    const [root, name] = path
    if (root === 'conditional' || root === 'art' || root === 'artSet')
      readings.onRead(path, this.layers)
    else if (
      !attackStats ||
      (root !== 'hit' &&
        root !== 'infusion' &&
        !attackStats.has(path.join('.')))
    )
      return
    const holds = root === 'hit' && name === 'hitMode' ? MODE : READING
    if (readings.holds < holds) readings.holds = holds
  }
  /** What the topmost layer that has this path has there */
  first(path: Path): Value {
    this.tell(path)
    for (const layer of this.layers) {
      const node = objPathValue(layer, path) as AnyNode | undefined
      if (node) return this.get(node)
    }
    return undefined
  }
  private all(path: Path): AnyNode[] {
    this.tell(path)
    return this.layers
      .map((layer) => objPathValue(layer, path) as AnyNode)
      .filter((node) => node)
  }

  private smallest(nodes: readonly StrNode[]): string | undefined {
    let smallest: string | undefined
    for (const node of nodes) {
      const value = this.get(node)
      if (smallest === undefined || (value && value < smallest))
        smallest = value
    }
    return smallest
  }

  private valueOf(node: AnyNode): Value {
    const { operation } = node
    switch (operation) {
      case 'const':
        return node.value
      case 'add':
      case 'mul':
      case 'min':
      case 'max':
      case 'res':
      case 'sum_frac':
        return allOperations[operation](node.operands.map((x) => this.get(x)))
      case 'threshold': {
        const [value, threshold, pass, fail] = node.operands
        const [own, least] = [this.get(value), this.get(threshold)]
        return this.get(own >= least ? pass : fail)
      }
      case 'subscript':
        return node.list[this.get(node.operands[0])] ?? Number.NaN
      case 'read': {
        const { accu, path, type } = node
        if (accu === undefined)
          return (
            this.first(path) ?? (type === 'string' ? undefined : Number.NaN)
          )
        const nodes = this.all(path)
        return accu === 'small'
          ? this.smallest(nodes as StrNode[])
          : allOperations[accu]((nodes as NumNode[]).map((x) => this.get(x)))
      }
      case 'data':
        return (node.reset ? this.origin : this)
          .child(node.data)
          .get(node.operands[0])
      case 'match': {
        const [own, other, match, unmatch] = node.operands
        const [a, b] = [this.get(own), this.get(other)]
        return this.get(a === b ? match : unmatch)
      }
      case 'lookup': {
        const key = this.get(node.operands[0])
        const selected = node.table[key!] ?? node.operands[1]
        if (!selected) throw new Error(`Lookup Fail with key ${key}`)
        return this.get(selected)
      }
      case 'prio':
        for (const operand of node.operands) {
          const value = this.get(operand)
          if (value !== undefined) return value
        }
        return undefined
      case 'small':
        return this.smallest(node.operands)
      default:
        assertUnreachable(operation)
    }
  }
}
