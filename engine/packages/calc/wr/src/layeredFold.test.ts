import { objPathValue } from '@genshin-optimizer/common/util'
import type { OptNode } from './optimization'
import {
  allOperations,
  constantFold,
  constantFolder,
  precompute,
} from './optimization'
import type { AnyNode, Data, NumNode, StrNode } from './type'
import {
  compareEq,
  constant,
  customRead,
  customStringRead,
  data,
  equal,
  lookup,
  max,
  prod,
  resetData,
  stringPrio,
  subscript,
  sum,
  threshold,
} from './utils'

const keep = (r: { path: readonly string[] }) => r.path[0] !== 'dyn'
const MOVES = ['normal', 'charged', 'skill']
const STATS = ['atk', 'hp', 'crit']

/** A formula's value in `layers`, worked out from scratch: nothing is remembered */
function evaluate(
  node: AnyNode,
  layers: Data[],
  dyn: Record<string, number>
): number | string | undefined {
  const at = (n: AnyNode) => evaluate(n, layers, dyn)
  const numbers = () => node.operands.map((n) => at(n) as number)
  switch (node.operation) {
    case 'const':
      return node.value
    case 'read': {
      if (node.path[0] === 'dyn') return dyn[node.path[1]]
      const set = layers.map((l) => objPathValue(l, node.path)).filter((n) => n)
      if (node.accu === 'add') return set.reduce((s, n) => s + at(n), 0)
      return set.length ? at(set[set.length - 1]) : undefined
    }
    case 'data':
      return evaluate(
        node.operands[0],
        [...(node.reset ? [] : layers), node.data],
        dyn
      )
    case 'lookup':
      return at(node.table[at(node.operands[0])!] ?? node.operands[1]!)
    case 'match': {
      const [a, b, same, other] = node.operands
      return at(at(a) === at(b) ? same : other)
    }
    case 'prio':
      return node.operands.map(at).find((v) => v !== undefined)
    case 'small':
      return (node.operands.map(at) as string[])
        .filter((v) => v !== undefined)
        .sort()[0]
    case 'subscript':
      return node.list[at(node.operands[0]) as number]
    default:
      return allOperations[node.operation](numbers())
  }
}
const run = (node: OptNode, values: Record<string, number>) =>
  precompute([node], {}, (r) => r.path[1], 1)([{ values }])[0]

