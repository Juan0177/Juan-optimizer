/**
 * Who holds an energy weapon (player report: Favonius Lance on Hu Tao and Staff of Homa on Zhongli,
 * 17% under the other way round). It lowers its teammates' Energy Recharge requirements, by how
 * often its holder procs it: what a weapon is worth is known with their builds for it.
 */
import { expect, it } from 'vitest'
import {
  energyWeaponTeam,
  expectDamageOnHuTao,
  expectNoLower,
} from './energyWeaponTeam'

it('gives the damage dealer the weapon for damage, a support the one for Energy', () =>
  expectDamageOnHuTao(1))

it('trades the two when a run starts from the other way round', async () => {
  const { homa, favonius, run } = energyWeaponTeam(1, { HuTao: 25 }, 40)
  const stuck = await run({ [homa]: ['HuTao'] })
  expect([stuck.weapons.HuTao, stuck.weapons.Zhongli]).toEqual([favonius, homa])
  const found = await run({}, { from: stuck, skipProvisional: true })
  expect([found.weapons.HuTao, found.weapons.Zhongli]).toEqual([homa, favonius])
  expect(found.after.total).toBeGreaterThan(stuck.after.total * 1.03)
})

it('with few artifacts, ends no lower than with a weapon left to one member', () =>
  expectNoLower(1, { HuTao: 2 }))

it('leaves a member its own weapon that is not ticked where a teammate has the only one that is', async () => {
  const { homa, favonius, run } = energyWeaponTeam(3, { HuTao: 2 })
  const found = await run({ [homa]: ['Zhongli'] })
  expect(found.weapons.HuTao).toBe(favonius)
  expect(found.untickedWeapons).toContain('Zhongli')
  // (Homa on Hu Tao, Favonius on Zhongli)
  const ticked = await run({ [homa]: ['Zhongli'], [favonius]: ['HuTao'] })
  expect(ticked.untickedWeapons).not.toContain('Zhongli')
  expect(found.after.total).toBeGreaterThan(ticked.after.total * 1.05)
})
