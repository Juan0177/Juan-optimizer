import { signatureWeapons } from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { getWeaponStat } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { kqmLockedWeapons, kqmWeapons } from '../kqmWeapons'

describe('signature weapons in KQM', () => {
  it('each one is a 5★ of its character’s weapon type, none twice', () => {
    const keys = Object.values(signatureWeapons)
    expect(new Set(keys).size).toBe(keys.length)
    for (const key of keys) expect(getWeaponStat(key!).rarity).toBe(5)
  })
  it('the 7.4 beta’s: Pingmo’s Adeptal Melody, and Zhongli’s Geo Contract with his Enlightened rerun (player report)', () => {
    expect(signatureWeapons.Pingmo).toBe('AdeptalMelody')
    expect(signatureWeapons.Zhongli).toBe('GeoContract')
    for (const [ck, key] of [
      ['Pingmo', 'AdeptalMelody'],
      ['Zhongli', 'GeoContract'],
    ] as const)
      expect(
        kqmLockedWeapons(ck, {
          ...defaultTeamOptKqm,
          signature: { [ck]: 1 },
        })
      ).toEqual([{ key, refinement: 1 }])
  })
  it('a member locked to its signature at the chosen refinement, or never given it', () => {
    // (every weapon on: the default list leaves the 5★ event wish ones out)
    const all: TeamOptKqm = {
      ...defaultTeamOptKqm,
      excludedWeapons: [],
      weaponList: 2,
    }
    const kqm: TeamOptKqm = { ...all, signature: { Furina: 3, Nahida: 0 } }
    expect(kqmLockedWeapons('Furina', kqm)).toEqual([
      { key: 'SplendorOfTranquilWaters', refinement: 3 },
    ])
    expect(kqmWeapons('Furina', kqm)).toEqual([
      { key: 'SplendorOfTranquilWaters', refinement: 3 },
    ])
    expect(kqmLockedWeapons('Nahida', kqm)).toBeUndefined()
    expect(kqmWeapons('Nahida', kqm).map((w) => w.key)).not.toContain(
      'AThousandFloatingDreams'
    )
    expect(kqmWeapons('Nahida', all).map((w) => w.key)).toContain(
      'AThousandFloatingDreams'
    )
    // (over a weapon locked for the family)
    expect(
      kqmLockedWeapons('Furina', {
        ...kqm,
        lockedWeapons: { Furina: [{ key: 'FavoniusSword' }] },
      })
    ).toEqual([{ key: 'SplendorOfTranquilWaters', refinement: 3 }])
  })
})
