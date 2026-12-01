import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type {
  TeamOptEnergyCalculator,
  TeamOptEnergyMember,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { kqmBurstEvery, teamBurstEvery } from '../writtenRotation'

const keys = ['Bennett', 'Xiangling'] as const

function calculator(
  bennett: Partial<TeamOptEnergyMember>
): TeamOptEnergyCalculator {
  const calc = defaultEnergyCalculator(keys)
  return {
    ...calc,
    members: {
      ...calc.members,
      Bennett: { ...calc.members.Bennett!, ...bennett },
    },
  }
}
const team = (energyCalculator: TeamOptEnergyCalculator) => ({
  ...initTeamOpt(),
  energySource: 'calculator' as const,
  energyCalculator,
})
const kqm = (energyCalculator: TeamOptEnergyCalculator): TeamOptKqm => ({
  refinement5: 1,
  refinement4: 5,
  energySource: 'calculator',
  energyCalculator,
})

describe('Burst cadences', () => {
  it('plays a cadence set by hand', () => {
    const handSet = calculator({ burstEvery: 2, edited: ['burstEvery'] })
    expect(teamBurstEvery(team(handSet))).toEqual({ Bennett: 2, Xiangling: 1 })
    expect(kqmBurstEvery(kqm(handSet))).toEqual({ Bennett: 2, Xiangling: 1 })
  })

  it('plays every Burst when the calculator measured the cadence from the rotation', () => {
    const measured = calculator({ burstEvery: 12 })
    expect(teamBurstEvery(team(measured))).toBeUndefined()
    expect(kqmBurstEvery(kqm(measured))).toBeUndefined()
  })
})
