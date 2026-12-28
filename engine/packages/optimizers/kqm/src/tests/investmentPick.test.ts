import { describe, expect, it } from 'vitest'
import { beatsInvestResult, type InvestResult } from '../investmentResult'

const result = (team: number, unmet?: boolean): InvestResult => ({
  team,
  seconds: 20,
  members: {},
  builds: {},
  ...(unmet && { unmet }),
})

describe('an auto-adapted rotation for an investment', () => {
  it('uses the same damage unit for both rotations when timing is missing', () => {
    const untimed = { ...result(2000), seconds: undefined }
    expect(beatsInvestResult(result(2100), untimed)).toBe(true)
    expect(beatsInvestResult(untimed, result(2100))).toBe(false)
  })
  it('is adopted over the best so far, not over the base rotation', () => {
    const base = result(2000, true)
    const feasible = result(1800)
    // (both meet the requirements the base misses: the second is adopted only if better)
    expect(beatsInvestResult(feasible, base)).toBe(true)
    expect(beatsInvestResult(result(1700), feasible)).toBe(false)
    expect(beatsInvestResult(result(1900), feasible)).toBe(true)
    // (one that misses them never replaces one that meets them, whatever its damage)
    expect(beatsInvestResult(result(2500, true), feasible)).toBe(false)
    // (alike: 0.2% more damage per second)
    expect(beatsInvestResult(result(2003), result(2000))).toBe(false)
    expect(beatsInvestResult(result(2005), result(2000))).toBe(true)
  })
})
