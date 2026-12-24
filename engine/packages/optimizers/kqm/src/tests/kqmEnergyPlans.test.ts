import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { createKqmRunEnergyPlans } from '../kqmRunEnergyPlans'
import type { Score } from '../kqmSpace'
import type { KqmBuild, KqmWeapon } from '../kqmTypes'

type Team = Partial<Record<CharacterKey, KqmBuild>>
type Settle = Parameters<typeof createKqmRunEnergyPlans>[3]

const members = ['Furina', 'Xingqiu', 'Bennett'] as const
const weaponOf = (key: WeaponKey): KqmWeapon =>
  ({ key, refinement: 1 }) as KqmWeapon
const buildOf = (key: WeaponKey) =>
  ({ weapon: weaponOf(key), sets: {}, mains: {}, rolls: {} }) as KqmBuild
const favonius = 'FavoniusSword'

/**
 * A team that needs 2 of Energy: Furina's Favonius gives both, each other's one. `damage`: what
 * a member's Favonius leaves of its damage.
 */
function plansOf(worn: WeaponKey[], damage: number[]) {
  const builds: Team = Object.fromEntries(
    members.map((ck, i) => [ck, buildOf(worn[i])])
  )
  const scoreOf = (team: Team): Score => {
    let total = 1000
    let energy = 0
    for (const [i, ck] of members.entries())
      if (team[ck]!.weapon.key === favonius) {
        total *= damage[i]
        energy += i ? 1 : 2
      }
    return { total, deficit: Math.max(0, 2 - energy) }
  }
  const settled: string[] = []
  const settleMember = async (ck: CharacterKey, team: Team) => {
    settled.push(members.map((k) => team[k]!.weapon.key).join())
    return { build: team[ck]!, score: scoreOf(team) }
  }
  const { missedEnergyPlan } = createKqmRunEnergyPlans(
    {
      optimized: members.map((characterKey) => ({ characterKey })),
      tick: async () => undefined,
    } as unknown as Parameters<typeof createKqmRunEnergyPlans>[0],
    {
      builds,
      weaponsFor: () => [weaponOf(favonius), weaponOf('MistsplitterReforged')],
    } as unknown as Parameters<typeof createKqmRunEnergyPlans>[1],
    {
      rankings: Object.fromEntries(
        members.map((ck) => [
          ck,
          {
            weapons: [favonius, 'MistsplitterReforged'].map((key) => {
              const build = buildOf(key as WeaponKey)
              return { ...build, ...scoreOf({ ...builds, [ck]: build }) }
            }),
          },
        ])
      ),
    } as unknown as Parameters<typeof createKqmRunEnergyPlans>[2],
    {
      teamScore: async (team: Team) => scoreOf(team),
      settleFavDeficits: async (team: Team) => scoreOf(team),
      settleMember,
      settleMemberOrSets: settleMember,
    } as unknown as Settle,
    () => false
  )
  return { missedEnergyPlan, settled }
}

describe('who holds the team’s Energy weapons', () => {
  it('finds a team three members have to change for at once', async () => {
    const { missedEnergyPlan } = plansOf(
      ['MistsplitterReforged', favonius, favonius],
      [0.8, 0.7, 0.7]
    )
    const missed = await missedEnergyPlan()
    expect(missed).toBeDefined()
    const team = { ...missed!.team, [missed!.ck]: missed!.build }
    expect(members.map((ck) => team[ck]!.weapon.key)).toEqual([
      favonius,
      'MistsplitterReforged',
      'MistsplitterReforged',
    ])
    expect(missed!.gain).toBeCloseTo(0.8 / 0.49 - 1, 9)
  })
  it('works out no team whose members’ damage cannot add up to more', async () => {
    const { missedEnergyPlan, settled } = plansOf(
      [favonius, 'MistsplitterReforged', 'MistsplitterReforged'],
      [0.9, 0.7, 0.7]
    )
    expect(await missedEnergyPlan()).toBeUndefined()
    expect(settled).toEqual([])
  })
})
