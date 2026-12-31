import { type CompareRow, compareChartHeight } from './renderCompareChart'

const row = (i: number, extra: Partial<CompareRow> = {}): CompareRow => ({
  label: `Option ${i}`,
  icons: [],
  value: 100 - i,
  base: i === 0,
  ...extra,
})
const rows = (n: number, extra?: (i: number) => Partial<CompareRow>) =>
  Array.from({ length: n }, (_, i) => row(i, extra?.(i)))

describe('compareChartHeight', () => {
  const perRow = compareChartHeight(rows(6)) - compareChartHeight(rows(5))

  it('grows by the row, up to 20', () => {
    expect(perRow).toBeGreaterThan(0)
    expect(compareChartHeight(rows(20)) - compareChartHeight(rows(5))).toBe(
      15 * perRow
    )
    expect(compareChartHeight(rows(51))).toBe(compareChartHeight(rows(20)))
  })

  it('has every row where asked, smaller ones when they are many', () => {
    const all = (n: number) => compareChartHeight(rows(n), true)
    expect(all(20)).toBe(compareChartHeight(rows(20)))
    // (the best 20 and the 100% after them)
    expect(all(21) - all(20)).toBe(perRow)
    // (shrinking to the smallest, not to a shorter picture than with fewer)
    for (const n of [22, 25, 30, 32])
      expect(Math.abs(all(n) / all(21) - 1)).toBeLessThan(0.03)
    expect(all(40)).toBeGreaterThan(all(30))
    expect(all(60)).toBeGreaterThan(all(40))
    expect((all(61) - all(60)) * 1.3).toBeLessThan(perRow)
  })

  it('is that of 20 rows before there are any', () => {
    expect(compareChartHeight()).toBe(compareChartHeight(rows(20)))
    expect(compareChartHeight([])).toBe(compareChartHeight(rows(20)))
  })

  it('has one heading for the unmet options, wherever they start', () => {
    const plain = compareChartHeight(rows(8))
    const from = (first: number) =>
      compareChartHeight(rows(8, (i) => ({ unmet: i >= first })))
    expect(from(3)).toBeGreaterThan(plain)
    expect(from(7)).toBe(from(3))
    expect(from(0)).toBe(from(3))
  })

  it('has no heading when unmet options are among the others', () => {
    expect(compareChartHeight(rows(8, (i) => ({ unmet: i === 3 })))).toBe(
      compareChartHeight(rows(8))
    )
  })

  it('has none on the constellation chart, whose rows keep their order', () => {
    const own = (unmet: boolean) =>
      compareChartHeight(
        rows(7, (i) => ({ personal: 1, unmet: unmet && i > 4 }))
      )
    expect(own(true)).toBe(own(false))
  })
})
