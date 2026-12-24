import { describe, expect, it } from 'vitest'
import { MEASURED, searchSizes } from './searchSizes'

describe('how many teams a search tries', () => {
  it('fits the stages in five minutes', () => {
    expect(searchSizes(3, 15)).toEqual({ candidates: 40, finalists: 10 })
    expect(searchSizes(5, 40)).toEqual({ candidates: 30, finalists: 3 })
    expect(searchSizes(20, 70)).toEqual({ candidates: 12, finalists: 3 })
  })

  it('the measured sizes keep at least three finalists inside the budget when the machine allows', () => {
    const { candidates, finalists } = searchSizes(
      MEASURED.estimate,
      MEASURED.full
    )
    expect(finalists).toBeGreaterThanOrEqual(3)
    expect(candidates).toBeGreaterThanOrEqual(12)
  })
})
