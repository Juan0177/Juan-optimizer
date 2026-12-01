import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  input,
  percent,
  prod,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Lisa' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p2 = 0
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
    dmg: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    stack0: skillParam_gen.skill[s++],
    stack1: skillParam_gen.skill[s++],
    stack2: skillParam_gen.skill[s++],
    stack3: skillParam_gen.skill[s++],
    holdCD: skillParam_gen.skill[s++][0],
    press: skillParam_gen.skill[s++],
    pressCD: skillParam_gen.skill[s++][0],
  },
  burst: {
    summon: 0.1, //not in skillParam
    tick: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    cost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    unknown: skillParam_gen.passive1[0][0], // I have no idea what this is
  },
  passive2: {
    defShred: skillParam_gen.passive2[p2++][0],
    duration: skillParam_gen.passive2[p2++][0],
  },
} as const

export const [condA4Path, condA4] = cond(key, 'LisaA4')
export const [condC2Path, condC2] = cond(key, 'LisaC2')

export const nodeA4DefShred = greaterEq(
  input.asc,
  4,
  equal(condA4, 'on', dm.passive2.defShred)
)
export const nodeC2DefIncrease = greaterEq(
  input.constellation,
  2,
  equal(condC2, 'on', constant(0.25))
) // Doesn't exist in skillParam_gen

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    stack0: dmgNode('atk', dm.skill.stack0, 'skill'),
    stack1: dmgNode('atk', dm.skill.stack1, 'skill'),
    stack2: dmgNode('atk', dm.skill.stack2, 'skill'),
    stack3: dmgNode('atk', dm.skill.stack3, 'skill'),
    press: dmgNode('atk', dm.skill.press, 'skill'),
  },
  burst: {
    summon: customDmgNode(
      prod(percent(dm.burst.summon), input.total.atk),
      'burst'
    ),
    tick: dmgNode('atk', dm.burst.tick, 'burst'),
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: nodeC3,
    skillBoost: nodeC5,
    def_: nodeC2DefIncrease,
  },
  teamBuff: {
    premod: {
      enemyDefRed_: nodeA4DefShred,
    },
  },
})
