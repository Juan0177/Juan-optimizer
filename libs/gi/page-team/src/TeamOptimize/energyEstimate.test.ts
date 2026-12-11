import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { type EnergyGear, energyEstimate } from './energyEstimate'

const gear = (
  weapons: Partial<Record<CharacterKey, WeaponKey[]>>
): EnergyGear => ({
  constellation: () => 0,
  weapons: (key) =>
    (weapons[key] ?? []).map((weapon) => ({ key: weapon, refinement: 1 })),
})

describe('the ER estimate before the weapons are picked', () => {
  const calculator = (burstEvery: number) => {
    const settings = defaultEnergyCalculator(['Columbina'], 20)
    settings.method = 'average'
    settings.members.Columbina = {
      ...settings.members.Columbina!,
      burstEvery,
      weaponTriggers: { NocturnesCurtainCall: 1 },
      edited: ['burstEvery'],
    }
    return settings
  }

  it("counts a member's only weapon on the rotation average, at any Burst cadence (a sweep finding)", () => {
    for (const every of [1, 2]) {
      const result = energyEstimate(
        ['Columbina'],
        calculator(every),
        gear({ Columbina: ['NocturnesCurtainCall'] })
      )
      expect(result.members.Columbina?.sources.gear).toBe(14)
    }
  })

  it('leaves out the weapons a member may not hold, and a choice of several', () => {
    const none = energyEstimate(['Columbina'], calculator(2), gear({}))
    expect(none.members.Columbina?.sources.gear).toBe(0)
    const several = energyEstimate(
      ['Columbina'],
      calculator(2),
      gear({ Columbina: ['NocturnesCurtainCall', 'SacrificialFragments'] })
    )
    expect(several.members.Columbina?.sources.gear).toBe(0)
  })
})
