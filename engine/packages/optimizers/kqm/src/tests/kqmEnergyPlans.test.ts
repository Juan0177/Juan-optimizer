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
const mistsplitter = 'MistsplitterReforged'
const festering = 'FesteringDesire'

/**
 * A team that needs 2 of Energy: Furina's Favonius gives both, each other's one. `damage`: what
 * a member's Favonius leaves of its damage; `opened`: what other sets make of it, each member's,
 * while Furina holds hers; `own`: what the Energy Recharge on Furina's artifacts leaves of hers
 * with Mistsplitter while the others give no Energy (it meets her needs then; Festering Desire
 * does it with none).
 */
function plansOf(
  worn: WeaponKey[],
  damage: number[],
  { opened = 1, own }: { opened?: number; own?: number } = {}
) {
  const effort = { settling: true }
  const builds: Team = Object.fromEntries(
    members.map((ck, i) => [ck, buildOf(worn[i])])
  )
  /** Energy that the others give Furina */
  const givenTo = (team: Team) =>
    [team.Xingqiu, team.Bennett].filter((b) => b!.weapon.key === favonius)
      .length
  const scoreOf = (team: Team): Score => {
    let total = 1000
    let energy = 0
    if (own) {
      const { key } = team.Furina!.weapon
      if (key === festering) total *= 0.96
      if (key === mistsplitter && givenTo(team) < 2) total *= own
      if (key !== favonius) energy += 2
    }
    for (const [i, ck] of members.entries()) {
      if (team[ck]!.weapon.key === favonius) {
        total *= damage[i]
        energy += i ? 1 : 2
      }
      if (team[ck]!.sets.GoldenTroupe && team.Furina!.weapon.key === favonius)
        total *= opened
    }
    return { total, deficit: Math.max(0, 2 - energy) }
  }
  const weaponsOf = (ck: CharacterKey): WeaponKey[] =>
    own && ck === 'Furina'
      ? [favonius, mistsplitter, festering]
      : own && ck === 'Bennett'
        ? [favonius]
        : [favonius, mistsplitter]
  const settled: string[] = []
  const settleMember = async (
    ck: CharacterKey,
    team: Team,
    fixedSets = true
  ) => {
    settled.push(members.map((k) => team[k]!.weapon.key).join())
    const build = fixedSets
      ? team[ck]!
      : { ...team[ck]!, sets: { GoldenTroupe: 4 as const } }
    return { build, score: scoreOf({ ...team, [ck]: build }) }
  }
  const { missedEnergyPlan } = createKqmRunEnergyPlans(
    {
      optimized: members.map((characterKey) => ({ characterKey })),
      tick: async () => undefined,
    } as unknown as Parameters<typeof createKqmRunEnergyPlans>[0],
    {
      builds,
      weaponsFor: (ck: CharacterKey) => weaponsOf(ck).map(weaponOf),
      filtersFor: (team: Team) => ({
        Furina: {
          [JSON.stringify(['basic', 'enerRech_'])]: [
            { value: 200 - 40 * givenTo(team), disabled: false },
          ],
        },
      }),
    } as unknown as Parameters<typeof createKqmRunEnergyPlans>[1],
    {
      effort,
      searchArtifacts: async (
        ck: CharacterKey,
        weapon: KqmWeapon,
        team: Team
      ) => {
        const build = { ...team[ck]!, weapon }
        return [{ build, score: scoreOf({ ...team, [ck]: build }) }]
      },
      rankings: Object.fromEntries(
        members.map((ck) => [
          ck,
          {
            weapons: weaponsOf(ck).map((key) => {
              const build = buildOf(key)
              const score = scoreOf({ ...builds, [ck]: build })
              return { ...build, ...score, unmet: score.deficit > 0 }
            }),
          },
        ])
      ),
    } as unknown as Parameters<typeof createKqmRunEnergyPlans>[2],
    {
      teamScore: async (team: Team) => scoreOf(team),
      settleFavDeficits: async (team: Team) => scoreOf(team),
      settleMember,
      settleMemberOrSets: (ck: CharacterKey, team: Team) =>
        settleMember(ck, team),
      withCritTuned: async () => undefined,
    } as unknown as Settle,
    () => false
  )
  return { effort, missedEnergyPlan, settled }
}

