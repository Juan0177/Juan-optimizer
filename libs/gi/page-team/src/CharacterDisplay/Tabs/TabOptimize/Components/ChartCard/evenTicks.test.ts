import { evenTicks } from './evenTicks'

describe('evenTicks', () => {
  it('gives round values inside the range', () => {
    expect(evenTicks(273.04, 772.6, 8)).toEqual([300, 400, 500, 600, 700])
    expect(evenTicks(273.04, 772.6, 4)).toEqual([400, 600])
    expect(evenTicks(31.2, 47.9, 8)).toEqual([
      32.5, 35, 37.5, 40, 42.5, 45, 47.5,
    ])
    expect(evenTicks(0.61, 0.92, 4)).toEqual([0.7, 0.8, 0.9])
    expect(evenTicks(18_250, 41_730, 5)).toEqual([
      20_000, 25_000, 30_000, 35_000, 40_000,
    ])
  })
  it('keeps the ends when they are round themselves', () => {
    expect(evenTicks(0, 100, 5)).toEqual([0, 20, 40, 60, 80, 100])
  })
  it('always has at least one value, also for a single build', () => {
    expect(evenTicks(65, 65, 8)).toEqual([65])
    for (let i = 0; i < 500; i++) {
      const min = Math.random() * 1000
      const max = min + Math.random() ** 4 * 5000 + 1e-6
      const ticks = evenTicks(min, max, 4)
      expect(ticks.length).toBeGreaterThan(0)
      expect(ticks.length).toBeLessThanOrEqual(6)
    }
  })
})
