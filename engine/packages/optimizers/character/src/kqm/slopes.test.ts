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
import { describe, expect, it } from 'vitest'
import { graphReading, graphValues, kqmFormulaIR } from './formulaIR.js'
import { withSlopes } from './slopes.js'

const atk = dynRead('atk')
const em = dynRead('eleMas')
const cr = dynRead('critRate_')
const STATS = { atk: 1800, eleMas: 240, critRate_: 0.6 }
type Stats = typeof STATS

/**
 * Each formula's value and its slopes as `withSlopes` gives them, and the slopes told from its
 * value a little to either side
 */
function slopesOf(
  formulas: OptNode[],
  stats: Partial<Stats> = {},
  by: readonly (keyof Stats)[] = ['atk', 'eleMas', 'critRate_']
) {
  const plain = kqmFormulaIR(formulas)
  const columns = [
    ...plain.columns,
    ...by.filter((key) => !plain.columns.includes(key)),
  ]
  const ir = { ...plain, columns }
  const graph = withSlopes(
    ir,
    by.map((key) => columns.indexOf(key))
  )
  const at = Float64Array.from(
    columns,
    (key) => ({ ...STATS, ...stats })[key as keyof Stats]
  )
  const values = graphValues(ir)
  const out = graphValues(graph)(at)
  const n = formulas.length
  const near = (key: string, more: number) => {
    const moved = at.slice()
    moved[columns.indexOf(key)] += more
    return values(moved)
  }
  return {
    values: Array.from(out.subarray(0, n)),
    plain: Array.from(values(at)),
    slopes: formulas.map((_, f) =>
      by.map((_, j) => out[n + f * by.length + j])
    ),
    told: formulas.map((_, f) =>
      by.map((key) => {
        const step = STATS[key] * 1e-5
        return (near(key, step)[f] - near(key, -step)[f]) / (2 * step)
      })
    ),
  }
}

function expectRight(...args: Parameters<typeof slopesOf>) {
  const found = slopesOf(...args)
  expect(found.values).toEqual(found.plain)
  for (const [f, slopes] of found.slopes.entries())
    for (const [j, slope] of slopes.entries()) {
      const told = found.told[f][j]
      expect(Math.abs(slope - told)).toBeLessThanOrEqual(
        1e-6 * Math.max(Math.abs(told), 1e-3)
      )
    }
  return found
}

describe('how much a formula changes with each stat', () => {
  it('sums and products, a stat in both and twice in one', () => {
    expectRight([sum(prod(atk, 2.5), prod(em, atk, 0.01), 300)])
    expectRight([prod(atk, atk, cr)])
  })

  it('caps: only what decides them counts', () => {
    const { slopes } = expectRight([min(cr, 1), min(sum(cr, 0.7), 1)])
    expect(slopes).toEqual([
      [0, 0, 1],
      [0, 0, 0],
    ])
    expectRight([max(prod(atk, 0.1), em), max(prod(atk, 0.2), em)])
  })

  it('a threshold passes on the side it is on', () => {
    const pays = threshold(em, 200, prod(atk, 2), prod(atk, cr))
    expect(expectRight([pays]).slopes).toEqual([[2, 0, 0]])
    expect(expectRight([pays], { eleMas: 100 }).slopes).toEqual([
      [STATS.critRate_, 0, STATS.atk],
    ])
  })

  it('RES in each of its three parts', () => {
    for (const critRate_ of [0.2, 0.6, 1.4])
      expectRight([res(sum(cr, -0.5)), prod(atk, res(cr))], { critRate_ })
  })

  it("Elemental Mastery's share, over a constant and over a stat", () => {
    expectRight([frac(em, 1400), prod(atk, sum(1, prod(6, frac(em, 2000))))])
    expectRight([frac(em, sum(prod(atk, 0.5), 100))])
    expectRight([frac(cr, 0.4), frac(cr, sum(prod(atk, 0.001), cr))])
  })

  it('several formulas that share parts: each has slopes of its own', () => {
    const crit = sum(1, prod(min(cr, 1), 1.5))
    const hit = prod(atk, crit)
    const { slopes } = expectRight([hit, prod(hit, em), sum(hit, em), em])
    expect(slopes).toHaveLength(4)
    expect(slopes[3]).toEqual([0, 1, 0])
  })

  it('a constant, and a stat the formula does not read: no slope', () => {
    expect(slopesOf([constant(5)]).slopes).toEqual([[0, 0, 0]])
    expect(slopesOf([prod(atk, 2)], {}, ['critRate_']).slopes).toEqual([[0]])
  })

  it('formulas made at random, each at a place where it is smooth', () => {
    let seed = 7
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const any = <T>(list: readonly T[]) =>
      list[Math.floor(random() * list.length)]
    /** Of about 1, so that no part drowns the rest */
    const stats = [prod(atk, 1 / 1800), prod(em, 1 / 240), prod(cr, 1 / 0.6)]
    const made = (depth: number): OptNode => {
      if (!depth || random() < 0.15) return any(stats) as OptNode
      const part = () => made(depth - 1)
      const share = 0.3 + random()
      return any([
        () => sum(part(), prod(part(), share)),
        () => prod(part(), part()),
        () => min(part(), prod(part(), share)),
        () => max(part(), prod(part(), share)),
        () => threshold(part(), share, part(), part()),
        () => res(sum(part(), -share)),
        () => frac(part(), 1 + share),
      ])() as OptNode
    }
    let smooth = 0
    for (let i = 0; i < 300; i++) {
      const { slopes, told } = slopesOf([made(4)])
      // (next to a bend or a step the two sides tell something else)
      const isSmooth = told[0].every(
        (x, j) => Math.abs(x - slopes[0][j]) <= 1e-5 * Math.max(Math.abs(x), 1)
      )
      if (isSmooth) smooth++
    }
    expect(smooth).toBeGreaterThanOrEqual(297)
  })
})

it('a formula reads the same stats from columns in another order, with more among them', () => {
  const ir = kqmFormulaIR([sum(prod(atk, cr), em), threshold(em, 200, atk, cr)])
  const columns = ['critRate_', 'hp', 'eleMas', 'atk']
  const other = graphReading(ir, columns, (key) => columns.indexOf(key))
  const read = ({ columns }: { columns: readonly string[] }) =>
    Float64Array.from(columns, (key) => STATS[key as keyof Stats] ?? 1e6)
  expect(Array.from(graphValues(other)(read(other)))).toEqual(
    Array.from(graphValues(ir)(read(ir)))
  )
  // (the one it was made of stays as it was)
  expect(ir.columns).not.toEqual(columns)
})
