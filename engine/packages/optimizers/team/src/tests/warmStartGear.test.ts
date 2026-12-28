import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { warmStartGear } from '../runRotation'
import type { TeamOptBuilds } from '../solveTypes'

describe('a warm start\'s gear, as a run\'s "before" counts it', () => {
  const members: CharacterKey[] = ['Bennett', 'Xiangling']
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const own: Partial<Record<CharacterKey, string>> = {}
  const weapons: Partial<Record<CharacterKey, string>> = {}
  for (const key of members) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    weapons[key] = database.weapons.new({
      key: key === 'Bennett' ? 'DullBlade' : 'TheCatch',
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
    own[key] = database.arts.new({
      setKey: 'NoblesseOblige',
      slotKey: 'flower',
      level: 20,
      rarity: 5,
      mainStatKey: 'hp',
      location: charKeyToLocCharKey(key),
      lock: false,
      substats: [],
    })
  }
  const build = (flower: string | undefined) =>
    ({
      flower,
      plume: undefined,
      sands: undefined,
      goblet: undefined,
      circlet: undefined,
    }) as NonNullable<TeamOptBuilds[CharacterKey]>
  const teamId = database.teams.new({
    loadoutData: members.map(
      (m) => ({ teamCharId: database.teamChars.new(m) }) as LoadoutDatum
    ),
  })

  it("keeps a member the warm start leaves out in its own gear, and drops what's gone", () => {
    const gear = warmStartGear(database, teamId, {
      builds: { Xiangling: build('artifact_deleted') },
      weapons: { Xiangling: 'weapon_deleted' },
    })
    // (Bennett: not in the warm start, his own)
    expect(gear.builds.Bennett?.flower).toBe(own.Bennett)
    expect(gear.weapons.Bennett).toBe(weapons.Bennett)
    // (Xiangling: the warm start's, without the artifact and weapon no longer there)
    expect(gear.builds.Xiangling?.flower).toBeUndefined()
    expect(gear.weapons.Xiangling).toBe(weapons.Xiangling)
  })

  it("takes the warm start's pieces and weapons that exist", () => {
    const gear = warmStartGear(database, teamId, {
      builds: { Xiangling: build(own.Bennett) },
      weapons: { Xiangling: weapons.Bennett },
    })
    expect(gear.builds.Xiangling?.flower).toBe(own.Bennett)
    expect(gear.weapons.Xiangling).toBe(weapons.Bennett)
  })
})
