import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  type CharacterKey,
  charKeyToLocCharKey,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, type TeamOptAttack } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { attackHitData } from '../../teamRotationHits'

/**
 * 7.4 beta kit effects checked against the game files (OSCBWin7.3.50): the ones applied to a hit's
 * talent multiplier (its DMG % times a ratio, not DMG Bonus) are exact ratios of the hit's damage
 */
describe('7.4 beta kits as the game files apply them', () => {
  const team = (
    members: { key: CharacterKey; weapon: WeaponKey; cons?: number }[]
  ) => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const { key, weapon, cons = 0 } of members) {
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 10, skill: 10, burst: 10 },
        constellation: cons,
      })
      database.weapons.new({
        key: weapon,
        level: 90,
        ascension: 6,
        refinement: 1,
        location: charKeyToLocCharKey(key),
        lock: false,
      })
    }
    const teamId = database.teams.new({
      loadoutData: members.map(
        ({ key }) =>
          ({ teamCharId: database.teamChars.new(key) }) as LoadoutDatum
      ),
    })
    return { database, teamId }
  }
  const st = (owner: CharacterKey, condition: string, value = 'on') => ({
    owner,
    path: [owner, condition],
    value,
  })
  const hit = (
    { database, teamId }: ReturnType<typeof team>,
    characterKey: CharacterKey,
    path: string[],
    states: TeamOptAttack['states']
  ) => {
    const data = attackHitData(database, teamId, 'F', {
      characterKey,
      attack: { path, hits: 1, hitMode: 'hit', onField: characterKey, states },
    })!
    return {
      dmg: data.hit!.value,
      stat: (key: string) =>
        data.target.get({ operation: 'read', path: ['total', key] } as never)
          .value as number,
    }
  }

  it("Ganyu: Celestial Shower's shards x1.1 per 3 s with 2+ Cryo characters, not Burst DMG Bonus", () => {
    const t = team([
      { key: 'Ganyu', weapon: 'AmosBow' },
      { key: 'Rosaria', weapon: 'FavoniusLance' },
    ])
    const on = [st('Ganyu', 'lockEnlightened')]
    const base = hit(t, 'Ganyu', ['burst', 'dmg'], on)
    const ramped = hit(
      t,
      'Ganyu',
      ['burst', 'dmg'],
      [...on, st('Ganyu', 'burstRamp', '4')]
    )
    expect(ramped.dmg / base.dmg).toBeCloseTo(1.4, 9)
    expect(ramped.stat('burst_dmg_')).toBe(base.stat('burst_dmg_'))
  })

  it('Keqing: Grand Accord x1.25 on Sublime Starslash and C1 blinks too', () => {
    const t = team([
      { key: 'Keqing', weapon: 'MistsplitterReforged', cons: 1 },
      { key: 'Shenhe', weapon: 'FavoniusLance' },
    ])
    const accord = [
      st('Keqing', 'lockEnlightened'),
      st('Shenhe', 'lockEnlightened'),
    ]
    const grand = [...accord, st('Keqing', 'grandAccord')]
    for (const path of [
      ['lockedPassive', 'starslashDmg'],
      ['constellation1', 'dmg'],
    ])
      expect(
        hit(t, 'Keqing', path, grand).dmg / hit(t, 'Keqing', path, accord).dmg
      ).toBeCloseTo(1.25, 9)
  })

  it('7.3.52: what each Enlightened character gains on a hit of its own', () => {
    const weapons: Partial<Record<CharacterKey, WeaponKey>> = {
      Ganyu: 'AmosBow',
      Keqing: 'MistsplitterReforged',
      HuTao: 'StaffOfHoma',
      Chongyun: 'WolfsGravestone',
      Xiao: 'PrimordialJadeWingedSpear',
      Shenhe: 'FavoniusLance',
      Yelan: 'AquaSimulacra',
      Rosaria: 'FavoniusLance',
    }
    /** `key` with a partner, both Enlightened; its hits without and with a switch of its own */
    const pair = (
      key: CharacterKey,
      partner: CharacterKey,
      cons: number,
      others: CharacterKey[] = []
    ) => {
      const t = team(
        [key, partner, ...others].map((k) => ({
          key: k,
          weapon: weapons[k]!,
          cons: k === key ? cons : 0,
        }))
      )
      const base = [st(key, 'lockEnlightened'), st(partner, 'lockEnlightened')]
      return (path: string[], switches: ReturnType<typeof st>[] = []) =>
        hit(t, key, path, [...base, ...switches])
    }
    const times = (
      at: ReturnType<typeof pair>,
      path: string[],
      ...switches: ReturnType<typeof st>[]
    ) => at(path, switches).dmg / at(path).dmg
    const adds = (
      at: ReturnType<typeof pair>,
      stat: string,
      ...switches: ReturnType<typeof st>[]
    ) =>
      at(['normal', '0'], switches).stat(stat) - at(['normal', '0']).stat(stat)

    const keqing = pair('Keqing', 'Shenhe', 0)
    const grand = st('Keqing', 'grandAccord')
    expect(times(keqing, ['normal', '0'], grand)).toBeCloseTo(1.5, 9)
    expect(times(keqing, ['charged', 'dmg1'], grand)).toBeCloseTo(1.5, 9)

    // (against the same stance without Accord: her partner is not Enlightened)
    const huTao = team([
      { key: 'HuTao', weapon: 'StaffOfHoma' },
      { key: 'Yelan', weapon: 'AquaSimulacra' },
    ])
    const stance = [
      st('HuTao', 'lockEnlightened'),
      st('HuTao', 'GuideToAfterlifeVoyage'),
    ]
    for (const [path, mult] of [
      [['normal', '0'], 1.5],
      [['charged', 'dmg'], 1.05],
    ] as const)
      expect(
        hit(
          huTao,
          'HuTao',
          [...path],
          [...stance, st('Yelan', 'lockEnlightened')]
        ).dmg / hit(huTao, 'HuTao', [...path], stance).dmg
      ).toBeCloseTo(mult, 9)

    const bloom = (at: ReturnType<typeof pair>, name: string) =>
      at(['lockedPassive', name]).dmg / at(['charged', 'frostflakeBloom']).dmg
    expect(bloom(pair('Ganyu', 'Yelan', 0), 'lotusBloom')).toBeCloseTo(4, 9)
    expect(bloom(pair('Ganyu', 'Shenhe', 0), 'codexBloom')).toBeCloseTo(3, 9)

    const shenhe = (cons: number) => pair('Shenhe', 'Keqing', cons)
    const press = st('Shenhe', 'asc4', 'press')
    expect(adds(shenhe(0), 'skill_dmg_', press)).toBeCloseTo(0.35, 9)
    expect(adds(shenhe(0), 'normal_dmg_', press)).toBeCloseTo(0.35, 9)
    expect(adds(shenhe(2), 'skill_dmg_', press)).toBeCloseTo(0.8, 9)
    expect(adds(shenhe(0), 'atk_', st('Shenhe', 'grandAccord'))).toBeCloseTo(
      0.5,
      9
    )

    expect(
      adds(
        pair('Chongyun', 'Shenhe', 0),
        'skill_dmg_',
        st('Chongyun', 'grandAccord')
      )
    ).toBeCloseTo(1, 9)

    const xiao = pair('Xiao', 'Shenhe', 2)
    expect(adds(xiao, 'atk_', st('Xiao', 'c1Feathered'))).toBeCloseTo(0.5, 9)
    expect(adds(xiao, 'critDMG_', st('Xiao', 'c2CritStack', '3'))).toBeCloseTo(
      1.2,
      9
    )
  })

  it("Yanfei: Accord's 240% on A4's Blazing Eye hit as on her Charged Attacks", () => {
    const t = team([
      { key: 'Yanfei', weapon: 'LostPrayerToTheSacredWinds' },
      { key: 'Shenhe', weapon: 'FavoniusLance' },
    ])
    const solo = [st('Yanfei', 'lockEnlightened')]
    const accord = [...solo, st('Shenhe', 'lockEnlightened')]
    for (const path of [
      ['passive2', 'dmg'],
      ['charged', '0'],
    ])
      expect(
        hit(t, 'Yanfei', path, accord).dmg / hit(t, 'Yanfei', path, solo).dmg
      ).toBeCloseTo(2.4, 9)
  })

  it("Yanfei: Sealed Verdict's 20% and C6's CRIT Rate per seal on A4's Blazing Eye too", () => {
    const t = team([
      { key: 'Yanfei', weapon: 'LostPrayerToTheSacredWinds', cons: 6 },
      { key: 'Shenhe', weapon: 'FavoniusLance' },
    ])
    const accord = [
      st('Yanfei', 'lockEnlightened'),
      st('Shenhe', 'lockEnlightened'),
    ]
    const verdict = [...accord, st('Yanfei', 'sealedVerdict')]
    const base = hit(t, 'Yanfei', ['passive2', 'dmg'], accord)
    const bonus = ['all_dmg_', 'pyro_dmg_', 'charged_dmg_'].reduce(
      (sum, key) => sum + base.stat(key),
      0
    )
    expect(
      hit(t, 'Yanfei', ['passive2', 'dmg'], verdict).dmg / base.dmg
    ).toBeCloseTo((1 + bonus + 0.2) / (1 + bonus), 9)

    // the expected Blazing Eye: its chance (the Charged Attack's CRIT Rate) times its average hit
    const expected = (path: string[], states: TeamOptAttack['states']) =>
      attackHitData(t.database, t.teamId, 'F', {
        characterKey: 'Yanfei',
        attack: { path, hits: 1, hitMode: 'avgHit', onField: 'Yanfei', states },
      })!.hit!.value
    const chance = (states: TeamOptAttack['states']) =>
      expected(['passive2', 'probabilistic_dmg'], states) /
      expected(['passive2', 'dmg'], states)
    const seals = [...accord, st('Yanfei', 'p1Seals', '4')]
    expect(chance(seals)).toBeCloseTo(chance(accord) + 0.2, 9)
  })

  it("Qingping: C2's +25% per stack is on her Captures only", () => {
    const t = team([
      { key: 'Qingping', weapon: 'SacrificialFragments', cons: 2 },
    ])
    const c2 = [st('Qingping', 'c2Stacks', '3')]
    const charged = (states: TeamOptAttack['states']) =>
      hit(t, 'Qingping', ['charged', 'dmg'], states).dmg
    expect(charged(c2)).toBe(charged([]))
    const capture = hit(t, 'Qingping', ['skill', 'captureDmg'], [])
    const bonus = ['all_dmg_', 'cryo_dmg_', 'skill_dmg_'].reduce(
      (sum, key) => sum + capture.stat(key),
      0
    )
    expect(
      hit(t, 'Qingping', ['skill', 'captureDmg'], c2).dmg / capture.dmg
    ).toBeCloseTo((1 + bonus + 0.75) / (1 + bonus), 9)
  })

  it("Ganyu: C4's DMG taken lowers the opponent's DMG reduction, so it adds to DMG Bonus (live 25%, Enlightened 50%)", () => {
    const t = team([
      { key: 'Ganyu', weapon: 'AmosBow', cons: 4 },
      { key: 'Rosaria', weapon: 'FavoniusLance' },
    ])
    const c4 = [st('Ganyu', 'C4', '5')]
    const enlightened = [st('Ganyu', 'lockEnlightened')]
    for (const [who, path, ele] of [
      ['Ganyu', ['normal', '0'], 'physical'],
      ['Rosaria', ['skill', 'hit1'], 'cryo'],
    ] as const) {
      const keys = ['all_dmg_', `${ele}_dmg_`, `${path[0]}_dmg_`]
      const base = hit(t, who, [...path], [])
      const live = hit(t, who, [...path], c4)
      expect(live.stat('all_dmg_') - base.stat('all_dmg_')).toBeCloseTo(0.25, 9)
      const bonus = keys.reduce((sum, key) => sum + base.stat(key), 0)
      expect(live.dmg / base.dmg).toBeCloseTo(
        (1 + bonus + 0.25) / (1 + bonus),
        9
      )
      const plain = hit(t, who, [...path], enlightened)
      const both = hit(t, who, [...path], [...c4, ...enlightened])
      expect(both.stat('all_dmg_') - plain.stat('all_dmg_')).toBeCloseTo(0.5, 9)
      const plainBonus = keys.reduce((sum, key) => sum + plain.stat(key), 0)
      expect(both.dmg / plain.dmg).toBeCloseTo(
        (1 + plainBonus + 0.5) / (1 + plainBonus),
        9
      )
      expect(live.stat('enemyDmgTaken_')).toBe(0)
      expect(both.stat('enemyDmgTaken_')).toBe(0)
    }
  })
})
