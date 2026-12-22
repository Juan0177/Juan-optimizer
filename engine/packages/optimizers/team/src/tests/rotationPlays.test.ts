/** What a run plays again when the rotation reads the builds' stats, and what it knows already */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import {
  ArtCharDatabase,
  initTeamOpt,
  type LoadoutDatum,
} from '@genshin-optimizer/gi/db'
import { beforeEach, describe, expect, it } from 'vitest'
import { teamOptRotationForRun } from '../runTeam'
import type { TeamGearContext } from '../teamState'

const MEMBERS = ['Furina', 'Bennett'] as const

describe('the plays of a rotation that reads the builds', () => {
  let database: ArtCharDatabase
  let teamId: string
  beforeEach(() => {
    database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of MEMBERS) {
      database.chars.getWithInitWeapon(key)
      database.chars.set(key, { level: 90, ascension: 6, constellation: 0 })
    }
    teamId = database.teams.new({
      loadoutData: MEMBERS.map((key) => ({
        teamCharId: database.teamChars.new(key),
      })) as LoadoutDatum[],
    })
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
  const rotationOf = (text: string) =>
    teamOptRotationForRun(database, {
      teamId,
      gender: 'F',
      teamOpt: initTeamOpt(),
      rotation: {
        names: MEMBERS.map((key) => ({ characterKey: key, name: key })),
        text,
        opener: '',
        timing: { rotations: 1, edits: {} },
        frameData: {},
      },
    })!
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
})
