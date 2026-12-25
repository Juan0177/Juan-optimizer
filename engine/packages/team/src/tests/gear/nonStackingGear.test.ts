/**
 * A team buff two members' gear both give counts once on whoever has it: in the game files each of
 * these buffs is a modifier a character can hold only one of (as Wolf's Gravestone's or Elegy's),
 * and gcsim keys them by the item, not by who gives them.
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, type LoadoutDatum } from '@genshin-optimizer/gi/db'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { input } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { getTeamDataWith } from '../../data'

type State = [owner: CharacterKey, cond: string, value: string]
type Gear = { weapon?: WeaponKey; refinement?: number; set?: ArtifactSetKey }

/** A team in `gear`, and `who`'s stat with `active` on the field and these states up */
function party(gear: Partial<Record<CharacterKey, Gear>>) {
  const db = new ArtCharDatabase(1, new SandboxStorage())
  const members = Object.keys(gear) as CharacterKey[]
  const loadoutData = members.map((key) => {
    db.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    const { weapon, refinement = 1, set } = gear[key]!
    if (weapon)
      db.weapons.new({
        key: weapon,
        level: 90,
        ascension: 6,
        refinement: refinement as 1,
        location: key as never,
        lock: false,
      })
    if (set)
      for (const [slotKey, mainStatKey] of [
        ['flower', 'hp'],
        ['plume', 'atk'],
        ['sands', 'eleMas'],
        ['circlet', 'eleMas'],
      ] as const)
        db.arts.new({
          setKey: set,
          slotKey,
          mainStatKey,
          level: 20,
          rarity: 5,
          substats: [],
          location: key as never,
          lock: false,
        } as never)
    return { teamCharId: db.teamChars.new(key) }
  })
  const teamId = db.teams.new({ loadoutData: loadoutData as LoadoutDatum[] })
  return (
    item: string,
    active: CharacterKey,
    who: CharacterKey,
    stat: keyof typeof input.total,
    states: State[]
  ) => {
    const at = (list: State[]) =>
      uiDataForTeam(
        getTeamDataWith(db, teamId, {
          states: members.flatMap((owner) =>
            [...new Set(states.map(([, cond]) => cond))].map((cond) => ({
              owner,
              path: [item, cond],
              value:
                list.find((s) => s[0] === owner && s[1] === cond)?.[2] ?? '',
            }))
          ),
        })! as never,
        'F',
        active
      )[who]!.target.get(input.total[stat]).value
    return at(states) - at([])
  }
}

