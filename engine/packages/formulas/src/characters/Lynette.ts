import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  input,
  percent,
  prod,
  subscript,
  tally,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  healNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Lynette' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3.1
      skillParam_gen.auto[a++], // 3.2
      skillParam_gen.auto[a++], // 4
    ],
  },
  charged: {
    dmg1: skillParam_gen.auto[a++],
    dmg2: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    thrustDmg: skillParam_gen.skill[s++],
    thrustDmgAgain: skillParam_gen.skill[s++],
    bladeDmg: skillParam_gen.skill[s++],
    hpRegen: skillParam_gen.skill[s++][0],
    hpCost: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
    bladeInterval: skillParam_gen.skill[s++][0],
    holdMaxDuration: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    boxDmg: skillParam_gen.burst[b++],
    shotDmg: skillParam_gen.burst[b++],
    boxDuration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    duration: skillParam_gen.passive1[0][0],
    atk_: [
      0,
      skillParam_gen.passive1[1][0],
      skillParam_gen.passive1[2][0],
      skillParam_gen.passive1[3][0],
      skillParam_gen.passive1[4][0],
    ],
  },
  passive2: {
    burst_dmg_: skillParam_gen.passive2[0][0],
  },
  constellation6: {
    anemo_dmg_: skillParam_gen.constellation6[0],
    duration: skillParam_gen.constellation6[1],
  },
} as const

export const [condBurstAbsorbPath, condBurstAbsorb] = cond(key, 'burstAbsorb')

export const [condA1AfterBurstPath, condA1AfterBurst] = cond(
  key,
  'a1AfterBurst'
)
export const a1AfterBurst_atk_ = greaterEq(
  input.asc,
  1,
  equal(condA1AfterBurst, 'on', subscript(tally.ele, [...dm.passive1.atk_]))
)

export const a4BurstAbsorb_burst_dmg_ = greaterEq(
  input.asc,
  4,
  unequal(condBurstAbsorb, undefined, dm.passive2.burst_dmg_)
)

export const [condC6AfterThrustPath, condC6AfterThrust] = cond(
  key,
  'c6AfterThrust'
)
const c6AfterThrust_infusion = greaterEqStr(
  input.constellation,
  6,
  equalStr(condC6AfterThrust, 'on', 'anemo')
)
export const c6AfterThrust_anemo_dmg_ = greaterEq(
  input.constellation,
  6,
  equal(condC6AfterThrust, 'on', dm.constellation6.anemo_dmg_)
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
    thrustDmg: dmgNode('atk', dm.skill.thrustDmg, 'skill'),
    bladeDmg: dmgNode('atk', dm.skill.bladeDmg, 'skill', {
      hit: { reaction: constant('') },
    }),
    hpRegen: healNode('hp', percent(dm.skill.hpRegen), 0),
    hpCost: prod(percent(dm.skill.hpCost), input.total.hp),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
    boxDmg: dmgNode('atk', dm.burst.boxDmg, 'burst'),
    shotDmg: unequal(
      condBurstAbsorb,
      undefined,
      dmgNode('atk', dm.burst.shotDmg, 'burst', {
        hit: { ele: condBurstAbsorb },
      })
    ),
  },
}
export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  teamBuff: {
    premod: {
      atk_: a1AfterBurst_atk_,
    },
  },
  premod: {
    skillBoost: skillC5,
    burstBoost: burstC3,
    burst_dmg_: a4BurstAbsorb_burst_dmg_,
    anemo_dmg_: c6AfterThrust_anemo_dmg_,
  },
  infusion: {
    overridableSelf: c6AfterThrust_infusion,
  },
})