describe('formulas folded in layers of data', () => {
  const move = customStringRead(['hit', 'move'])
  const premod = Object.fromEntries(
    STATS.map((key) => [
      key,
      { ...customRead(['premod', key]), accu: 'add' as const },
    ])
  )
  const member = (extra: Partial<Record<string, object>> = {}): Data =>
    ({
      premod: {
        atk: sum(customRead(['dyn', 'atk']), 3),
        hp: customRead(['dyn', 'hp']),
        ...extra['premod'],
      },
    }) as unknown as Data

  test('a part that reads nothing they set is folded once for all layers', () => {
    const fold = constantFolder(keep)
    const own = member()
    const stats = max(premod['atk'], prod(premod['hp'], 2))
    const hit = (layer: object) => {
      const node = prod(stats, sum(1, equal(move, 'charged', 5)))
      return resetData(data(node, layer as Data), own)
    }
    const partsOf = (node: OptNode) => node.operands as readonly OptNode[]
    const hits = [
      hit({ hit: { move: constant('charged') } }),
      hit({ hit: { move: constant('normal') }, premod: { crit: constant(1) } }),
      hit({ hit: { move: constant('normal') }, premod: { hp: constant(9) } }),
    ]
    // (what was folded before a path was known to be set by a layer is folded again)
    constantFolder(keep)(hits, {})
    const [charged, plain, stronger] = fold(hits, {})
    const stat = partsOf(charged)[0]
    expect(stat.operation).toBe('max')
    expect(plain).toBe(stat)
    expect(stronger).not.toBe(stat)
    // (the part of it that the layer leaves alone is still the same one)
    expect(partsOf(stronger)[0]).toBe(partsOf(stat)[0])
    const dyn = { atk: 10, hp: 20 }
    expect([charged, plain, stronger].map((n) => run(n, dyn))).toEqual([
      240, 40, 58,
    ])
  })

  test('layers that set the same are one: a formula in either is folded once', () => {
    const fold = constantFolder(keep)
    const own = member()
    const node = prod(premod['atk'], equal(move, 'charged', 5))
    const layer = (): Data =>
      ({ hit: { move: constant('charged') } }) as unknown as Data
    const [one, other] = fold(
      [
        resetData(data(node, layer()), own),
        resetData(data(node, layer()), own),
      ],
      {}
    )
    expect(other).toBe(one)
  })

  test('a path that a layer sets for the first time was read before', () => {
    const fold = constantFolder(keep)
    const path = ['hit', `first ${Math.random()}`]
    const read = customStringRead(path)
    const node = sum(premod['atk'], equal(read, 'x', 100))
    const own = member()
    const inLayer = (layer: object) => resetData(data(node, layer as Data), own)
    const [before] = fold([inLayer({ hit: { move: constant('normal') } })], {})
    const [after] = fold([inLayer({ hit: { [path[1]]: constant('x') } })], {})
    expect(run(before, { atk: 1 })).toBe(4)
    expect(run(after, { atk: 1 })).toBe(104)
  })

  /** (the same numbers each time) */
  const random = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }

  test.each([
    1, 2, 3, 4, 5, 6, 7, 8,
  ])('whatever was folded before, a formula is what it is on its own (%i)', (seed) => {
    const next = random(seed)
    const pick = <T>(list: readonly T[]) =>
      list[Math.floor(next() * list.length)]
    const stat = () => premod[pick(STATS)]
    const total = Object.fromEntries(
      STATS.map((key) => [key, customRead(['total', key])])
    )
    const strings: StrNode[] = [
      move,
      customStringRead(['hit', 'ele']),
      constant('charged'),
      constant(undefined),
    ]
    const formulas: NumNode[] = [stat(), stat(), constant(2)]
    const some = () => pick(formulas)
    // (what a layer sets reads only what is under it: no cycles)
    const layerOf = (): Data => {
      const layer: Record<string, Record<string, AnyNode>> = {}
      const set = (key: string, name: string, node: AnyNode) => {
        layer[key] = { ...layer[key], [name]: node }
      }
      const dyn = customRead(['dyn', pick(STATS)])
      if (next() < 0.6) set('hit', 'move', constant(pick(MOVES)))
      if (next() < 0.3)
        set('hit', 'ele', pick([constant('skill'), stringPrio(move, 'skill')]))
      if (next() < 0.3)
        set('premod', pick(STATS), constant(Math.floor(next() * 9)))
      if (next() < 0.2)
        set(
          'premod',
          pick(STATS),
          prod(dyn, compareEq(move, pick(MOVES), 2, 1))
        )
      if (next() < 0.1) set('total', pick(STATS), sum(stat(), 1))
      return layer as unknown as Data
    }
    const make: (() => NumNode)[] = [
      () => sum(some(), some(), Math.floor(next() * 3)),
      () => prod(some(), some()),
      () => max(some(), some()),
      () => total[pick(STATS)],
      () => threshold(some(), 4, some(), some()),
      () => threshold(customRead(['dyn', pick(STATS)]), 4, some(), some()),
      () => equal(pick(strings), pick(strings), some()),
      () => lookup(pick(strings), { normal: some(), skill: some() }, some()),
      () =>
        subscript(
          lookup(move, { skill: constant(1), charged: constant(2) }, 0),
          [5, 6, 7]
        ),
      () => data(some(), layerOf()),
    ]
    for (let i = 0; i < 40; i++) {
      formulas.push(pick(make)())
      if (next() < 0.2)
        strings.push(
          next() < 0.5
            ? stringPrio(pick(strings), pick(strings))
            : threshold(
                customRead(['dyn', pick(STATS)]),
                5,
                pick(strings),
                pick(strings)
              )
        )
    }
    const owns = [0, 1].map(() =>
      member({ premod: { crit: constant(Math.floor(next() * 5)) } })
    )
    for (const own of owns)
      (own as { total?: object }).total = {
        atk: sum(premod['atk'], lookup(move, { charged: premod['crit'] }, 0)),
        hp: prod(premod['hp'], 2),
        crit: equal(move, 'normal', premod['crit']),
      }

    const fold = constantFolder(keep)
    let compared = 0
    for (let i = 0; i < 150; i++) {
      let node = some()
      for (let depth = Math.floor(next() * 3); depth > 0; depth--)
        node = data(node, layerOf())
      const formula = resetData(node, pick(owns))
      const [folded] = fold([formula], {})
      expect(folded).toEqual(constantFold([formula], {}, keep)[0])
      for (const values of [
        { atk: 1, hp: 6, crit: 3 },
        { atk: 7, hp: 2.5, crit: 8 },
      ]) {
        const value = evaluate(formula, [], values) as number
        if (!Number.isFinite(value) || Math.abs(value) > 1e200) continue
        expect(run(folded, values)).toBeCloseTo(value, 6)
        compared++
      }
    }
    expect(compared).toBeGreaterThan(100)
  })
})
