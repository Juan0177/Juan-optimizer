/** What a run plays again when the rotation reads the builds' stats, and what it knows already */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import {
  ArtCharDatabase,
  initTeamOpt,
  type LoadoutDatum,
} from '@genshin-optimizer/gi/db'
import { beforeEach, describe, expect, it } from 'vitest'
import { teamOptRotationForRun } from '../runRotation'
import type { TeamGearContext } from '../teamState'

const MEMBERS = ['Furina', 'Bennett'] as const
const RANDOM = ['Furina', 'Klee'] as const

describe('the plays of a rotation that reads the builds', () => {
  let database: ArtCharDatabase
  beforeEach(() => {
    database = new ArtCharDatabase(1, new SandboxStorage({}))
  })

  const flower = (key: SubstatKey, value = 30) =>
    database.arts.new({
      setKey: 'GladiatorsFinale',
      slotKey: 'flower',
      level: 20,
      rarity: 5,
      mainStatKey: 'hp',
      location: '',
      lock: false,
      substats: [{ key, value }],
    })
  const rotationOf = (
    text: string,
    team: readonly CharacterKey[] = MEMBERS
  ) => {
    for (const key of team) {
      database.chars.getWithInitWeapon(key)
      database.chars.set(key, { level: 90, ascension: 6, constellation: 0 })
    }
    const teamId = database.teams.new({
      loadoutData: team.map((key) => ({
        teamCharId: database.teamChars.new(key),
      })) as LoadoutDatum[],
    })
    return teamOptRotationForRun(database, {
      teamId,
      gender: 'F',
      teamOpt: initTeamOpt(),
      rotation: {
        names: team.map((key) => ({ characterKey: key, name: key })),
        text,
        opener: '',
        timing: { rotations: 1, edits: {} },
        frameData: {},
      },
    })!
  }
  const wearing = (flowers: Partial<Record<CharacterKey, string>>) =>
    ({
      weaponIds: {},
      builds: Object.fromEntries(
        Object.entries(flowers).map(([key, id]) => [key, { flower: id }])
      ),
    }) as TeamGearContext

  it('are one for builds that change no stat it read, known before they are played', () => {
    const { forWeapons } = rotationOf('Furina E Q -> Bennett E Q N3')
    const [rate, dmg, hp] = [
      wearing({ Furina: flower('critRate_') }),
      wearing({ Furina: flower('critDMG_') }),
      wearing({ Furina: flower('hp_') }),
    ]
    const first = forWeapons!({}, rate)
    const key = forWeapons!.playKey!({}, rate)
    expect(first).toBeDefined()
    expect(forWeapons!.playKey!({}, dmg)).toBe(key)
    expect(forWeapons!({}, dmg)).toBe(first)
    expect(forWeapons!.playKey!({}, hp)).not.toBe(key)
  })

  it('are of what a team wears when it is asked for, though it was asked for before', () => {
    const { forWeapons } = rotationOf('Furina E Q -> Bennett E Q N3')
    const [rate, hp] = [flower('critRate_'), flower('hp_')]
    const team = wearing({ Furina: rate })
    const key = forWeapons!.playKey!({}, team)
    team.builds.Furina!.flower = hp
    expect(forWeapons!.playKey!({}, team)).not.toBe(key)
    expect(forWeapons!.playKey!({}, team)).toBe(
      rotationOf('Furina E Q -> Bennett E Q N3').forWeapons!.playKey!(
        {},
        wearing({ Furina: hp })
      )
    )
    team.builds.Furina!.flower = rate
    expect(forWeapons!.playKey!({}, team)).toBe(key)
  })

  it('are played for builds that heal other amounts, each key its own play', () => {
    const { forWeapons } = rotationOf(
      'Furina E W600 Q -> Bennett Q N5 -> Furina N3 C'
    )
    // (his heals are a share of her Max HP: the Fanfare her hits have)
    const builds = [
      wearing({ Furina: flower('critDMG_') }),
      wearing({ Furina: flower('hp_', 40) }),
      wearing({ Bennett: flower('hp_', 40) }),
    ]
    const plays = builds.map((b) => forWeapons!({}, b)!)
    const keys = builds.map((b) => forWeapons!.playKey!({}, b))
    expect(new Set(plays.map((p) => JSON.stringify(p.attacks))).size).toBe(3)
    expect(new Set(keys).size).toBe(3)
    // (each still the play and the key it was, whatever was played since)
    for (const [i, b] of builds.entries()) {
      expect(forWeapons!({}, b)).toBe(plays[i])
      expect(forWeapons!.playKey!({}, b)).toBe(keys[i])
      expect(
        rotationOf('Furina E W600 Q -> Bennett Q N5 -> Furina N3 C')
          .forWeapons!({}, b)!.attacks
      ).toEqual(plays[i].attacks)
    }
  })

  it('share the key and the object when they turn out the same', () => {
    // (her Salon Members' drains read Max HP, but no attack does)
    const { forWeapons } = rotationOf('Furina E')
    const [low, high] = [
      wearing({ Furina: flower('critDMG_') }),
      wearing({ Furina: flower('hp_', 5.8) }),
    ]
    const before = forWeapons!.playKey!({}, high)
    const play = forWeapons!({}, low)
    expect(forWeapons!.playKey!({}, high)).toBe(before)
    expect(forWeapons!({}, high)).toBe(play)
    expect(forWeapons!.playKey!({}, high)).toBe(forWeapons!.playKey!({}, low))
  })

  it('average the random hits of many plays, of a few when asked, each its own', () => {
    const { forWeapons } = rotationOf('Furina E Q -> Klee E N2 C', RANDOM)
    const own = wearing({ Furina: flower('hp_') })
    const few = { ...own, samples: 8 }
    const play = forWeapons!({}, own)!
    const short = forWeapons!({}, few)!
    expect(play.samples).toBeGreaterThan(8)
    expect(short.samples).toBeCloseTo(8, 9)
    expect(forWeapons!.playKey!({}, few)).not.toBe(
      forWeapons!.playKey!({}, own)
    )
    expect(forWeapons!({}, own)).toBe(play)
    expect(forWeapons!({}, few)).toBe(short)
  })

  it('are of one where nothing is random', () => {
    const { forWeapons } = rotationOf('Furina E Q -> Bennett E Q N3')
    expect(forWeapons!({}, wearing({}))!.samples).toBe(1)
  })
})
