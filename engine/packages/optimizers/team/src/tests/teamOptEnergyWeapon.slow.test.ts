/** Who holds an energy weapon, in more inventories than `teamOptEnergyWeapon.test.ts` */
import { it } from 'vitest'
import { expectDamageOnHuTao, expectNoLower } from './energyWeaponTeam'

it.each([
  2, 3, 4, 5,
])('gives the damage dealer the weapon for damage, a support the one for Energy (inventory %i)', (seed) =>
  expectDamageOnHuTao(seed))

it.each(
  [1, 2, 3, 4, 5, 6].flatMap((seed) =>
    [{}, { HuTao: 2 }, { HuTao: 0.1, Yelan: 90 }].map(
      (hits) => [seed, hits] as const
    )
  )
)('with few artifacts, ends no lower than with a weapon left to one member (inventory %i, hits %o)', (seed, hits) =>
  expectNoLower(seed, hits))
