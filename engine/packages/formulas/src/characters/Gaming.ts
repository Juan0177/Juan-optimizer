import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  percent,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Gaming' satisfies CharacterKey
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
    ],
  },
  charged: {
    cyclicDmg: skillParam_gen.auto[a++],
    finalDmg: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
    duration: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    cloudstriderDmg: skillParam_gen.skill[s++],
    hpCost: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    smashDmg: skillParam_gen.burst[b++],
    heal: skillParam_gen.burst[b++][0],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    duration: skillParam_gen.passive1[0][0],
    heal: skillParam_gen.passive1[1][0],
  },
  passive2: {
    threshold: skillParam_gen.passive2[0][0],
    heal_: skillParam_gen.passive2[1][0],
    cloudstrider_dmg_: skillParam_gen.passive2[2][0],
  },
  constellation1: {
    heal: skillParam_gen.constellation1[0],
  },
  constellation2: {
    atk_: skillParam_gen.constellation2[0],
    duration: skillParam_gen.constellation2[1],
  },
  constellation4: {
    energyRegen: skillParam_gen.constellation4[0],
  },
  constellation6: {
    skill_critRate_: skillParam_gen.constellation6[0],
    skill_critDMG_: skillParam_gen.constellation6[1],
  },
} as const

export const [condA4HpStatePath, condA4HpState] = cond(key, 'a4HpState')
export const a4HpState_incHeal_ = greaterEq(
  input.asc,
  4,
  equal(condA4HpState, 'below', dm.passive2.heal_)
)
export const a4HpState_cloudstrider_dmg_ = infoMut(
  greaterEq(
    input.asc,
    4,
    equal(condA4HpState, 'above', dm.passive2.cloudstrider_dmg_)
  ),
  { unit: '%' }
)

export const [condC2OverhealPath, condC2Overheal] = cond(key, 'c2Overheal')
export const c2Overheal_atk_ = greaterEq(
  input.constellation,
  2,
  equal(condC2Overheal, 'on', dm.constellation2.atk_)
)

export const c6_cloudstrider_critRate_ = infoMut(
  greaterEq(input.constellation, 6, dm.constellation6.skill_critRate_),
  { unit: '%' }
)
export const c6_cloudstrider_critDMG_ = infoMut(
  greaterEq(input.constellation, 6, dm.constellation6.skill_critDMG_),
  { unit: '%' }
)

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
  },
  charged: {
    cyclicDmg: dmgNode('atk', dm.charged.cyclicDmg, 'charged'),
    finalDmg: dmgNode('atk', dm.charged.finalDmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    cloudstriderDmg: customDmgNode(
      prod(
        subscript(input.total.skillIndex, dm.skill.cloudstriderDmg, {
          unit: '%',
        }),
        input.total.atk
      ),
      'plunging_impact',
      {
        hit: { ele: constant('pyro') },
        premod: {
          plunging_dmg_: a4HpState_cloudstrider_dmg_,
          plunging_critRate_: c6_cloudstrider_critRate_,
          plunging_critDMG_: c6_cloudstrider_critDMG_,
        },
      }
    ),
  },
  burst: {
    smashDmg: dmgNode('atk', dm.burst.smashDmg, 'burst'),
    heal: healNode('hp', percent(dm.burst.heal), 0),
  },
  passive1: {
    heal: greaterEq(input.asc, 1, healNode('hp', percent(dm.passive1.heal), 0)),
  },
  constellation1: {
    heal: greaterEq(
      input.constellation,
      1,
      healNode('hp', percent(dm.constellation1.heal), 0)
    ),
  },
}

export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    incHeal_: a4HpState_incHeal_,
    atk_: c2Overheal_atk_,
  },
})
