/**
 * Automatic ER's calculator is the rotation's: nothing changed by hand in the calculator is kept
 * (a member's skill uses, field time, catcher), only the fight's own settings and a Burst cadence
 * set by hand (its Burst chip's)
 */
import type { TeamOptEnergyCalculator } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { defaultEnergyCalculator } from '../calculatorSettings'
import type { RotationEnergy } from '../rotationEnergy'
import { automaticEnergyCalculator } from '../rotationEnergy'

const keys = ['Bennett', 'Xiangling'] as const
const saved = (): TeamOptEnergyCalculator => {
  const base = defaultEnergyCalculator([...keys])
  return {
    ...base,
    method: 'average',
    clearTime: 120,
    enemyParticles: 0,
    rng: 'worst',
    electroInterval: 4,
    edited: ['electroInterval'],
    members: {
      ...base.members,
      Bennett: {
        ...base.members.Bennett!,
        burstEvery: 3,
        skillUses: 7,
        catchBy: 'Xiangling',
        edited: ['burstEvery', 'skillUses', 'catchBy'],
      },
    },
  }
}

describe('Automatic ER’s calculator', () => {
  it('keeps the fight’s settings and of the members’ set by hand only a Burst cadence', () => {
    const calc = automaticEnergyCalculator(
      [...keys],
      saved(),
      18,
      'Bennett',
      undefined,
      undefined
    )
    expect(calc).toMatchObject({
      method: 'average',
      clearTime: 120,
      enemyParticles: 0,
      rng: 'worst',
      electroInterval: 0,
      rotationTime: 18,
    })
    expect(calc.edited).toBeUndefined()
    const fresh = defaultEnergyCalculator([...keys], 18, 'Bennett')
    expect(calc.members.Bennett).toEqual({
      ...fresh.members.Bennett,
      burstEvery: 3,
      edited: ['burstEvery'],
    })
    expect(calc.members.Xiangling).toEqual(fresh.members.Xiangling)
  })

  it('fills every member input from the rotation but a Burst cadence set by hand (a player report: it reverted on any change)', () => {
    const energy: RotationEnergy = {
      members: {
        Bennett: { burstEvery: 1, skillUses: 2.5, catchBy: 'Bennett' },
      },
      electroInterval: 6,
    }
    const calc = automaticEnergyCalculator(
      [...keys],
      saved(),
      18,
      'Bennett',
      undefined,
      energy
    )
    expect(calc.members.Bennett).toMatchObject({
      burstEvery: 3,
      skillUses: 2.5,
      catchBy: 'Bennett',
    })
    expect(calc.members.Bennett?.edited).toEqual(['burstEvery'])
    expect(calc.electroInterval).toBe(6)
    // (synced again, as a lock or constellation change does: still the one set)
    const again = automaticEnergyCalculator(
      [...keys],
      calc,
      18,
      'Bennett',
      { Bennett: 6 },
      energy
    )
    expect(again.members.Bennett?.burstEvery).toBe(3)
  })
})
