import { afterAll, describe, expect, it, vi } from 'vitest'
import { kqmProblem } from './problem.js'

/** problem.js loaded anew with parseFormulaDag spied on (other files may have loaded it already) */
async function withSpiedParse() {
  vi.resetModules()
  vi.doMock('./analyze.js', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./analyze.js')>()
    return { ...actual, parseFormulaDag: vi.fn(actual.parseFormulaDag) }
  })
  const { parseFormulaDag } = await import('./analyze.js')
  const problem = await import('./problem.js')
  vi.doUnmock('./analyze.js')
  return { ...problem, parse: vi.mocked(parseFormulaDag) }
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
