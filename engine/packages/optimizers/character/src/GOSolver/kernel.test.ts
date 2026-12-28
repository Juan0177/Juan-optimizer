import type { OptNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  dynRead,
  frac,
  max,
  min,
  prod,
  res,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { describe, expect, test } from 'vitest'
import { computeNodeRange } from '../ranges.js'
import type { KernelData, KernelPlot, KernelSpec } from './kernel.js'
import {
  compileKernel,
  kernelSource,
  lastSlotRanges,
  newKernelState,
  testing,
} from './kernel.js'
import { liveLines } from './kernelParts.js'

function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const K = 7
const keys = [...Array(K).keys()].map((k) => `s${k}`)

/** A formula DAG whose nodes share operands, so values cross between parts */
function formulas(rand: () => number, size: number, nCons: number) {
  const pool: OptNode[] = keys.map((k) => dynRead(k) as OptNode)
  const pick = () => pool[Math.floor(rand() * pool.length)]
  const c = () => Math.round((rand() * 4 - 1) * 16) / 16
  for (let i = 0; i < size; i++) {
    const r = rand()
    const node =
      r < 0.25
        ? sum(pick(), pick(), c())
        : r < 0.45
          ? prod(pick(), rand() < 0.5 ? pick() : c())
          : r < 0.55
            ? min(pick(), pick())
            : r < 0.65
              ? max(pick(), c())
              : r < 0.75
                ? threshold(pick(), c(), pick(), c())
                : r < 0.85
                  ? res(pick())
                  : frac(pick(), c())
    pool.push(node as OptNode)
  }
  const tail = pool.slice(keys.length)
  const target = sum(...tail.slice(-8)) as OptNode
  const cons = [...Array(nCons).keys()].map(
    (i) => sum(tail[i * 7], tail[tail.length - 2 - i]) as OptNode
  )
  return { target, cons }
}

function data(rand: () => number, n: number[]): KernelData {
  const A = n.map((count) =>
    Float64Array.from({ length: count * K }, () =>
      rand() < 0.3 ? 0 : Math.round((rand() * 2 - 0.4) * 64) / 64
    )
  )
  const R = [0, 1, 2, 3].map((l) => {
    const r = new Float64Array(2 * K)
    for (let m = l + 1; m < 5; m++)
      for (let k = 0; k < K; k++) {
        let lo = Number.POSITIVE_INFINITY,
          hi = Number.NEGATIVE_INFINITY
        for (let i = 0; i < n[m]; i++) {
          lo = Math.min(lo, A[m][i * K + k])
          hi = Math.max(hi, A[m][i * K + k])
        }
        r[2 * k] += lo
        r[2 * k + 1] += hi
      }
    return r
  })
  const base = Float64Array.from({ length: K }, () => rand())
  return { A, n, base, R }
}

function specOf(
  nodes: OptNode[],
  nCons: number,
  d: KernelData,
  plot: boolean,
  withRanges: boolean
): KernelSpec {
  const reads = Object.fromEntries(
    keys.map((key, k) => {
      let lo = d.base[k],
        hi = d.base[k]
      for (let l = 0; l < 5; l++) {
        let a = Number.POSITIVE_INFINITY,
          b = Number.NEGATIVE_INFINITY
        for (let i = 0; i < d.n[l]; i++) {
          a = Math.min(a, d.A[l][i * K + k])
          b = Math.max(b, d.A[l][i * K + k])
        }
        lo += a
        hi += b
      }
      return [key, { min: lo, max: hi }]
    })
  )
  return {
    nodes,
    mins: nodes.slice(1, 1 + nCons).map((_, i) => (i ? -2 : -1)),
    plot,
    column: new Map(keys.map((key, k) => [key, k])),
    K,
    ranges: withRanges ? computeNodeRange(nodes, reads) : undefined,
    boundTarget: !plot,
    boundLevels: [3],
  }
}

function run(spec: KernelSpec, d: KernelData, thr: number, plot: boolean) {
  const state = newKernelState(4, thr)
  const missed: number[] = []
  if (plot) {
    const len = 40
    state.plot = {
      scale: 0.25,
      base: -20,
      V: new Float64Array(len).fill(Number.NEGATIVE_INFINITY),
      X: new Float64Array(len),
      I: new Int32Array(len * 5),
      D: new Uint8Array(len),
      miss: (...args: number[]) => missed.push(...args),
    } satisfies KernelPlot
  }
  compileKernel(spec)(d, state)
  const p = state.plot
  return {
    topV: [...state.topV],
    topI: [...state.topI],
    thr: state.thr,
    tested: state.tested,
    failed: state.failed,
    skipped: state.skipped,
    plot: p && [[...p.V], [...p.X], [...p.I], [...p.D], missed],
  }
}

/** Same values to the bit (-0 and NaN included) */
function same(a: unknown, b: unknown) {
  expect(
    JSON.stringify(a, (_, v) =>
      Object.is(v, -0)
        ? '-0'
        : typeof v === 'number' && !Number.isFinite(v)
          ? String(v)
          : v
    )
  ).toBe(
    JSON.stringify(b, (_, v) =>
      Object.is(v, -0)
        ? '-0'
        : typeof v === 'number' && !Number.isFinite(v)
          ? String(v)
          : v
    )
  )
}

test('text where a number goes is refused, not run', () => {
  const text = '0),(globalThis.textRan=true),(0' as unknown as number
  const d = data(rng(3), [1, 1, 1, 1, 1])
  for (const node of [constant(text), sum(dynRead('s0'), constant(text))])
    expect(() =>
      compileKernel(specOf([node as OptNode], 0, d, false, false))
    ).toThrow(TypeError)
  expect(globalThis).not.toHaveProperty('textRan')
})

describe('live statements', () => {
  test('are those an output reads, directly, through others, or from another group', () => {
    const line = (name: string, expr: string) => ({
      code: `const ${name}=${expr};`,
      decl: [name],
    })
    const [first, second] = liveLines(
      [
        [
          line('a', '1'),
          line('b', 'a+1'),
          line('c', '5'),
          line('ab', 'Math.max(a,b)'),
        ],
        [line('d', 'b*2'), line('e', 'c'), line('f', 'd+ab')],
      ],
      [[], ['f']]
    )
    expect(first.map((l) => l.decl[0])).toEqual(['a', 'b', 'ab'])
    expect(second.map((l) => l.decl[0])).toEqual(['d', 'f'])
  })
})

describe('x / (x + c) bounds', () => {
  const bound = (c: OptNode) => {
    const iv = testing.emitInterval(
      [[frac(dynRead('x') as OptNode, c) as OptNode]],
      (key) => (key === 'x' ? ['L[0]', 'H[0]'] : ['L[1]', 'H[1]']),
      'u_'
    )
    const [lo, hi] = iv.outs[0][0]
    return new Function('L', 'H', `${iv.codes[0]};return [${lo},${hi}]`) as (
      L: number[],
      H: number[]
    ) => number[]
  }
  test('are the values of the box corners a build can reach', () => {
    expect(bound(constant(1400))([100, 0], [600, 0])).toEqual([
      100 / 1500,
      600 / 2000,
    ])
    const corners = [
      [0.2, 1],
      [0.2, 3],
      [0.9, 1],
      [0.9, 3],
    ].map(([x, c]) => x / (x + c))
    expect(bound(dynRead('c') as OptNode)([0.2, 1], [0.9, 3])).toEqual([
      Math.min(...corners),
      Math.max(...corners),
    ])
    expect(bound(constant(-1))([0.5, 0], [2, 0])).toEqual([
      Number.NEGATIVE_INFINITY,
      Number.POSITIVE_INFINITY,
    ])
  })
})

describe('a kernel in parts', () => {
  let pruned = 0
  test('is split past wholeChars, else the whole source as before', () => {
    const rand = rng(1)
    const { target, cons } = formulas(rand, 300, 1)
    const d = data(rand, [3, 3, 3, 3, 3])
    const spec = specOf([target, ...cons], 1, d, false, true)
    const whole = kernelSource({
      ...spec,
      wholeChars: Number.POSITIVE_INFINITY,
    })
    expect(whole).not.toContain('function fp0(')
    const parts = kernelSource({
      ...spec,
      wholeChars: 0,
      partChars: 500,
      inlineChars: 0,
    })
    expect(parts).toContain('function fp0(')
    expect(parts).toContain('function fb3_0(')
    expect(parts.match(/function fp\d+\(/g)!.length).toBeGreaterThan(3)
  })

  for (const seed of [2, 3, 4, 5, 6, 7])
    for (const plot of [false, true])
      test(`gives the same builds, counts and values (seed ${seed}${plot ? ', plot' : ''})`, () => {
        const rand = rng(seed)
        const nCons = seed % 3
        const { target, cons } = formulas(rand, 60 + seed * 40, nCons)
        const nodes = [target, ...cons]
        if (plot) nodes.push(cons[0] ?? target)
        const d = data(rand, [2, 3, 3, 4, 5])
        const spec = specOf(nodes, nCons, d, plot, seed % 2 === 0)
        const whole = { ...spec, wholeChars: Number.POSITIVE_INFINITY }
        const all = run(whole, d, Number.NEGATIVE_INFINITY, plot)
        // a threshold the bounds prune with
        const thr = plot ? Number.NEGATIVE_INFINITY : all.topV[2]
        const expected = run(whole, d, thr, plot)
        pruned += expected.skipped
        for (const inlineChars of [0, 300, 1_000_000])
          for (const partChars of [1, 40, 400, 4000]) {
            const parts = { ...spec, wholeChars: 0, partChars, inlineChars }
            same(run(parts, d, Number.NEGATIVE_INFINITY, plot), all)
            same(run(parts, d, thr, plot), expected)
          }
      })

  test('was checked with bounds that prune', () =>
    expect(pruned).toBeGreaterThan(0))

  test('keeps every function under the size V8 optimizes, with the values it loads and stores', () => {
    const rand = rng(11)
    // each statement reads earlier ones from anywhere: most of a part's reads cross parts
    const pool: OptNode[] = keys.map((k) => dynRead(k) as OptNode)
    const pick = () => pool[Math.floor(rand() * pool.length)]
    for (let i = 0; i < 3000; i++)
      pool.push(
        (i % 2
          ? sum(pick(), pick(), pick(), pick(), pick(), pick())
          : prod(pick(), pick(), pick())) as OptNode
      )
    const target = sum(...pool.slice(-40)) as OptNode
    const cons = [
      sum(pool[50], pool[900]),
      sum(pool[400], pool[2000]),
    ] as OptNode[]
    const d = data(rand, [2, 2, 2, 2, 2])
    const source = kernelSource(specOf([target, ...cons], 2, d, false, true))
    const functions = source
      .split('\n')
      .filter((l) => l.startsWith('function f'))
    expect(functions.length).toBeGreaterThan(3)
    for (const f of functions) expect(f.length).toBeLessThanOrEqual(8_000)
    const loop = source.slice(source.indexOf('return function kernel'))
    expect(loop.length).toBeLessThan(10_000)
  })
})

describe('last-slot group bounds', () => {
  test.each([
    0,
    Number.POSITIVE_INFINITY,
  ])('agrees with exhaustive top four and tracks the final partial group (wholeChars %s)', (wholeChars) => {
    const random = rng(921)
    const d = data(random, [2, 3, 3, 4, 19])
    const blocks = lastSlotRanges(d.A[4], 19, K)
    expect(blocks?.length).toBe(4)
    const nodes = [
      sum(dynRead('s0'), prod(dynRead('s1'), dynRead('s2'))),
      dynRead('s3'),
    ]
    const spec = { ...specOf(nodes, 1, d, false, true), wholeChars }
    let skipped = 0
    for (const min of [0, 1, 3, 8, -1]) {
      const limited = { ...spec, mins: [min] }
      const expected = run(
        { ...limited, boundLevels: [] },
        d,
        Number.NEGATIVE_INFINITY,
        false
      )
      const got = run(
        limited,
        { ...d, blocks },
        Number.NEGATIVE_INFINITY,
        false
      )
      same(got.topV, expected.topV)
      same(got.topI, expected.topI)
      expect(got.tested + got.skipped).toBe(2 * 3 * 3 * 4 * 19)
      skipped +=
        got.skipped - run(limited, d, Number.NEGATIVE_INFINITY, false).skipped
    }
    expect(skipped).toBeGreaterThan(0)
  })
  test('the same loop keeps independent minimums when searches overlap', () => {
    const d = data(rng(92), [2, 2, 2, 2, 2])
    const spec = specOf([dynRead('s0'), dynRead('s1')], 1, d, false, true)
    const loose = compileKernel(spec)
    const strict = compileKernel({ ...spec, mins: [100] })
    spec.mins[0] = 100
    const a = newKernelState(1, Number.NEGATIVE_INFINITY),
      b = newKernelState(1, Number.NEGATIVE_INFINITY)
    strict(d, b)
    loose(d, a)
    expect(b.topV[0]).toBe(Number.NEGATIVE_INFINITY)
    expect(Number.isFinite(a.topV[0])).toBe(true)
  })
})
