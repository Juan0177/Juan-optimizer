/** A weapon that raises its wielder's teammates' Energy Recharge is worth the rolls it frees them */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { allWeaponKeys } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { optimizeTeamKqm } from '../kqm'
import { kqmValues } from '../kqmArtifacts'
import { sharesEnergyRecharge } from '../kqmSearchSizes'
import { kqmWeapons } from '../kqmWeapons'

const kuki: CharacterKey = 'KukiShinobu'
const nahida: CharacterKey = 'Nahida'

/** Kuki's Hyperblooms scale with her Elemental Mastery alone; Nahida's Burst needs 180% */
function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const ids = [kuki, nahida].map((key) => {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    return database.teamChars.new(key)
  })
  const teamId = database.teams.new({
    loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
  })
  const teamOpt: TeamOpt = {
    ...initTeamOpt(),
    kqm: {
      refinement5: 1,
      refinement4: 5,
      talents: 10,
      energyRecharge: { [kuki]: 100, [nahida]: 180 },
    },
    attacks: {
      [kuki]: [
        { path: ['reaction', 'hyperbloom'], hits: 20, hitMode: 'avgHit' },
      ],
      [nahida]: [{ path: ['skill', 'karmaDmg'], hits: 12, hitMode: 'avgHit' }],
    },
  }
  return { database, teamId, teamOpt }
}
const except = (ck: CharacterKey, kept: WeaponKey[]) =>
  kqmWeapons(ck, undefined, { all: true })
    .map((w) => w.key)
    .filter((key) => !kept.includes(key))

describe('a weapon that shares Energy Recharge', () => {
  it('is told by its sheet', () => {
    expect(allWeaponKeys.filter(sharesEnergyRecharge)).toEqual([
      'XiphosMoonlight',
    ])
  })

  it('is taken for what the teammates do with the rolls it frees', async () => {
    const built = async (weapon: WeaponKey[]) => {
      const { database, teamId, teamOpt } = setup()
      teamOpt.kqm!.excludedWeapons = [
        ...except(kuki, weapon),
        ...except(nahida, ['MagicGuide', 'WanderingEvenstar']),
      ]
      return (await optimizeTeamKqm({
        database,
        teamId,
        gender: 'F',
        teamOpt,
        inline: true,
      }))!
    }
    // (the same Elemental Mastery on both)
    const without = await built(['IronSting'])
    const result = await built(['IronSting', 'XiphosMoonlight'])
    expect(result.builds[kuki]!.weapon.key).toBe('XiphosMoonlight')
    expect(result.after.unmet).toEqual({})
    // (her sands or her rolls)
    const recharge = (r: typeof result) =>
      kqmValues(r.builds[nahida]!)['enerRech_'] ?? 0
    expect(recharge(result)).toBeLessThan(recharge(without) - 0.1)
    expect(result.after.total).toBeGreaterThan(without.after.total * 1.01)
    // (the other's row has her artifacts searched again for it: the team without this weapon)
    const [best, second] = result.rankings[kuki]!.weapons
    expect([best, second].map((o) => o.weapon.key)).toEqual([
      'XiphosMoonlight',
      'IronSting',
    ])
    expect(second.unmet).toBe(false)
    expect(second.total / without.after.total).toBeCloseTo(1, 2)
  })
})
