import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import { afterAll, describe, expect, it, vi } from 'vitest'

/**
 * The released-only build (GO_RELEASED=1) defines `__GO_BETA_KITS__` false: the 7.4 Liyue
 * Enlightenment passives are left out there. A player report: opening a team with one of those
 * characters on stellaroptimizer.com crashed ("Cannot read properties of undefined (reading
 * 'sections')"): their sheets kept `lockedPassive: undefined`, and the team's buff list walks
 * every talent's sections.
 */
describe('character sheets on the released-only build', () => {
  afterAll(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })
  it('have no empty talents: every talent has its sections', async () => {
    vi.stubGlobal('__GO_BETA_KITS__', false)
    vi.resetModules()
    const { getCharSheet } = await import('./index')
    for (const key of ['Xiao', 'Zhongli', 'HuTao', 'Shenhe'] as const) {
      const sheet = getCharSheet(key, 'F')
      const talents = Object.entries(sheet.talent)
      expect(
        talents.filter(([, t]) => !t).map(([k]) => k),
        key
      ).toEqual([])
      expect(sheet.talent.lockedPassive, key).toBeUndefined()
      expect(() => talents.flatMap(([, t]) => t.sections), key).not.toThrow()
    }
    // (every character's, as the team page walks any member's)
    for (const key of allCharacterKeys) {
      const sheet = getCharSheet(key, 'F')
      if (!sheet) continue
      expect(
        Object.entries(sheet.talent)
          .filter(([, t]) => !t)
          .map(([k]) => k),
        key
      ).toEqual([])
    }
  })
})
