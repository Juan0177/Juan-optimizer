/**
 * Automatic ER's calculator is the rotation's alone: nothing changed by hand in the calculator is
 * kept (a member's Burst cadence, skill uses, field time, catcher), only the fight's own settings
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
  it('keeps the fight’s settings and none of the members’ set by hand', () => {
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
    expect(calc.members.Bennett).toEqual(fresh.members.Bennett)
  })

  it('fills every member input from the rotation, edits or not', () => {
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
      burstEvery: 1,
      skillUses: 2.5,
      catchBy: 'Bennett',
    })
    expect(calc.members.Bennett?.edited).toBeUndefined()
    expect(calc.electroInterval).toBe(6)
  })
})
