import { describe, expect, it } from 'vitest'
import { mergeTerms } from './mergeTerms'
import type { OptNode } from './optimization'
import { precompute } from './optimization'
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
} from './utils'

const stats = ['atk', 'crit', 'dmg', 'em', 'set'] as const
const read = (key: string) => dynRead(key) as OptNode
const node = (n: unknown) => n as OptNode

function valuesOf(formulas: OptNode[], values: Record<string, number>) {
  return precompute(formulas, {}, (r) => r.path[1], 1)([{ values }])
}
function operations(formulas: OptNode[]) {
  const seen = new Set<OptNode>()
  let count = 0
  const visit = (n: OptNode) => {
    if (seen.has(n)) return
    seen.add(n)
    if (n.operation !== 'const' && n.operation !== 'read')
      count += Math.max(1, n.operands.length - 1)
    n.operands.forEach(visit)
  }
  formulas.forEach(visit)
  return count
}
/** A repeatable generator of numbers from 0 to 1 */
function numbers(seed: number) {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

/** A random formula of every operation the solver takes */
function randomFormula(next: () => number, depth: number): OptNode {
  if (depth === 0 || next() < 0.15)
    return next() < 0.35
      ? node(constant(Math.round(next() * 40 - 10) / 8))
      : read(stats[Math.floor(next() * stats.length)])
  const child = () => randomFormula(next, depth - 1)
  const list = () => Array.from({ length: 2 + Math.floor(next() * 3) }, child)
  const pick = next()
  if (pick < 0.35) return node(sum(...(list() as never[])))
  if (pick < 0.7) return node(prod(...(list() as never[])))
  if (pick < 0.77) return node(min(...(list() as never[])))
  if (pick < 0.84) return node(max(...(list() as never[])))
  if (pick < 0.88) return node(res(child() as never))
  if (pick < 0.92)
    return node(
      frac(max(1, child() as never) as never, max(1, child() as never) as never)
    )
  return node(
    threshold(
      child() as never,
      child() as never,
      child() as never,
      child() as never
    )
  )
}

describe('mergeTerms', () => {
  it('adds up hits that differ by a constant', () => {
    const hit = (scale: number) =>
      prod(scale, read('atk') as never, sum(1, read('dmg') as never))
    const formula = node(sum(...[1.2, 0.8, 3, 0.5].map(hit)))
    const merged = mergeTerms([formula])
    expect(valuesOf(merged, { atk: 2000, dmg: 0.466 })[0]).toBeCloseTo(
      5.5 * 2000 * 1.466,
      6
    )
    // 5.5 × atk × (1 + dmg)
    expect(operations(merged)).toBe(3)
  })

  it('merges hits behind the same threshold', () => {
    const behind = (value: number) =>
      threshold(read('set') as never, 4, value, 0)
    const formula = node(
      sum(
        prod(2, read('atk') as never, sum(1, behind(0.35))),
        prod(3, read('atk') as never, sum(1, behind(0.35)))
      )
    )
    const merged = mergeTerms([formula])
    expect(operations(merged)).toBeLessThan(operations([formula]))
    expect(valuesOf(merged, { atk: 10, set: 4 })[0]).toBeCloseTo(67.5, 9)
    expect(valuesOf(merged, { atk: 10, set: 3 })[0]).toBeCloseTo(50, 9)
  })

  it('keeps every formula in its place, a constant one too', () => {
    const formulas = [
      node(prod(2, 3)),
      read('crit'),
      node(sum(read('atk') as never, prod(-1, read('atk') as never))),
    ]
    const merged = mergeTerms(formulas)
    expect(valuesOf(merged, { atk: 7, crit: 0.5 })).toEqual([6, 0.5, 0])
  })

  it('gives the same values in no more operations, whatever the formula', () => {
    const next = numbers(7)
    for (let i = 0; i < 400; i++) {
      const formulas = [randomFormula(next, 4), randomFormula(next, 3)]
      const merged = mergeTerms(formulas)
      expect(operations(merged)).toBeLessThanOrEqual(operations(formulas))
      for (let build = 0; build < 5; build++) {
        const values = Object.fromEntries(
          stats.map((key) => [key, Math.round(next() * 64) / 16])
        )
        const expected = valuesOf(formulas, values)
        valuesOf(merged, values).forEach((value, j) => {
          const scale = Math.max(1, Math.abs(expected[j]))
          expect(Math.abs(value - expected[j]) / scale).toBeLessThan(1e-9)
        })
      }
    }
  })
})
