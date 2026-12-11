import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  ArtCharDatabase,
  type LoadoutDatum,
  type TeamOptAttack,
} from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { attackHitData } from '../../teamRotationHits'

describe('a hit as its breakdown shows it', () => {
  it("reads its snapshots with the builds it is shown for (KQM's), not the members' own", () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of ['Diluc', 'Bennett'] as const)
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: 0,
      })
    for (const location of ['Diluc', 'Bennett'] as const)
      database.weapons.new({
        key: 'DullBlade',
        level: 90,
        ascension: 6,
        refinement: 1,
        location,
        lock: false,
      })
    const wolf = database.weapons.get(
      database.weapons.new({
        key: 'WolfsGravestone',
        level: 90,
        ascension: 6,
        refinement: 1,
        location: '',
        lock: false,
      })
    )!
    const teamId = database.teams.new({
      loadoutData: [
        { teamCharId: database.teamChars.new('Diluc', {}) },
        { teamCharId: database.teamChars.new('Bennett', {}) },
      ] as LoadoutDatum[],
    })
    const plain: TeamOptAttack = {
      path: ['normal', '0'],
      hits: 1,
      hitMode: 'avgHit',
    }
    // (its ATK taken in the hit's own states: the same ATK)
    const snapshotted: TeamOptAttack = {
      ...plain,
      statSnapshots: [
        { stat: 'atk', path: ['total', 'atk'], onField: 'Diluc', states: [] },
      ],
    }
    const hitOf = (attack: TeamOptAttack) =>
      attackHitData(database, teamId, 'F', {
        attack,
        characterKey: 'Diluc',
        onField: 'Diluc',
        overrides: { weapons: { Diluc: wolf } },
      })!.hit!.value
    expect(hitOf(snapshotted)).toBeCloseTo(hitOf(plain), 6)
  })
})
