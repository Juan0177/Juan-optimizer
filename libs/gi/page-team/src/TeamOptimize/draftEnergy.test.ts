import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import { describe, expect, it } from 'vitest'
import { handSetCadences } from './draftEnergy'

describe("the writer's draft cadence", () => {
  it('plays the Burst cadences set by hand on their chips, and only those (a player report)', () => {
    const calculator = defaultEnergyCalculator(['Sucrose', 'Bennett'])
    expect(handSetCadences(calculator)).toBeUndefined()
    expect(handSetCadences(undefined)).toBeUndefined()
    calculator.members.Sucrose = {
      ...calculator.members.Sucrose!,
      burstEvery: 2,
      edited: ['burstEvery'],
    }
    calculator.members.Bennett = {
      ...calculator.members.Bennett!,
      burstEvery: 3,
      skillUses: 4,
      edited: ['skillUses'],
    }
    expect(handSetCadences(calculator)).toEqual({ Sucrose: 2 })
  })
})
