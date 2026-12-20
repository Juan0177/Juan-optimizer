import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { investmentScope } from './consInvestment'
import { pullWeaponChoices } from './InvestmentMemberLimits'

const keys: CharacterKey[] = ['Furina', 'Xingqiu', 'TravelerAnemo', 'Bennett']
const scope = (extra: Partial<Parameters<typeof investmentScope>[0]> = {}) =>
  investmentScope({
    keys,
    baseCons: [0, 6, 6, 1],
    baseSig: [0, 0, 0, 0],
    sigAvailable: [true, false, false, false],
    included: new Set(keys),
    withSig: true,
    with4: false,
    ...extra,
  })

describe("each member's limits in the investment comparison", () => {
  it('pulls a 5★ to C6 R5 by default, nothing for a maxed 4★ or a free 5★', () => {
    expect(scope()).toEqual({
      effective: [true, false, false, false],
      maxCons: [6, 6, 6, 1],
      maxSig: [5, 0, 0, 0],
      totalRoom: 11,
    })
    // (4★ constellations on: Bennett to C6)
    expect(scope({ with4: true }).maxCons).toEqual([6, 6, 6, 6])
  })

  it('stops at the constellation and refinement chosen, and only refinements when capped at its own', () => {
    expect(
      scope({ caps: { Furina: { cons: 2, refinement: 1 } } })
    ).toMatchObject({
      maxCons: [2, 6, 6, 1],
      maxSig: [1, 0, 0, 0],
      totalRoom: 3,
    })
    expect(scope({ caps: { Furina: { cons: 0 } } })).toMatchObject({
      effective: [true, false, false, false],
      maxCons: [0, 6, 6, 1],
      totalRoom: 5,
    })
    // (a cap under what it has already: nothing more, never less)
    expect(
      scope({ baseCons: [3, 6, 6, 1], caps: { Furina: { cons: 1 } } }).maxCons
    ).toEqual([3, 6, 6, 1])
  })

  it('refines a 5★ chosen for a 4★ or a free 5★ without their constellations', () => {
    expect(
      scope({
        sigAvailable: [true, true, true, false],
        caps: { Xingqiu: { refinement: 1 } },
      })
    ).toMatchObject({
      effective: [true, true, true, false],
      maxCons: [6, 6, 6, 1],
      maxSig: [5, 1, 5, 0],
      totalRoom: 17,
    })
  })

  it('offers the signature first, then the other 5★ of the weapon type', () => {
    const furina = pullWeaponChoices('Furina')
    expect(furina[0]).toBe('SplendorOfTranquilWaters')
    expect(furina).toContain('MistsplitterReforged')
    expect(furina).not.toContain('FavoniusSword')
    expect(furina).not.toContain('SkywardPride')
    expect(pullWeaponChoices('Bennett')).toContain('MistsplitterReforged')
  })
})
