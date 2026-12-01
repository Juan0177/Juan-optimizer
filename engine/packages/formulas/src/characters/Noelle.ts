import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  input,
  percent,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
  shieldElement,
  shieldNode,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'Noelle' satisfies CharacterKey
const elementKey = 'geo' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p1 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
    ],
  },
  charged: {
    spinningDmg: skillParam_gen.auto[a++],
    finalDmg: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
    duration: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    shieldDef: skillParam_gen.skill[s++],
    healDef: skillParam_gen.skill[s++],
    healChance: skillParam_gen.skill[s++],
    shieldDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
    skillDmg: skillParam_gen.skill[s++],
    shieldFlat: skillParam_gen.skill[s++],
    healFlat: skillParam_gen.skill[s++],
  },
  burst: {
    burstDmg: skillParam_gen.burst[b++],
    skillDmg: skillParam_gen.burst[b++],
    defToAtk: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    // Devotion Shield
    hpThreshold: skillParam_gen.passive1[p1++][0],
    shield: skillParam_gen.passive1[p1++][0],
    duration: skillParam_gen.passive1[p1++][0],
    cooldown: skillParam_gen.passive1[p1++][0],
  },
  constellation1: {
    healingChance: skillParam_gen.constellation1[0],
  },
  constellation2: {
    chargeStamina: skillParam_gen.constellation2[0],
    chargeDmg_: skillParam_gen.constellation2[1],
  },
  constellation4: {
    skillDmg: skillParam_gen.constellation4[0],
  },
  constellation6: {
    burstAtkBonus: skillParam_gen.constellation6[0],
  },
} as const

export const [condBurstPath, condBurst] = cond(key, 'SweepingTime')
const nodeBurstInfusion = equalStr(condBurst, 'on', 'geo')
export const nodeBurstAtk = equal(
  'on',
  condBurst,
  prod(
    input.total.def,
    sum(
      subscript(input.total.burstIndex, dm.burst.defToAtk, { unit: '%' }),
      greaterEq(
        input.constellation,
        6,
        percent(dm.constellation6.burstAtkBonus)
      )
    )
  )
)

export const nodeC2ChargeDMG = greaterEq(
  input.constellation,
  2,
  percent(dm.constellation2.chargeDmg_)
)
export const nodeC2ChargeDec = greaterEq(
  input.constellation,
  2,
  percent(-dm.constellation2.chargeStamina)
)
export const nodeC4dmg = greaterEq(
  input.constellation,
  4,
  customDmgNode(
    prod(input.total.atk, percent(dm.constellation4.skillDmg)),
    'elemental',
    { hit: { ele: constant(elementKey) } }
  )
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    spinningDmg: dmgNode('atk', dm.charged.spinningDmg, 'charged'),
    finalDmg: dmgNode('atk', dm.charged.finalDmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('def', dm.skill.skillDmg, 'skill'),
    shield: shieldElement(
      'geo',
      shieldNodeTalent('def', dm.skill.shieldDef, dm.skill.shieldFlat, 'skill')
    ),
    heal: healNodeTalent('def', dm.skill.healDef, dm.skill.healFlat, 'skill'),
  },
  burst: {
    defConv: nodeBurstAtk,
    burstDmg: dmgNode('atk', dm.burst.burstDmg, 'burst'),
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
  },
  passive1: {
    devotionShield: greaterEq(
      input.asc,
      1,
      shieldElement('geo', shieldNode('def', percent(dm.passive1.shield), 0))
    ),
  },
  constellation4: {
    dmg: nodeC4dmg,
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC3,
    burstBoost: nodeC5,
    charged_dmg_: nodeC2ChargeDMG,
    atk: nodeBurstAtk,
    staminaChargedDec_: nodeC2ChargeDec,
  },
  infusion: {
    nonOverridableSelf: nodeBurstInfusion,
  },
})
