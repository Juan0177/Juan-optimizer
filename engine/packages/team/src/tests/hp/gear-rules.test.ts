/**
 * HP gear where no rotation decides it (the rules, from the tab's starting HP), the enemy's HP over
 * a fight as attack states (Brave Heart and the characters' enemy-HP conditions, with Wolf's
 * Gravestone), the formulas' shares, and Ocean-Hued Clam's amounts.
 */

import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { FightEstimate } from '@genshin-optimizer/engine/fight'
import {
  artifactFormulas,
  characterFormulas,
  weaponFormulas,
} from '@genshin-optimizer/engine/formulas'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, type LoadoutDatum } from '@genshin-optimizer/gi/db'
import { computeUIData } from '@genshin-optimizer/gi/uidata'
import type { Data, NumNode } from '@genshin-optimizer/gi/wr'
import { constant } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import {
  type ItemConditionalCtx,
  itemConditionals,
} from '../../itemConditionals'
import {
  enemyHpStates,
  playedAttackStates,
  withAttackStates,
} from '../../lowHpUptime'
import { memberCtx, teamRuleConditionals } from '../../ruleConditionals'
import { attackFormula } from '../../teamSources'

describe('HP gear by rule (no rotation played): the starting HP, full when unset', () => {
  const rules = (ctx: Partial<ItemConditionalCtx>) =>
    itemConditionals(
      {
        attacks: ['normal', 'charged', 'skill', 'burst'],
        auras: ['pyro', 'hydro'],
        element: 'pyro',
        ...ctx,
      },
      {
        sets: ['Berserker'],
        weapons: [
          'StaffOfHoma',
          'FerrousShadow',
          'HarbingerOfDawn',
          'SplendorOfTranquilWaters',
        ],
      }
    ).conditional
  it('full: Homa, Berserker and Ferrous Shadow off, Harbinger on', () => {
    expect(rules({})).toEqual({ HarbingerOfDawn: { SkyPiercingMight: 'on' } })
  })
  it('40%: Homa, Berserker and Ferrous Shadow on, Harbinger off', () => {
    expect(rules({ startHp: 0.4 })).toEqual({
      StaffOfHoma: { RecklessCinnabar: 'on' },
      Berserker: { hp: '70' },
      FerrousShadow: { Unbending: 'on' },
    })
  })
  it('Splendor of Tranquil Waters: neither its own nor a teammate’s HP changes', () => {
    expect(rules({})['SplendorOfTranquilWaters']).toBeUndefined()
  })
})

describe('the tab’s starting HP in the rules', () => {
  const team = (startHp?: Partial<Record<CharacterKey, number>>) => {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    const ids = (['HuTao', 'Xingqiu'] as const).map((key) => {
      db.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: 0,
      })
      return db.teamChars.new(key, {})
    })
    const teamId = db.teams.new({
      loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
      ...(startHp && { fightSettings: { startHp } }),
    })
    return { db, teamId }
  }
  it('Homa by the starting HP; Hu Tao is taken as under half HP unless hers is set (KQM’s standard)', () => {
    const plain = team()
    const plainRules = teamRuleConditionals(plain.db, plain.teamId, {})
    expect(plainRules.HuTao?.StaffOfHoma).toEqual({ RecklessCinnabar: 'on' })
    expect(plainRules.Xingqiu?.StaffOfHoma).toBeUndefined()
    const low = team({ Xingqiu: 40, HuTao: 80 })
    expect(
      memberCtx(low.db, low.teamId, 'Xingqiu', { attacks: {} }, false).startHp
    ).toBe(0.4)
    const rules = teamRuleConditionals(low.db, low.teamId, {})
    expect(rules.Xingqiu?.StaffOfHoma).toEqual({ RecklessCinnabar: 'on' })
    expect(rules.HuTao?.StaffOfHoma).toBeUndefined()
  })
})

/** A fight that takes HP off steadily over `seconds` */
const steady = (seconds: number): FightEstimate => ({
  seconds,
  parts: [],
  notes: [],
  modelled: false,
  timeline: {
    segments: [
      { start: 0, end: seconds, state: 'p1' as never, hpStart: 1, hpEnd: 0 },
    ],
    events: [],
  },
})

