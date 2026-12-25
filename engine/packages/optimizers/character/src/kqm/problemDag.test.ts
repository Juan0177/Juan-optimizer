import type { OptNode } from '@genshin-optimizer/gi/wr'
import { precomputeSource } from '@genshin-optimizer/gi/wr'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { kqmFormulaIR, withStatOutput } from './formulaIR.js'
import type { KqmScore } from './problem.js'
import { kqmProblem, scoreAt } from './problem.js'
import { TRIES } from './tries.js'
import { wasmTries } from './wasmScore.js'

/** problem.js loaded anew with parseFormulaDag spied on (other files may have loaded it already) */
async function withSpiedParse() {
  vi.resetModules()
  vi.doMock('./formulaDag.js', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./formulaDag.js')>()
    return { ...actual, parseFormulaDag: vi.fn(actual.parseFormulaDag) }
  })
  const { parseFormulaDag } = await import('./formulaDag.js')
  const problem = await import('./problem.js')
  vi.doUnmock('./formulaDag.js')
  return { ...problem, parse: vi.mocked(parseFormulaDag) }
}

/** The same scores but for rounding (the Wasm code adds the terms up in another order) */
function expectSame(a: KqmScore, b: KqmScore) {
  for (const key of ['total', 'deficit'] as const)
    if (!Object.is(a[key], b[key]))
      expect(Math.abs(a[key] - b[key])).toBeLessThan(1e-12 * Math.abs(b[key]))
}

const val = (k: string) => `(b[0].values["${k}"] ?? 0)`
const spec = {
  source: `const x0=0\n,x1=${val('atk_')}\n,x2=${val('critRate_')}\n,x3=x1*x2;\nreturn [x3,x1]`,
  nTerms: 1,
  mins: [0.5],
  scales: ['atk_', 'critRate_'],
}