describe('who holds the team’s Energy weapons', () => {
  it('finds a team three members have to change for at once', async () => {
    const { missedEnergyPlan } = plansOf(
      [mistsplitter, favonius, favonius],
      [0.8, 0.7, 0.7]
    )
    const missed = await missedEnergyPlan()
    expect(missed).toBeDefined()
    const team = { ...missed!.team, [missed!.ck]: missed!.build }
    expect(members.map((ck) => team[ck]!.weapon.key)).toEqual([
      favonius,
      mistsplitter,
      mistsplitter,
    ])
    expect(missed!.gain).toBeCloseTo(0.8 / 0.49 - 1, 9)
  })
  it('opens everyone’s sets for the plans that come near', async () => {
    // (each other member gives one of Energy; the sets of all three are for that)
    const worn = [favonius, favonius].map((key) => key as WeaponKey)
    const team: WeaponKey[] = [mistsplitter, ...worn]
    const near = await plansOf(team, [0.47, 0.7, 0.7], {
      opened: 1.03,
    }).missedEnergyPlan()
    expect(near!.gain).toBeCloseTo((0.47 / 0.49) * 1.03 ** 3 - 1, 9)
    const { sets, weapon } = { ...near!.team, [near!.ck]: near!.build }.Bennett!
    expect(weapon.key).toBe(mistsplitter)
    expect(sets).toEqual({ GoldenTroupe: 4 })
    // (far behind with the sets it has: not opened)
    expect(
      await plansOf(team, [0.44, 0.7, 0.7], { opened: 1.2 }).missedEnergyPlan()
    ).toBeUndefined()
  })
  it('chooses a plan’s other weapons again for the Energy it gives', async () => {
    // (Festering Desire is her best weapon for the Energy there is, not for what the others give)
    const { missedEnergyPlan, settled } = plansOf(
      [favonius, mistsplitter, favonius],
      [0.96, 0.99, 0.99],
      { own: 0.8 }
    )
    const missed = await missedEnergyPlan()
    const team = { ...missed!.team, [missed!.ck]: missed!.build }
    const weapons = [mistsplitter, favonius, favonius]
    expect(members.map((ck) => team[ck]!.weapon.key)).toEqual(weapons)
    // (and everyone's sets beside them)
    expect(settled.slice(-3)).toEqual(Array(3).fill(weapons.join()))
    expect(missed!.gain).toBeCloseTo(0.99 / 0.96 - 1, 9)
  })
  it('asks again with everything allowed for the plans that came near', async () => {
    const triedAgain = async (furina: number) => {
      const { effort, missedEnergyPlan, settled } = plansOf(
        [mistsplitter, favonius, favonius],
        [furina, 0.7, 0.7]
      )
      expect(await missedEnergyPlan()).toBeUndefined()
      const before = settled.length
      // (while the team settles it may have moved on)
      await missedEnergyPlan()
      expect(settled).toHaveLength(2 * before)
      effort.settling = false
      await missedEnergyPlan()
      return settled.length > 2 * before
    }
    expect(await triedAgain(0.488)).toBe(true)
    expect(await triedAgain(0.47)).toBe(false)
  })
  it('works out no team that only takes Energy away where that is missed already', async () => {
    const { missedEnergyPlan, settled } = plansOf(
      [favonius, favonius, mistsplitter],
      [0.8, 0.7, 0.9]
    )
    // (Furina's gives enough without Xingqiu's, not the other way round)
    const missed = await missedEnergyPlan()
    expect(missed!.gain).toBeCloseTo(1 / 0.7 - 1, 9)
    expect(settled).toContain([mistsplitter, favonius, favonius].join())
    expect(settled).not.toContain(Array(3).fill(mistsplitter).join())
  })
  it('works out no team whose members’ damage cannot add up to more', async () => {
    const { missedEnergyPlan, settled } = plansOf(
      [favonius, mistsplitter, mistsplitter],
      [0.9, 0.7, 0.7]
    )
    expect(await missedEnergyPlan()).toBeUndefined()
    expect(settled).toEqual([])
  })
})
