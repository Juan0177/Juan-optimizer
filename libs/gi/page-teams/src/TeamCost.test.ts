import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initialWeapon } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { sortTeamIds } from './TeamSort'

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
  const names = (asc: boolean) =>
    sortTeamIds(database, database.teams.keys, 'teamCost', asc).map(
      (id) => database.teams.get(id)!.name
    )
  return { add, names }
}

describe('Teams page: sort by team cost', () => {
  it('sorts both ways, equal costs by name and teams without members last', () => {
    const { add, names } = setup()
    add('empty', [])
    add('b free', [['Xingqiu', 6, 'SacrificialSword', 5]])
    add('dear', [['Neuvillette', 6, 'TomeOfTheEternalFlow', 1]])
    add('a free', [['Kaeya', 6, 'AmenomaKageuchi', 5]])
    add('one', [['Nahida', 0, 'FavoniusCodex', 5]])
    expect(names(true)).toEqual(['a free', 'b free', 'one', 'dear', 'empty'])
    expect(names(false)).toEqual(['dear', 'one', 'a free', 'b free', 'empty'])
  })
})
