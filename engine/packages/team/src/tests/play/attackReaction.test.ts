import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { AmpReactionKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  ArtCharDatabase,
  type LoadoutDatum,
  type TeamOptAttack,
} from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { attackHitData } from '../../teamRotationHits'

describe("an attack's reaction", () => {
  const weapons = {
    Bennett: 'DullBlade',
    Diluc: 'WasterGreatsword',
    Sucrose: 'ApprenticesNotes',
  } as const
  /** `first` and Diluc, the first one's character page set to `reaction` */
  const team = (
    reaction?: AmpReactionKey,
    first: 'Bennett' | 'Sucrose' = 'Bennett'
  ) => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of [first, 'Diluc'] as const) {
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: 0,
      })
      database.weapons.new({
        key: weapons[key],
        level: 90,
        ascension: 6,
        refinement: 1,
        location: key,
        lock: false,
      })
    }
    const teamId = database.teams.new({
      loadoutData: [
        {
          teamCharId: database.teamChars.new(first, {
            ...(reaction && { reaction }),
          }),
        },
        { teamCharId: database.teamChars.new('Diluc', {}) },
      ] as LoadoutDatum[],
    })
    return { database, teamId }
  }
  const press: TeamOptAttack = {
    path: ['skill', 'press'],
    hits: 1,
    hitMode: 'avgHit',
  }
  const damage = (
    { database, teamId }: ReturnType<typeof team>,
    attack: TeamOptAttack,
    characterKey: CharacterKey = 'Bennett'
  ) =>
    attackHitData(database, teamId, 'F', {
      characterKey,
      attack,
    })!.hit!.value as number

  it("is none when the rotation played none, whatever the member's page says", () => {
    const plain = damage(team(), press)
    expect(damage(team('melt'), press)).toBeCloseTo(plain, 6)
    expect(damage(team('vaporize'), press)).toBeCloseTo(plain, 6)
  })

  it('is the one the rotation played', () => {
    const plain = damage(team(), press)
    expect(damage(team(), { ...press, reaction: 'melt' })).toBeCloseTo(
      plain * 2,
      6
    )
    expect(
      damage(team('melt'), { ...press, reaction: 'vaporize' })
    ).toBeCloseTo(plain * 1.5, 6)
  })

  it('also counts for the Pyro a Swirl spreads', () => {
    const swirl: TeamOptAttack = {
      path: ['reaction', 'pyroSwirl'],
      hits: 1,
      hitMode: 'avgHit',
    }
    const dmg = (reaction?: AmpReactionKey) =>
      damage(
        team(undefined, 'Sucrose'),
        { ...swirl, ...(reaction && { reaction }) },
        'Sucrose'
      )
    expect(dmg()).toBeGreaterThan(0)
    expect(dmg('vaporize')).toBeCloseTo(dmg() * 1.5, 6)
    expect(dmg('melt')).toBeCloseTo(dmg() * 2, 6)
  })
})
