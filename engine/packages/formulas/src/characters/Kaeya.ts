import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import { equal, greaterEq, input, percent } from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  healNode,
  plungingDmgNodes,
  shieldElement,
  shieldNode,
} from './dataUtil'

export const key = 'Kaeya' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
    ],
  },
  charged: {
    dmg1: skillParam_gen.auto[a++],
    dmg2: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    dmg: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    duration: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive2: {
    healAtk_: 0.15,
  },
  constellation1: {
    critRate_: 0.15,
  },
  constellation4: {
    shieldHp_: 0.3,
    duration: 20,
    cooldown: 60,
  },
} as const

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
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
  },
  passive1: {
    heal: greaterEq(
      input.asc,
      1,
      healNode('atk', percent(dm.passive2.healAtk_), 0)
    ),
  },
  constellation4: {
    shield: greaterEq(
      input.constellation,
      4,
      shieldNode('hp', percent(dm.constellation4.shieldHp_), 0)
    ),
    cryoShield: greaterEq(
      input.constellation,
      4,
      shieldElement(
        'cryo',
        shieldNode('hp', percent(dm.constellation4.shieldHp_), 0)
      )
    ),
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

//Conditional C1: Oppo affected by Cryo
export const [condC1Path, condC1Cryo] = cond(key, 'CryoC1')
export const nodeC1NormalCritRate = greaterEq(
  input.constellation,
  1,
  equal(condC1Cryo, 'on', dm.constellation1.critRate_)
)
export const nodeC1ChargeCritRate = greaterEq(
  input.constellation,
  1,
  equal(condC1Cryo, 'on', dm.constellation1.critRate_)
)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC3,
    burstBoost: nodeC5,
    normal_critRate_: nodeC1NormalCritRate,
    charged_critRate_: nodeC1ChargeCritRate,
  },
})
