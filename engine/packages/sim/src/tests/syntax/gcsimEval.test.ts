import { describe, expect, it } from 'vitest'
import { evaluateGcsim, type GcsimLookup } from '../../gcsimEval'
import { parseGcsimExpr } from '../../gcsimScript'

const run = (text: string, lookup?: Partial<GcsimLookup>) => {
  const expr = parseGcsimExpr(text)
  expect(expr, text).toBeDefined()
  return evaluateGcsim(expr!, {
    field: () => undefined,
    call: () => undefined,
    ...lookup,
  })
}

describe('evaluateGcsim', () => {
  it('compares strings by string value rather than numeric coercion', () => {
    const lookup: Partial<GcsimLookup> = {
      field: (path) => (path[0] === 'keys' ? path.join('.') : undefined),
    }
    expect(run('"pyro" == "hydro"', lookup)).toBe(0)
    expect(run('"pyro" != "hydro"', lookup)).toBe(1)
    expect(run('"pyro" == "pyro"', lookup)).toBe(1)
    expect(run('"pyro" != "pyro"', lookup)).toBe(0)
    expect(run('.keys.char.xiangling == .keys.char.bennett', lookup)).toBe(0)
    expect(run('.keys.char.xiangling != .keys.char.bennett', lookup)).toBe(1)
    expect(run('.keys.char.xiangling == .keys.char.xiangling', lookup)).toBe(1)
    expect(run('.keys.char.xiangling == 0', lookup)).toBe(0)
    expect(run('"" == 0', lookup)).toBe(0)
    expect(run('"" != 0', lookup)).toBe(1)
    expect(run('"1" == 1', lookup)).toBe(0)
  })

  it('evaluates numeric arithmetic, comparisons and short-circuit logic', () => {
    let calls = 0
    const lookup: Partial<GcsimLookup> = {
      call: () => {
        calls++
        return 1
      },
    }
    expect(run('2 + 3 * 4')).toBe(14)
    expect(run('10 / 0')).toBe(0)
    expect(run('10 % 0')).toBe(0)
    expect(run('0 && f()', lookup)).toBe(0)
    expect(calls).toBe(0)
    expect(run('1 || f()', lookup)).toBe(1)
    expect(calls).toBe(0)
    expect(run('!0')).toBe(1)
    expect(run('!2')).toBe(0)
  })
})
