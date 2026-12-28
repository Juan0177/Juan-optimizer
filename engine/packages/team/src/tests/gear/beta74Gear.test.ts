/**
 * 7.4 beta formulas from the game's text: Qingping's Subtle Foresight stacks, the two new polearms
 * (their Liyue-wielder bonuses) and Empyrean Sojourn's new 4-piece bonus.
 */
import { weaponTriggersFromRotation } from '@genshin-optimizer/engine/energy'
import {
  artifactFormulas,
  characterFormulas,
  weaponFormulas,
} from '@genshin-optimizer/engine/formulas'
import {
  kitModels,
  parseRotation,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { computeUIData } from '@genshin-optimizer/gi/uidata'
import type { Data, NumNode } from '@genshin-optimizer/gi/wr'
import { constant } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'

const value = (node: NumNode, data: object) =>
  computeUIData([data as Data]).get(node).value

describe('7.4 beta formulas', () => {
  it('Geo Contract: 0.7% DMG per 1,000 Max HP up to 28% at R1, 50% more for a Liyue wielder', () => {
    const { contract_all_dmg_, contract_team_dmg_disp } =
      weaponFormulas.GeoContract
    const at = (charKey: string, hp: number, refinement = 1) => ({
      charKey: constant(charKey),
      weapon: { refinement: constant(refinement) },
      total: { hp: constant(hp) },
      conditional: { GeoContract: { contract: constant('on') } },
    })
    expect(value(contract_all_dmg_, at('Navia', 30000))).toBeCloseTo(0.21)
    expect(value(contract_all_dmg_, at('Navia', 60000))).toBeCloseTo(0.28)
    expect(value(contract_all_dmg_, at('Zhongli', 30000))).toBeCloseTo(0.315)
    expect(value(contract_team_dmg_disp, at('Zhongli', 60000))).toBeCloseTo(
      0.42
    )
    expect(value(contract_all_dmg_, at('Navia', 60000, 5))).toBeCloseTo(0.6)
    expect(value(contract_all_dmg_, at('Navia', 30000, 5))).toBeCloseTo(0.45)
    expect(value(contract_all_dmg_, at('Navia', 30000, 3))).toBeCloseTo(0.33)
  })

  it('Geo Contract: Energy for a wielder from Liyue as it creates a shield, once per 18 s', () => {
    const triggers = (text: string, wielder: CharacterKey) => {
      const members: CharacterKey[] = [wielder, 'Bennett']
      const sim = simulateRotation({
        rotation: parseRotation(
          text,
          members.map((characterKey) => ({ characterKey, name: characterKey }))
        ),
        members,
        kits: kitModels,
        elements: { Zhongli: 'geo', Thoma: 'pyro', Bennett: 'pyro' },
        constellations: {},
        repeats: 1,
        keep: 'all',
      })
      return weaponTriggersFromRotation(sim, members)[wielder]?.GeoContract ?? 0
    }
    expect(triggers('Zhongli hE W1 -> Bennett N1', 'Zhongli')).toBe(1)
    expect(triggers('Zhongli E W1 -> Bennett N1', 'Zhongli')).toBe(0)
    // (his held Skill is back after 12 s, the Energy after 18 s)
    expect(triggers('Zhongli hE hE W1 -> Bennett N1', 'Zhongli')).toBe(1)
    expect(triggers('Zhongli hE W10 hE W10 hE W1', 'Zhongli')).toBe(2)
    expect(triggers('Thoma E W1 -> Bennett N1', 'Thoma')).toBe(0)
  })

  it('Adeptal Melody: the party gets its ATK and Elemental DMG only from a Liyue wielder', () => {
    const {
      melody_atk_,
      melody_team_atk_disp,
      cadence_ele_dmg_,
      cadence_team_ele_dmg_disp,
    } = weaponFormulas.AdeptalMelody
    const at = (charKey: string, refinement = 1) => ({
      charKey: constant(charKey),
      weapon: { refinement: constant(refinement) },
      conditional: {
        AdeptalMelody: { melody: constant('on'), cadence: constant('on') },
      },
    })
    expect(value(melody_atk_, at('Navia'))).toBeCloseTo(0.2)
    expect(value(melody_team_atk_disp, at('Navia'))).toBe(0)
    expect(value(melody_team_atk_disp, at('Pingmo'))).toBeCloseTo(0.2)
    expect(value(cadence_ele_dmg_.hydro_dmg_, at('Navia', 5))).toBeCloseTo(0.48)
    expect(
      value(cadence_team_ele_dmg_disp.cryo_dmg_, at('Qingping', 2))
    ).toBeCloseTo(0.27)
  })

  it("Qingping's Subtle Foresight: 5% per stack, at most 4 (6 with Accord), 150% at C6", () => {
    const { a1Buffs, a1Conds } = characterFormulas.Qingping
    const at = (stacks: string, constellation = 0) => ({
      asc: constant(6),
      constellation: constant(constellation),
      conditional: {
        Qingping: { [a1Conds.critRate_[0][1]]: constant(stacks) },
      },
    })
    expect(value(a1Buffs.critRate_, at('3'))).toBeCloseTo(0.15)
    // (no Accord: the 5th and 6th stacks do not count)
    expect(value(a1Buffs.critRate_, at('6'))).toBeCloseTo(0.2)
    expect(value(a1Buffs.critRate_, at('4', 6))).toBeCloseTo(0.3)
    expect(value(a1Buffs.all_dmg_, at('4'))).toBe(0)
  })

  it("Qingping's averaged Subtle Foresight (a1Avg): one third of a stack per stone for all three buffs, capped at 4 (6 with Accord), overriding manual stacks", () => {
    const { a1Buffs, a1Conds, a1GrandAccordDisp, a1Types, condA1AvgPath } =
      characterFormulas.Qingping
    const at = (
      avg: string,
      opts: { accord?: boolean; manual?: string; constellation?: number } = {}
    ) => ({
      asc: constant(6),
      constellation: constant(opts.constellation ?? 0),
      tally: opts.accord
        ? {
            enlightened: constant(2),
            radiantYang: constant(1),
            profoundYin: constant(1),
            grandAccord: constant(1),
          }
        : {},
      conditional: {
        Qingping: {
          ...(opts.accord && { lockEnlightened: constant('on') }),
          ...(opts.manual && {
            [a1Conds.critRate_[0][1]]: constant(opts.manual),
          }),
          [condA1AvgPath[1]]: constant(avg),
        },
      },
    })
    for (const type of a1Types)
      expect(value(a1Buffs[type], at('5', { manual: '4' }))).toBeCloseTo(
        (5 / 3) * 0.05
      )
    // (no Accord: 15 stones caps at 4 stacks each)
    expect(value(a1Buffs.all_dmg_, at('15'))).toBeCloseTo(0.2)
    // (with Accord: 18 stones reaches 6 stacks each, 150% at C6)
    expect(
      value(a1Buffs.critRate_, at('18', { accord: true, constellation: 6 }))
    ).toBeCloseTo(0.45)
    // (Grand Accord: the other Enlightened members get 60% of it)
    expect(
      value(a1GrandAccordDisp.critRate_, at('18', { accord: true }))
    ).toBeCloseTo(0.6 * 0.3)
  })

  it('Empyrean Sojourn 4pc: 30% All Elemental DMG from the wearer whose bonus counts', () => {
    const { set4_ele_dmg_ } = artifactFormulas.PreludeOfTheKingfisherCanopy
    const at = (holder: string) => ({
      charKey: constant('Pingmo'),
      nonStacking: { kingfisher4: constant(holder) },
    })
    expect(value(set4_ele_dmg_.pyro_dmg_, at('Pingmo'))).toBeCloseTo(0.3)
    expect(value(set4_ele_dmg_.pyro_dmg_, at('Zhongli'))).toBe(0)
  })

  it('Adeptal Melody: 2 Energy per party Normal/Charged/Plunging hit, once per 2 s, counted from the rotation', () => {
    const members: CharacterKey[] = ['Qingping', 'Xiangling']
    const sim = simulateRotation({
      rotation: parseRotation(
        'Xiangling E -> Qingping N3 N3 N3',
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Qingping: 'cryo', Xiangling: 'pyro' },
      constellations: {},
      gear: { Xiangling: { weapon: 'AdeptalMelody', refinement: 1 } },
      kits: { Qingping: kitModels.Qingping, Xiangling: kitModels.Xiangling },
      repeats: 1,
      keep: 'all',
    })
    const normals = sim.hits
      .filter((h) => h.characterKey === 'Qingping' && h.tag === 'normal')
      .map((h) => h.t)
    let ready = Number.NEGATIVE_INFINITY
    const expected = normals.filter((t) => t >= ready && (ready = t + 120))
    const triggers = weaponTriggersFromRotation(sim, members).Xiangling
    expect(triggers?.AdeptalMelody).toBe(expected.length)
  })
})