describe('the enemy’s HP over a fight as every attack’s states', () => {
  it('Brave Heart (above 50%) for everyone, a character’s own condition for itself only', () => {
    const states = enemyHpStates(['Diluc', 'Razor', 'Bennett'], steady(100))
    const of = (path: string) =>
      states
        ?.filter((s) => s.path.join('.') === path)
        .map((s) => `${s.owner}:${s.value}`)
    // (100 s from full to 0: above 50% the first 50 s, under 30% the last 30 s)
    expect(of('BraveHeart.hp')).toEqual([
      'Diluc:50%',
      'Razor:50%',
      'Bennett:50%',
    ])
    expect(of('Diluc.DilucC1')).toEqual(['Diluc:50%'])
    expect(of('Razor.C2')).toEqual(['Razor:30%'])
    expect(of('Albedo.p1EnemyHp')).toEqual([])
    expect(of('WolfsGravestone.WolfishTracker')).toHaveLength(3)
    expect(enemyHpStates(['Diluc'], undefined)).toBeUndefined()
  })
  it('all of the fight: the condition’s own state', () => {
    const above: FightEstimate = {
      ...steady(60),
      timeline: {
        segments: [
          { start: 0, end: 60, state: 'p1' as never, hpStart: 1, hpEnd: 0.6 },
        ],
        events: [],
      },
    }
    const states = enemyHpStates(['Diluc'], above)
    expect(
      states?.find((s) => s.path.join('.') === 'BraveHeart.hp')?.value
    ).toBe('50')
    expect(
      states?.find((s) => s.path.join('.') === 'Diluc.DilucC1')?.value
    ).toBe('on')
  })
  it('a result’s played attacks give them back for a run built on it', () => {
    const states = enemyHpStates(['Diluc', 'Bennett'], steady(100))!
    const attacks = withAttackStates(
      { Diluc: [{ path: ['normal', '0'], hits: 1 }] } as never,
      states
    )
    expect(playedAttackStates({ attacks })).toEqual(states)
  })
})

describe('formulas: shares a run sets', () => {
  const value = (node: NumNode, data: Record<string, unknown>) =>
    computeUIData([data as unknown as Data]).get(node).value
  it('Brave Heart 4pc and Diluc C1: their bonus × the share of the fight', () => {
    const braveHeart = (state: string) =>
      value(artifactFormulas.BraveHeart.set4, {
        artSet: { BraveHeart: constant(4) },
        conditional: { BraveHeart: { hp: constant(state) } },
      })
    expect(braveHeart('50')).toBeCloseTo(0.3)
    expect(braveHeart('35%')).toBeCloseTo(0.105)
    const diluc = (state: string) =>
      value(characterFormulas.Diluc.nodeC1Bonus, {
        constellation: constant(1),
        conditional: { Diluc: { DilucC1: constant(state) } },
      })
    expect(diluc('on')).toBeCloseTo(0.15)
    expect(diluc('40%')).toBeCloseTo(0.06)
  })
  it.each([
    ['Albedo', 'p1_blossom_dmg_', 'p1EnemyHp', 'belowHp', 0.25],
    ['Eula', 'c4_sword_dmg_', 'LightfallSwordC4', 'on', 0.25],
    ['KamisatoAyato', 'c1Shun_dmg_', 'c1OppHp', 'on', 0.4],
    ['Razor', 'critRate_', 'C2', 'on', 0.1],
    ['Yanfei', 'c2EnemyHp_critRate_', 'c2EnemyHp', 'on', 0.2],
  ] as const)('%s’s enemy-HP bonus × the share of the fight', (key, node, cond, on, full) => {
    const at = (state: string) =>
      value(
        (characterFormulas[key] as unknown as Record<string, NumNode>)[node],
        {
          asc: constant(6),
          constellation: constant(6),
          talent: { total: { skill: constant(9), burst: constant(9) } },
          conditional: { [key]: { [cond]: constant(state) } },
        }
      )
    expect(at(on)).toBeCloseTo(full)
    expect(at('50%')).toBeCloseTo(full / 2)
    expect(at('')).toBe(0)
  })
  it('Finale of the Deep and Flowing Purity: the Bond cleared as a share of Max HP, capped', () => {
    const base = (key: string, state: string, hp: number) => ({
      weapon: { key: constant(key), refinement: constant(1) },
      total: { hp: constant(hp) },
      conditional: { [key]: { bond: constant(state) } },
    })
    const finale = (state: string, hp: number) =>
      value(
        weaponFormulas.FinaleOfTheDeep.bond_atk,
        base('FinaleOfTheDeep', state, hp)
      )
    // (2.4% of the HP cleared, at most 150)
    expect(finale('on', 10000)).toBeCloseTo(60)
    expect(finale('40', 10000)).toBeCloseTo(96)
    expect(finale('50', 20000)).toBeCloseTo(150)
    expect(finale('max', 10000)).toBeCloseTo(150)
    const purity = (state: string, hp: number) =>
      value(
        weaponFormulas.FlowingPurity.bond_all_ele_dmg_map['pyro_dmg_'],
        base('FlowingPurity', state, hp)
      )
    // (2% per 1,000 HP cleared, at most 12%)
    expect(purity('on', 10000)).toBeCloseTo(0.048)
    expect(purity('40', 10000)).toBeCloseTo(0.08)
    expect(purity('max', 10000)).toBeCloseTo(0.12)
  })
  it('Ocean-Hued Clam: a heal without a sheet node adds its amount', () => {
    const node = attackFormula({}, {
      path: ['artifact:OceanHuedClam', 'heal'],
      hits: 1,
      healing: [{ path: ['_amount'], count: 2000 }],
    } as never)
    expect(
      node &&
        value(node, {
          artSet: { OceanHuedClam: constant(4) },
          enemy: { physical_resMulti_: constant(1) },
        })
    ).toBeCloseTo(1800)
  })
})
