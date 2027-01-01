// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { packed, weaponStatsOf } from './gearTips.mts'

describe('what a tooltip says about a weapon', () => {
  it('has its stats at level 90', () => {
    expect(weaponStatsOf('StaffOfHoma')).toEqual([
      { key: 'atk', text: '608' },
      { key: 'critDMG_', text: '66.2%' },
    ])
    expect(weaponStatsOf('FavoniusLance')).toEqual([
      { key: 'atk', text: '565' },
      { key: 'enerRech_', text: '30.6%' },
    ])
  })

  it('has one text for all refinements, with what differs in braces', () => {
    expect(
      packed(['HP up by 20%. Lasts 8 s.', 'HP up by 25%. Lasts 8 s.'])
    ).toBe('HP up by {20%|25%}. Lasts 8 s.')
    expect(packed(['The same.', 'The same.'])).toBe('The same.')
    expect(packed(['One hit of 20%.', 'Two hits: 20% and 30%.'])).toBe(
      '{One hit of 20%.|Two hits: 20% and 30%.}'
    )
    expect(() => packed(['{1}', '{2}'])).toThrow('braces')
  })
})
