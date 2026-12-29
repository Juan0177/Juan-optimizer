import type { EvaluatedGaussian } from '@genshin-optimizer/gi/upopt'
import { describe, expect, it } from 'vitest'
import { outcomeList } from './outcomes'

/** `count` outcomes of the same probability, with every third one keeping the constraints */
const collect = (count: number, worthOf: (i: number) => number) => {
  const list = outcomeList()
  for (let i = 0; i < count; i++)
    list.add(1 / count, {
      constr_prob: i % 3 ? 0 : 1,
      f_mu: [worthOf(i)],
    } as unknown as EvaluatedGaussian)
  return list.result()
}
const total = (list: Float64Array) => list.reduce((sum, v) => sum + v, 0)

describe('outcomeList', () => {
  it('keeps every outcome while there are few', () => {
    const { p, met, value } = collect(3000, (i) => i)
    expect(value).toEqual(Float64Array.from({ length: 3000 }, (_, i) => i))
    expect(total(p)).toBeCloseTo(1, 10)
    expect(total(met)).toBeCloseTo(1 / 3, 10)
    expect(met[1]).toBe(0)
  })

  it('puts a great many together by value, losing none of it', () => {
    const count = 300_000
    const worthOf = (i: number) => 40_000 + ((i * 7919) % count) / 10
    const { p, met, value } = collect(count, worthOf)
    expect(value.length).toBeLessThanOrEqual(20_000)
    expect(total(p)).toBeCloseTo(1, 10)
    expect(total(met)).toBeCloseTo(1 / 3, 10)
    // (each at its average: the average of all stays, and no value moves by a 1000th of the range)
    expect(total(p.map((of, i) => of * value[i]))).toBeCloseTo(54_999.95, 5)
    expect(value[0]).toBeLessThan(40_000 + 30)
    expect(value.at(-1)).toBeGreaterThan(70_000 - 30)
    const below = (limit: number) => total(p.filter((_, i) => value[i] < limit))
    for (const share of [0.1, 0.35, 0.5, 0.8])
      expect(below(40_000 + share * 30_000)).toBeCloseTo(share, 3)
  })

  it('has one place for outcomes that are all the same', () => {
    const { p, value } = collect(25_000, () => 5)
    expect(value).toHaveLength(1)
    expect(value[0]).toBeCloseTo(5, 10)
    expect(total(p)).toBeCloseTo(1, 10)
  })
})
