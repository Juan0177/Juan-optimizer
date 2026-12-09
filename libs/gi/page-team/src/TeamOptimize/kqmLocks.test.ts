import {
  kqmLockedSets,
  kqmLockedWeapons,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import {
  clearLockedSets,
  clearLockedWeapons,
  setLockedWeaponRefinement,
  toggleLockedSet,
  toggleLockedWeapon,
} from './kqmLocks'

const settings = (extra: Partial<TeamOptKqm>): TeamOptKqm => ({
  ...structuredClone(defaultTeamOptKqm),
  ...extra,
})

describe('a member’s locked weapons', () => {
  it('adds and removes them one by one, each at its own refinement', () => {
    const kqm = settings({ refinements: { FavoniusCodex: 3 } })
    toggleLockedWeapon(kqm, 'Mitya', 'SacrificialFragments')
    toggleLockedWeapon(kqm, 'Mitya', 'FavoniusCodex')
    setLockedWeaponRefinement(kqm, 'Mitya', 'SacrificialFragments', 1)
    expect(kqm.lockedWeapons).toEqual({
      Mitya: [
        { key: 'SacrificialFragments', refinement: 1 },
        { key: 'FavoniusCodex' },
      ],
    })
    // (the team's refinement for one without its own)
    expect(kqmLockedWeapons('Mitya', kqm)).toEqual([
      { key: 'SacrificialFragments', refinement: 1 },
      { key: 'FavoniusCodex', refinement: 3 },
    ])
    toggleLockedWeapon(kqm, 'Mitya', 'SacrificialFragments')
    expect(kqm.lockedWeapons).toEqual({ Mitya: [{ key: 'FavoniusCodex' }] })
    clearLockedWeapons(kqm, 'Mitya')
    expect(kqm.lockedWeapons).toBeUndefined()
  })
  it('Any unlocks a member a team variant locked to its signature', () => {
    const kqm = settings({ signature: { Mitya: 1, Odette: 2 } })
    expect(kqmLockedWeapons('Mitya', kqm)?.[0].key).toBe('StarsealedEdict')
    clearLockedWeapons(kqm, 'Mitya')
    expect(kqmLockedWeapons('Mitya', kqm)).toBeUndefined()
    // (only that member's: the others keep theirs)
    expect(kqm.signature).toEqual({ Odette: 2 })
  })
  it('another weapon joins the signature lock, which keeps its refinement', () => {
    const kqm = settings({ signature: { Mitya: 3 } })
    toggleLockedWeapon(kqm, 'Mitya', 'SacrificialFragments')
    expect(kqm.signature).toBeUndefined()
    expect(kqmLockedWeapons('Mitya', kqm)).toEqual([
      { key: 'StarsealedEdict', refinement: 3 },
      { key: 'SacrificialFragments', refinement: 5 },
    ])
  })
  it('the signature lock’s refinement changes, and the signature unlocked is no lock', () => {
    const kqm = settings({ signature: { Mitya: 3 } })
    setLockedWeaponRefinement(kqm, 'Mitya', 'StarsealedEdict', 5)
    expect(kqmLockedWeapons('Mitya', kqm)).toEqual([
      { key: 'StarsealedEdict', refinement: 5 },
    ])
    toggleLockedWeapon(kqm, 'Mitya', 'StarsealedEdict')
    expect(kqmLockedWeapons('Mitya', kqm)).toBeUndefined()
  })
  it('a signature left out (0) is no lock, and stays', () => {
    const kqm = settings({ signature: { Mitya: 0 } })
    clearLockedWeapons(kqm, 'Mitya')
    expect(kqm.signature).toEqual({ Mitya: 0 })
    expect(kqmLockedWeapons('Mitya', kqm)).toBeUndefined()
  })
})

describe('a member’s locked artifact sets', () => {
  it('adds and removes them, Any clearing them', () => {
    const kqm = settings({})
    toggleLockedSet(kqm, 'Mitya', 'EmblemOfSeveredFate')
    toggleLockedSet(kqm, 'Mitya', 'NoblesseOblige')
    toggleLockedSet(kqm, 'Odette', 'NoblesseOblige')
    expect(kqmLockedSets('Mitya', kqm)).toEqual([
      'EmblemOfSeveredFate',
      'NoblesseOblige',
    ])
    toggleLockedSet(kqm, 'Mitya', 'EmblemOfSeveredFate')
    expect(kqmLockedSets('Mitya', kqm)).toEqual(['NoblesseOblige'])
    clearLockedSets(kqm, 'Mitya')
    expect(kqm.lockedSets).toEqual({ Odette: ['NoblesseOblige'] })
  })
})
