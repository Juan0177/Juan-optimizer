import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  initCharTC,
  initialWeapon,
} from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { teamCost } from './teamCost'

type Gear = [CharacterKey, number, WeaponKey, number]

function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const add = (name: string, gear: Gear[]) =>
    database.teams.new({
      name,
      loadoutData: gear.map(([key, constellation, weaponKey, refinement]) => {
        database.chars.set(key, {
          key,
          level: 90,
          ascension: 6,
          talent: { auto: 9, skill: 9, burst: 9 },
          constellation,
        })
        const weaponId = database.weapons.new({
          ...initialWeapon(weaponKey),
          refinement: refinement as 1,
        })
        const teamCharId = database.teamChars.new(key)
        return {
          teamCharId,
          buildType: 'real',
          buildId: database.builds.new({ characterKey: key, weaponId }),
        }
      }) as LoadoutDatum[],
    })
  return { database, add }
}

describe('team cost', () => {
  it('counts limited 5★ characters and weapons, one more for each constellation and refinement', () => {
    const { database, add } = setup()
    const id = add('team', [
      ['Furina', 2, 'SplendorOfTranquilWaters', 1],
      ['Bennett', 6, 'MistsplitterReforged', 5],
      ['Xiangling', 6, 'TheCatch', 5],
    ])
    const { total, parts } = teamCost(database, id)
    expect(total).toBe(3 + 1 + 5)
    expect(parts).toEqual([
      { character: 'Furina', constellation: 2, copies: 3 },
      { weapon: 'SplendorOfTranquilWaters', refinement: 1, copies: 1 },
      { weapon: 'MistsplitterReforged', refinement: 5, copies: 5 },
    ])
  })

  it('counts nothing for the standard banner’s 5★ and the free ones', () => {
    const { database, add } = setup()
    const id = add('team', [
      ['Qiqi', 6, 'SkywardBlade', 5],
      ['TravelerPyro', 6, 'ExaiphanesBlade', 1],
      ['Aloy', 0, 'AmosBow', 1],
      ['Diluc', 1, 'WolfsGravestone', 2],
    ])
    expect(teamCost(database, id)).toEqual({ total: 0, parts: [] })
  })

  it('takes a theorycraft build’s own weapon and constellation', () => {
    const { database, add } = setup()
    const id = add('team', [['Furina', 0, 'FleuveCendreFerryman', 5]])
    const [datum] = database.teams.get(id)!.loadoutData
    const buildTcId = database.buildTcs.new({
      ...initCharTC('Furina', 'SplendorOfTranquilWaters'),
      character: {
        level: 90,
        ascension: 6,
        constellation: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
      },
    })
    database.teams.set(id, {
      loadoutData: [{ ...datum!, buildType: 'tc', buildTcId }],
    })
    expect(teamCost(database, id).total).toBe(7 + 1)
  })
})