describe('a KQM problem', () => {
  afterAll(() => vi.resetModules())

  const read = (key: string): OptNode => ({
    operation: 'read',
    type: 'number',
    path: ['artifact', key],
    operands: [],
  })

  /** Formulas with every operation */
  const everyOperation = (): OptNode[] => {
    const x = read('atk_')
    const set = read('set')
    const two: OptNode = {
      operation: 'const',
      type: 'number',
      value: 2,
      operands: [],
    }
    const fraction: OptNode = { operation: 'sum_frac', operands: [x, set] }
    const res: OptNode = { operation: 'res', operands: [x] }
    return [
      { operation: 'threshold', operands: [set, two, res, fraction] },
      { operation: 'mul', operands: [two, res, fraction] },
      { operation: 'add', operands: [two, res, x, res] },
      { operation: 'min', operands: [x, set] },
      { operation: 'max', operands: [x, set] },
      two,
      fraction,
      x,
    ]
  }

  it.each([
    'atk_',
    'critRate_',
  ])('asks for %s too, read before or not', (key) => {
    const graph = kqmFormulaIR(everyOperation())
    const before = structuredClone(graph)
    const common = { nTerms: 7, mins: [0.5] }
    const more = withStatOutput(graph, key)
    expect(graph).toEqual(before)
    const own = kqmProblem({ ...common, graph, scales: graph.columns })
    for (const backend of ['auto', 'javascript'] as const) {
      const asked = kqmProblem(
        { nTerms: 7, mins: [0.5, 0.3], graph: more, scales: more.columns },
        'auto',
        backend
      )
      for (const amount of [0, 0.2, 0.3, 0.9]) {
        const values = { atk_: 0.7, set: 4, critRate_: 0.1, [key]: amount }
        const { total, cons } = own.run(values)
        for (let i = 0; i < 40; i++)
          expect(asked.run(values)).toEqual({ total, cons: [...cons, amount] })
        expect(scoreAt(asked, asked.statsOf(values)).deficit).toBeCloseTo(
          scoreAt(own, own.statsOf(values)).deficit +
            Math.max(0, (0.3 - amount) / 0.3),
          12
        )
      }
    }
  })

  it('matches the original JS outputs, score and analysis across Wasm branches', () => {
    const formulas = everyOperation()
    const graph = structuredClone(kqmFormulaIR(formulas))
    const common = { nTerms: 6, mins: [0.5, 0], scales: graph.columns }
    const source = precomputeSource(formulas, {}, (r) => r.path[1], 1)
    const original = kqmProblem({ ...common, source })
    const wasm = kqmProblem({ ...common, graph })
    const js = kqmProblem({ ...common, graph }, true, 'javascript')
    expect(wasmTries(graph, common.nTerms, common.mins)).toBeDefined()
    expect(wasm.dag?.()).toEqual(original.dag?.())
    for (const [atk_, set] of [
      [-0.5, 2],
      [-0, 0],
      [0.749, 1],
      [0.75, 2],
      [Number.NaN, 4],
      [Number.POSITIVE_INFINITY, 1],
    ]) {
      const stats = original.statsOf({ atk_, set })
      for (const problem of [wasm, js]) {
        expect(problem.valuesAt(stats)).toEqual(original.valuesAt(stats))
        expectSame(scoreAt(problem, stats), scoreAt(original, stats))
        const needs = problem.requirementsAt(stats)
        problem.requirementsAt(original.statsOf({ atk_: 9, set: 9 }))
        expect(needs).toEqual(original.requirementsAt(stats))
      }
    }
  })

  it('works values out step by step at first, by Wasm once they are asked for again and again', () => {
    const graph = kqmFormulaIR(everyOperation())
    const common = { nTerms: 6, mins: [0.5, 0], scales: graph.columns }
    const js = kqmProblem({ ...common, graph }, false, 'javascript')
    const compiled = vi.spyOn(WebAssembly, 'Module')
    const problem = kqmProblem({ ...common, graph })
    const statsOf = (i: number) =>
      js.statsOf({ atk_: (i % 13) * 0.15 - 0.5, set: i % 5 })
    for (let i = 0; i < 100; i++) {
      expect(problem.valuesAt(statsOf(i))).toEqual(js.valuesAt(statsOf(i)))
      if (i === 5) expect(compiled).not.toHaveBeenCalled()
    }
    expect(compiled).toHaveBeenCalledTimes(1)
    // (a search's tries are compiled when they are needed, and values asked for amid them change none)
    const { tries } = problem
    expect(compiled).toHaveBeenCalledTimes(2)
    compiled.mockRestore()
    tries.fix(statsOf(7))
    tries.values[tries.rows.findIndex((column) => column >= 0) * TRIES] = 0.3
    problem.valuesAt(statsOf(3))
    tries.score(1)
    expectSame(
      { total: tries.totals[0], deficit: tries.deficits[0] },
      scoreAt(js, js.statsOf({ atk_: 0.3, set: 2 }))
    )
  })

  it('scores the same once thousands are scored one by one, amid its own tries and another problem', () => {
    const graph = kqmFormulaIR(everyOperation())
    const common = { nTerms: 6, mins: [0.5, 0], scales: graph.columns, graph }
    const js = kqmProblem(common, false, 'javascript')
    const other = { ...common, mins: [0.1, 3] }
    const otherJs = kqmProblem(other, false, 'javascript')
    const compiled = vi.spyOn(WebAssembly, 'Module')
    const problem = kqmProblem(common)
    const otherProblem = kqmProblem(other)
    const statsOf = (i: number) =>
      js.statsOf({ atk_: (i % 13) * 0.15 - 0.5, set: i % 5 })
    for (let i = 0; i < 2600; i++) {
      expectSame(scoreAt(problem, statsOf(i)), scoreAt(js, statsOf(i)))
      if (i % 200) continue
      expectSame(
        scoreAt(otherProblem, statsOf(i)),
        scoreAt(otherJs, statsOf(i))
      )
      const { tries } = problem
      tries.fix(statsOf(i))
      const row = tries.rows.findIndex((column) => column >= 0)
      for (let t = 0; t < 3; t++) tries.values[row * TRIES + t] = 0.3 * t
      tries.score(3)
      for (let t = 0; t < 3; t++)
        expectSame(
          { total: tries.totals[t], deficit: tries.deficits[t] },
          scoreAt(js, js.statsOf({ atk_: 0.3 * t, set: i % 5 }))
        )
    }
    // one problem's tries, and its scores one by one (the few of the other need no such code)
    expect(compiled).toHaveBeenCalledTimes(2)
    expect(otherProblem.tries).toBeDefined()
    expect(compiled).toHaveBeenCalledTimes(3)
    expectSame(scoreAt(otherProblem, statsOf(4)), scoreAt(otherJs, statsOf(4)))
    expectSame(scoreAt(problem, statsOf(4)), scoreAt(js, statsOf(4)))
    compiled.mockRestore()
  })

  it('works out formulas nested a thousand deep', () => {
    let nested = read('atk_')
    for (let i = 0; i < 1000; i++)
      nested = {
        operation: i % 2 ? 'add' : 'mul',
        operands: [
          nested,
          { operation: 'const', type: 'number', value: 1.001, operands: [] },
          ...(i % 300 ? [] : [read('set')]),
        ],
      }
    const graph = kqmFormulaIR([nested, nested])
    const common = { nTerms: 1, mins: [2], scales: graph.columns, graph }
    const js = kqmProblem(common, false, 'javascript')
    const problem = kqmProblem(common)
    for (let i = 0; i < 40; i++) {
      const stats = js.statsOf({ atk_: i / 7, set: i % 3 })
      expectSame(scoreAt(problem, stats), scoreAt(js, stats))
      expect(problem.valuesAt(stats)).toEqual(js.valuesAt(stats))
    }
  })

  it('keeps each Wasm problem its own values on the thread’s shared scratch memory, also after it grows', () => {
    const reads = Array.from({ length: 12 }, (_, i) => read(`s${i}`))
    const make = (outputs: number) => {
      const formulas = Array.from(
        { length: outputs },
        (_, i): OptNode => ({
          operation: i % 2 ? 'add' : 'mul',
          operands: [reads[i % 12], reads[(i * 5 + 1) % 12]],
        })
      )
      const graph = kqmFormulaIR(formulas)
      const common = { nTerms: outputs - 1, mins: [1], scales: graph.columns }
      expect(wasmTries(graph, common.nTerms, common.mins)).toBeDefined()
      return {
        wasm: kqmProblem({ ...common, graph }),
        js: kqmProblem({ ...common, graph }, false, 'javascript'),
      }
    }
    const small = make(3)
    const medium = make(40)
    const stats = (p: ReturnType<typeof make>, k: number) =>
      p.js.statsOf(
        Object.fromEntries(p.js.columns.map((c, i) => [c, (i + 1) * k]))
      )
    const smallValues = small.wasm.valuesAt(stats(small, 0.5))
    expect(medium.wasm.valuesAt(stats(medium, 2))).toEqual(
      medium.js.valuesAt(stats(medium, 2))
    )
    // (a problem past one 64 KiB page grows the scratch the others use)
    const large = make(9000)
    expectSame(
      scoreAt(large.wasm, stats(large, 0.001)),
      scoreAt(large.js, stats(large, 0.001))
    )
    expect(smallValues).toEqual(small.js.valuesAt(stats(small, 0.5)))
    for (const p of [small, medium, large])
      for (const k of [0, 0.3, 7])
        expectSame(scoreAt(p.wasm, stats(p, k)), scoreAt(p.js, stats(p, k)))
  })

  it('parses its formula DAG only when an exact search asks for it, once', async () => {
    const { kqmProblem, scoreOf, parse } = await withSpiedParse()
    for (const inParts of [false, true]) {
      // (the page spreads each compiled problem into its own, and scores it)
      const problem = { ...kqmProblem(spec, inParts), spec }
      expect(scoreOf(problem, { atk_: 1, critRate_: 0.5 }).total).toBe(0.5)
      expect(parse).not.toHaveBeenCalled()
      const dag = problem.dag?.()
      expect(dag?.nTerms).toBe(1)
      expect(dag?.columns).toEqual(['atk_', 'critRate_'])
      expect(problem.dag?.()).toBe(dag)
      expect(parse).toHaveBeenCalledTimes(1)
      parse.mockClear()
    }
  })

  it('has no DAG for formulas that read stats by name', () => {
    const problem = kqmProblem({
      ...spec,
      source: `const x0=0\n,x1=b[0].values["atk_"];\nreturn [x1,x1]`,
    })
    expect(problem.dag?.()).toBeUndefined()
  })
})
