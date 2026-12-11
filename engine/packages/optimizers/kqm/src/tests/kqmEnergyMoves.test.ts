import { describe, expect, it } from 'vitest'
import { energyBucket, isEnergyRelevant } from '../kqmRunEnergyMoves'

describe('the weapons a short teammate tries (whole runs: kqmEnergyMoves.slow.test)', () => {
  it('counts Favonius, Sacrificial, flat-Energy and ER-substat weapons, each its own kind', () => {
    expect(energyBucket('FavoniusCodex')).toBe('fav')
    expect(energyBucket('SacrificialFragments')).toBe('sac')
    expect(energyBucket('PrototypeAmber')).toBe('calc')
    expect(energyBucket('TheCatch')).toBe('er')
    for (const key of [
      'FavoniusCodex',
      'SacrificialFragments',
      'PrototypeAmber',
      'TheCatch',
    ] as const)
      expect(isEnergyRelevant(key)).toBe(true)
  })

  it('leaves out weapons that give no Energy', () => {
    expect(isEnergyRelevant('HarbingerOfDawn')).toBe(false)
    expect(isEnergyRelevant('LostPrayerToTheSacredWinds')).toBe(false)
  })
})
