import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  infoMut,
  input,
  lookup,
  percent,
  prod,
  subscript,
  sum,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Bennett' satisfies CharacterKey
const elementKey = 'pyro' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
      skillParam_gen.auto[a++], // 4
      skillParam_gen.auto[a++], // 5
    ],
  },
  charged: {
    dmg1: skillParam_gen.auto[a++], // 1
    dmg2: skillParam_gen.auto[a++], // 2
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    press: skillParam_gen.skill[s++],
    hold1_1: skillParam_gen.skill[s++],
    hold1_2: skillParam_gen.skill[s++],
    hold2_1: skillParam_gen.skill[s++],
    hold2_2: skillParam_gen.skill[s++],
    explosion: skillParam_gen.skill[s++],
    cd_press: skillParam_gen.skill[s++][0],
    cd_hold1: skillParam_gen.skill[s++][0],
    cd_hold2: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    regen_: skillParam_gen.burst[b++],
    regenFlat: skillParam_gen.burst[b++],
    atkBonus: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    cd_red: 0.2, // Not in the dm for some reason
  },
  passive2: {
    cd_red: 0.5, // Not in the dm for some reason
  },
  constellation1: {
    atk_inc: skillParam_gen.constellation1[0],
  },
  constellation2: {
    hp_thresh: skillParam_gen.constellation2[0],
    er_inc: skillParam_gen.constellation2[1],
  },
  constellation4: {
    dmg: skillParam_gen.constellation4[0],
  },
  constellation6: {
    pyro_dmg: skillParam_gen.constellation6[0],
  },
} as const

const burstAtkRatio = subscript(input.total.burstIndex, dm.burst.atkBonus, {
  unit: '%',
})
const c1AtkRatio = greaterEq(
  input.constellation,
  1,
  percent(dm.constellation1.atk_inc)
)
const burstAddlAtk = prod(sum(burstAtkRatio, c1AtkRatio), input.base.atk)
export const [condInAreaPath, condInArea] = cond(key, 'activeInArea')
const [, condTimeline] = cond(key, 'timeline')
const [, condFieldRecipient] = cond(key, 'fieldRecipient')
// (in the rotation's timeline the field gives its buffs to the member on the field at each tick)
export const activeInArea = sum(
  equal(
    condTimeline,
    'on',
    equal(
      condFieldRecipient,
      'on',
      equal(input.activeCharKey, target.charKey, 1)
    )
  ),
  unequal(
    condTimeline,
    'on',
    equal(
      'activeInArea',
      condInArea,
      equal(input.activeCharKey, target.charKey, 1)
    )
  )
)
export const activeInAreaAtkDisp = infoMut(burstAddlAtk, { ...{ path: 'atk' } })
const activeInAreaAtk = equal(activeInArea, 1, activeInAreaAtkDisp)

const c6AndCorrectWep = greaterEq(
  input.constellation,
  6,
  lookup(
    target.weaponType,
    { sword: constant(1), claymore: constant(1), polearm: constant(1) },
    constant(0)
  )
)
const activeInAreaC6PyroDmg = equal(
  activeInArea,
  1,
  greaterEq(input.constellation, 6, dm.constellation6.pyro_dmg)
)
const activeInAreaC6Infusion = equalStr(
  c6AndCorrectWep,
  1,
  equalStr(activeInArea, 1, elementKey)
)

export const [condUnderHPPath, condUnderHP] = cond(key, 'underHP')
export const underHP = greaterEq(
  input.constellation,
  2,
  equal('underHP', condUnderHP, dm.constellation2.er_inc)
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg1: dmgNode('atk', dm.charged.dmg1, 'charged'),
    dmg2: dmgNode('atk', dm.charged.dmg2, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    press: dmgNode('atk', dm.skill.press, 'skill'),
    hold1_1: dmgNode('atk', dm.skill.hold1_1, 'skill'),
    hold1_2: dmgNode('atk', dm.skill.hold1_2, 'skill'),
    hold2_1: dmgNode('atk', dm.skill.hold2_1, 'skill'),
    hold2_2: dmgNode('atk', dm.skill.hold2_2, 'skill'),
    explosion: dmgNode('atk', dm.skill.explosion, 'skill'),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
    regen: healNodeTalent('hp', dm.burst.regen_, dm.burst.regenFlat, 'burst'),
    atkInc: activeInAreaAtk,
  },
  constellation4: {
    dmg: greaterEq(
      input.constellation,
      4,
      prod(dmgNode('atk', dm.skill.hold1_2, 'skill'), dm.constellation4.dmg)
    ),
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  teamBuff: {
    premod: {
      pyro_dmg_: activeInAreaC6PyroDmg,
    },
    total: {
      // Not 100% sure if this should be in premod or total
      atk: activeInAreaAtk,
    },
    infusion: {
      team: activeInAreaC6Infusion,
      teamPyro: activeInAreaC6Infusion,
    },
  },
  premod: {
    skillBoost: nodeC3,
    burstBoost: nodeC5,
    enerRech_: underHP,
  },
})