describe('team buffs of gear that two members hold', () => {
  it('Symphonist of Scents: one Sweet Echoes, whoever healed', () => {
    const gain = party({
      Mavuika: {},
      Chevreuse: { weapon: 'SymphonistOfScents' },
      Iansan: { weapon: 'SymphonistOfScents' },
    })
    const of = (who: CharacterKey, ...healers: CharacterKey[]) =>
      gain(
        'SymphonistOfScents',
        'Mavuika',
        who,
        'atk_',
        healers.map((k) => [k, 'healing', 'on'])
      )
    expect(of('Mavuika', 'Chevreuse')).toBeCloseTo(0.32)
    expect(of('Mavuika', 'Iansan')).toBeCloseTo(0.32)
    expect(of('Mavuika', 'Chevreuse', 'Iansan')).toBeCloseTo(0.32)
    for (const holder of ['Chevreuse', 'Iansan'] as const)
      expect(of(holder, 'Chevreuse', 'Iansan')).toBeCloseTo(0.32)
  })

  it('counts one of two refinements, never their sum', () => {
    const gain = party({
      Mavuika: {},
      Chevreuse: { weapon: 'SymphonistOfScents', refinement: 5 },
      Iansan: { weapon: 'SymphonistOfScents' },
    })
    const both = gain('SymphonistOfScents', 'Mavuika', 'Mavuika', 'atk_', [
      ['Chevreuse', 'healing', 'on'],
      ['Iansan', 'healing', 'on'],
    ])
    expect([0.32, 0.64]).toContain(Math.round(both * 1000) / 1000)
  })

  it('Fractured Halo: one Lunar-Charged bonus for the party', () => {
    const gain = party({
      Flins: {},
      Zhongli: { weapon: 'FracturedHalo' },
      Thoma: { weapon: 'FracturedHalo' },
    })
    const of = (...shielders: CharacterKey[]) =>
      gain(
        'FracturedHalo',
        'Flins',
        'Flins',
        'lunarcharged_dmg_',
        shielders.map((k) => [k, 'afterShield', 'on'])
      )
    expect(of('Zhongli')).toBeCloseTo(0.4)
    expect(of('Thoma')).toBeCloseTo(0.4)
    expect(of('Zhongli', 'Thoma')).toBeCloseTo(0.4)
  })

  it('Golden Frostbound Oath: one Mischief on the others; a wielder keeps its own Favor and gets the other’s Mischief', () => {
    const gain = party({
      Navia: {},
      Gorou: { weapon: 'GoldenFrostboundOath' },
      Ororon: { weapon: 'GoldenFrostboundOath' },
    })
    const of = (
      who: CharacterKey,
      stat: 'geo_dmg_' | 'lunarcrystallize_dmg_',
      ...on: CharacterKey[]
    ) =>
      gain(
        'GoldenFrostboundOath',
        'Navia',
        who,
        stat,
        on.flatMap((k): State[] => [
          [k, 'skillOrLc', 'on'],
          [k, 'moondrift', 'on'],
        ])
      )
    for (const stat of ['geo_dmg_', 'lunarcrystallize_dmg_'] as const) {
      expect(of('Navia', stat, 'Gorou')).toBeCloseTo(0.2)
      expect(of('Navia', stat, 'Ororon')).toBeCloseTo(0.2)
      expect(of('Navia', stat, 'Gorou', 'Ororon')).toBeCloseTo(0.2)
      expect(of('Gorou', stat, 'Gorou')).toBeCloseTo(0.4)
      expect(of('Gorou', stat, 'Gorou', 'Ororon')).toBeCloseTo(0.6)
      expect(of('Ororon', stat, 'Gorou', 'Ororon')).toBeCloseTo(0.6)
    }
  })

  it('Athame Artis: one bonus on the active member; a wielder on the field keeps its own and gets the other’s', () => {
    const gain = party({
      Keqing: {},
      Bennett: { weapon: 'AthameArtis' },
      Xingqiu: { weapon: 'AthameArtis' },
    })
    const of = (active: CharacterKey, ...on: CharacterKey[]) =>
      gain(
        'AthameArtis',
        active,
        active,
        'atk_',
        on.map((k) => [k, 'burstHit', 'on'])
      )
    expect(of('Keqing', 'Bennett')).toBeCloseTo(0.16)
    expect(of('Keqing', 'Xingqiu')).toBeCloseTo(0.16)
    expect(of('Keqing', 'Bennett', 'Xingqiu')).toBeCloseTo(0.16)
    for (const wielder of ['Bennett', 'Xingqiu'] as const) {
      expect(of(wielder, wielder)).toBeCloseTo(0.2)
      expect(of(wielder, 'Bennett', 'Xingqiu')).toBeCloseTo(0.36)
    }
  })

  it('Torrents of Spring: one order on the active member, and one completed order on top', () => {
    const gain = party({
      Fischl: {},
      Beidou: { weapon: 'TorrentsOfSpring' },
      Dori: { weapon: 'TorrentsOfSpring' },
    })
    const of = (beidou: string, dori: string) =>
      gain('TorrentsOfSpring', 'Fischl', 'Fischl', 'stellarconduct_dmg_', [
        ['Beidou', 'royalDecree', beidou],
        ['Dori', 'royalDecree', dori],
      ])
    expect(of('decree', '')).toBeCloseTo(0.2)
    expect(of('', 'complete')).toBeCloseTo(0.4)
    expect(of('decree', 'decree')).toBeCloseTo(0.2)
    expect(of('decree', 'complete')).toBeCloseTo(0.4)
    expect(of('complete', 'decree')).toBeCloseTo(0.4)
    expect(of('complete', 'complete')).toBeCloseTo(0.4)
  })

  it('Maiden Beloved: one Incoming Healing Bonus for the party', () => {
    const gain = party({
      Mavuika: {},
      Barbara: { set: 'MaidenBeloved' },
      Jean: { set: 'MaidenBeloved' },
    })
    const of = (...on: CharacterKey[]) =>
      gain(
        'MaidenBeloved',
        'Mavuika',
        'Mavuika',
        'incHeal_',
        on.map((k) => [k, 'state', 'on'])
      )
    expect(of('Barbara')).toBeCloseTo(0.2)
    expect(of('Jean')).toBeCloseTo(0.2)
    expect(of('Barbara', 'Jean')).toBeCloseTo(0.2)
  })
})
