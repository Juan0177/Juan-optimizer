import {
  calculateEnergyRecharge,
  defaultEnergyCalculator,
} from '@genshin-optimizer/engine/energy'
import { describe, expect, it } from 'vitest'
import { energyFits } from '../rotationSearchEr'
import { rotationErNeeds } from '../rotationSearchScore'

describe('a rotation whose Burst no ER pays for', () => {
  it('needs an unreachable ER, which the search does not take for 100%', () => {
    // (Bennett's Burst with no particles and no flat Energy at all)
    const settings = defaultEnergyCalculator(['Bennett'], 20)
    settings.enemyParticles = 0
    settings.members.Bennett!.skillUses = 0
    const result = calculateEnergyRecharge(['Bennett'], settings)
    expect(result.targets.Bennett).toBeUndefined()
    const er = rotationErNeeds(result)
    expect(er.Bennett).toBeGreaterThanOrEqual(1_000_000)
    const seed = { dps: 1, time: 20, er: { Bennett: 150 }, warnings: [] }
    expect(energyFits(seed as never)({ ...seed, er } as never)).toBe(false)
  })
})
