// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { columnsOf, padded, topOf } from './charts.js'

const daysFrom = (first, count, more = {}) =>
  Array.from({ length: count }, (_, i) => ({
    day: new Date(Date.parse(first) + i * 86_400_000)
      .toISOString()
      .slice(0, 10),
    ...{ visits: 10, newcomers: 4, visitors: 8, seconds: 60 },
    ...more,
  }))

it('scales to a round number not far over the highest column', () => {
  expect([0, 5, 11, 101, 1033, 1700, 9500].map((x) => topOf(x))).toEqual([
    ...[4, 6, 12, 120, 1200, 2000, 10_000],
  ])
  for (let highest = 4; highest < 3000; highest++) {
    const top = topOf(highest)
    expect(top).toBeGreaterThanOrEqual(highest)
    expect(Number.isInteger(top / 2)).toBe(true)
    expect(top / highest).toBeLessThan(1.51)
  }
})
it('shows a whole week from its first day on', () => {
  const days = padded(daysFrom('2026-12-28', 1), 7)
  expect(days).toHaveLength(7)
  expect(days[0]).toEqual({ day: '2026-12-22', isBefore: true })
  expect(days.at(-1).visits).toBe(10)
})
it('puts days together in weeks when there are too many', () => {
  expect(columnsOf(daysFrom('2026-09-01', 120))).toHaveLength(120)
  const weeks = columnsOf(daysFrom('2026-08-01', 130))
  expect(weeks).toHaveLength(19)
  expect(weeks.at(-1)).toMatchObject({
    ...{ isWeek: true, visits: 70, newcomers: 28, visitors: 8, seconds: 60 },
  })
  expect(weeks.reduce((sum, x) => sum + x.visits, 0)).toBe(1300)
})
it('weighs what the days of a week tell of a visit by their visits', () => {
  const days = daysFrom('2026-08-03', 133, { left: 0.5, pages: 2, toApp: 0 })
  Object.assign(days[132], { visits: 60, left: 1, pages: 4, toApp: 0.2 })
  expect(columnsOf(days).at(-1)).toMatchObject({
    ...{ visits: 120, left: 0.75, pages: 3, toApp: 0.1 },
  })
})
