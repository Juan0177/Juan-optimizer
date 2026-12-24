import { allWeaponKeys } from '@genshin-optimizer/gi/consts'
import { getWeaponStat, isLimitedWeapon } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { kqmWeaponSource } from '../kqmWeaponSources'

describe('5★ weapon sources', () => {
  it('has the same limited weapons as team cost', () => {
    for (const key of allWeaponKeys)
      if (getWeaponStat(key).rarity === 5)
        expect([key, isLimitedWeapon(key)]).toEqual([
          key,
          kqmWeaponSource(key) === 'gacha',
        ])
  })
})
