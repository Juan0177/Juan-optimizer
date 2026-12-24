import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  followAssumedRotation,
  memberPage,
} from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  RefinementKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, Team } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getTeamDataCalc, provideMemberPages } from '@genshin-optimizer/gi/ui'

/** A member at Lv. 90 with talents at 9 */
export interface TestMember {
  key: CharacterKey
  constellation?: number
  weapon?: WeaponKey
  refinement?: RefinementKey
  /** Worn in all five slots */
  set?: ArtifactSetKey
}

const mainStats = {
  flower: 'hp',
  plume: 'atk',
  sands: 'atk_',
  goblet: 'atk_',
  circlet: 'critRate_',
} as const

/** A new database with a team of `members`, wearing what they are given */
export function testTeam(members: TestMember[], team: Partial<Team> = {}) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const { key, constellation = 0, weapon, refinement, set } of members) {
    const location = charKeyToLocCharKey(key)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation,
    })
    if (weapon)
      database.weapons.new({
        key: weapon,
        level: 90,
        ascension: 6,
        refinement: refinement ?? 1,
        location,
        lock: false,
      })
    if (set)
      for (const slotKey of allArtifactSlotKeys)
        database.arts.new({
          setKey: set,
          slotKey,
          rarity: 5,
          level: 20,
          mainStatKey: mainStats[slotKey],
          substats: [],
          location,
          lock: false,
        })
  }
  database.weapons.ensureEquipments()
  const loadoutData = [0, 1, 2, 3].map((i) =>
    members[i]
      ? ({ teamCharId: database.teamChars.new(members[i].key) } as LoadoutDatum)
      : undefined
  )
  const teamId = database.teams.new({ ...team, loadoutData } as Partial<Team>)
  const teamCharIdOf = (key: CharacterKey) =>
    database.teams
      .get(teamId)!
      .loadoutData.find(
        (datum) =>
          datum && database.teamChars.get(datum.teamCharId)?.key === key
      )!.teamCharId
  provideMemberPages({ memberPage, followAssumedRotation })
  return {
    database,
    teamId,
    teamCharIdOf,
    /** The team as `key`'s pages have it */
    dataFor: (key: CharacterKey) =>
      getTeamDataCalc(database, teamId, 'F', teamCharIdOf(key))!,
  }
}
