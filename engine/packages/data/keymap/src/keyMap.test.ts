import { allKeyMapEntries, KeyMap } from './KeyMap'
import {
  additiveReactions,
  amplifyingReactions,
  crystallizeLevelMultipliers,
  transformativeReactionLevelMultipliers,
  transformativeReactions,
} from './StatConstants'

describe('reaction numbers (game files: the level curve and the reaction coefficients)', () => {
  it.each([
    [1, 17.165606],
    [80, 1077.4437],
    [90, 1446.8535],
    [100, 1674.8092],
  ])('transformative level multiplier at Lv. %i is %f', (level, value) => {
    expect(transformativeReactionLevelMultipliers[level]).toBeCloseTo(value, 3)
  })

  it('crystallize shield level multiplier at Lv. 90 and 100', () => {
    expect(crystallizeLevelMultipliers[90]).toBeCloseTo(1851.0603, 3)
    expect(crystallizeLevelMultipliers[100]).toBeCloseTo(2198.814, 3)
  })

  it('both level curves rise with every level', () => {
    for (const curve of [
      transformativeReactionLevelMultipliers,
      crystallizeLevelMultipliers,
    ])
      for (let level = 2; level < curve.length; level++)
        expect(curve[level], `Lv. ${level}`).toBeGreaterThan(curve[level - 1])
  })

  it('transformative, amplifying and additive coefficients', () => {
    expect(
      Object.fromEntries(
        Object.entries(transformativeReactions).map(([k, r]) => [k, r.multi])
      )
    ).toMatchObject({
      overloaded: 2.75,
      shattered: 3,
      electrocharged: 2,
      superconduct: 1.5,
      swirl: 0.6,
      burning: 0.25,
      bloom: 2,
      burgeon: 3,
      hyperbloom: 3,
    })
    expect(amplifyingReactions.vaporize.variants).toEqual({
      pyro: 1.5,
      hydro: 2,
    })
    expect(amplifyingReactions.melt.variants).toEqual({ pyro: 2, cryo: 1.5 })
    expect(additiveReactions.spread.multi).toBe(1.25)
    expect(additiveReactions.aggravate.multi).toBe(1.15)
  })
})

describe('stat names', () => {
  it('gives every stat key an English name', () => {
    for (const [key, name] of allKeyMapEntries())
      expect(name.trim(), key).not.toBe('')
  })

  it('falls back to the key for an unknown stat', () => {
    expect(KeyMap.get('enerRech_')).toBe('Energy Recharge')
    expect(KeyMap.get('notAStat')).toBe('notAStat')
    expect(KeyMap.getStr('notAStat')).toBeUndefined()
  })

  it('reads the element or reaction a stat belongs to', () => {
    expect(KeyMap.getVariant('pyro_dmg_')).toBe('pyro')
    expect(KeyMap.getVariant('physical_dmg_')).toBe('physical')
    expect(KeyMap.getVariant('overloaded_dmg_')).toBe('overloaded')
    expect(KeyMap.getVariant('melt_dmg_')).toBe('melt')
    expect(KeyMap.getVariant('spread_dmgInc')).toBe('spread')
    expect(KeyMap.getVariant('heal_')).toBe('heal')
    expect(KeyMap.getVariant('atk_')).toBeUndefined()
  })
})
