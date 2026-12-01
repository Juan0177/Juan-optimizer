import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  min,
  percent,
  prod,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'Rosaria' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p1 = 0,
  p2 = 0,
  c1i = 0,
  c6i = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3x2
      skillParam_gen.auto[a++], // 4
      skillParam_gen.auto[a++], // 5.1
      skillParam_gen.auto[a++], // 5.2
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
    hit1: skillParam_gen.skill[s++],
    hit2: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    hit1: skillParam_gen.burst[b++],
    hit2: skillParam_gen.burst[b++],
    dotDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    cost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    crInc: skillParam_gen.passive1[p1++][0],
    duration: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    crBonus: skillParam_gen.passive2[p2++][0],
    duration: skillParam_gen.passive2[p2++][0],
    maxBonus: skillParam_gen.passive2[p2++][0],
  },
  constellation1: {
    atkSpdInc: skillParam_gen.constellation1[c1i++],
    dmgInc: skillParam_gen.constellation1[c1i++],
    duration: skillParam_gen.constellation1[c1i++],
  },
  constellation6: {
    physShred: skillParam_gen.constellation6[c6i++],
    duration: skillParam_gen.constellation6[c6i++],
  },
} as const

export const [condA1Path, condA1] = cond(key, 'RosariaA1')
export const [condA4Path, condA4] = cond(key, 'RosariaA4')
export const [condC1Path, condC1] = cond(key, 'RosariaC1')
export const [condC6Path, condC6] = cond(key, 'DilucC6')

export const nodeA1CritInc = greaterEq(
  input.asc,
  1,
  equal(condA1, 'on', dm.passive1.crInc)
)
const nodeA4OptTarget = infoMut(
  greaterEq(
    input.asc,
    4,
    min(
      prod(percent(dm.passive2.crBonus), input.premod.critRate_),
      percent(dm.passive2.maxBonus)
    )
  ),
  { path: 'critRate_', isTeamBuff: true }
)
export const nodeA4CritBonusDisp = infoMut(
  equal(condA4, 'on', nodeA4OptTarget),
  { path: 'critRate_', isTeamBuff: true }
)
const nodeA4CritBonus = unequal(target.charKey, key, nodeA4CritBonusDisp)

export const nodeC1AtkSpd = greaterEq(
  input.constellation,
  1,
  equal(condC1, 'on', dm.constellation1.atkSpdInc)
)
export const nodeC1NormalInc = greaterEq(
  input.constellation,
  1,
  equal(condC1, 'on', dm.constellation1.dmgInc)
)
export const nodeC6PhysShred = greaterEq(
  input.constellation,
  6,
  equal(condC6, 'on', -dm.constellation6.physShred)
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    hit1: dmgNode('atk', dm.skill.hit1, 'skill'),
    hit2: dmgNode('atk', dm.skill.hit2, 'skill'),
  },
  burst: {
    hit1: dmgNode('atk', dm.burst.hit1, 'burst'),
    hit2: dmgNode('atk', dm.burst.hit2, 'burst'),
    dotDmg: dmgNode('atk', dm.burst.dotDmg, 'burst'),
  },
  passive1: { critRate: nodeA1CritInc },
  passive2: {
    nodeA4OptTarget,
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC3,
    burstBoost: nodeC5,
    critRate_: nodeA1CritInc,
    atkSPD_: nodeC1AtkSpd,
    normal_dmg_: nodeC1NormalInc,
  },
  teamBuff: {
    premod: {
      physical_enemyRes_: nodeC6PhysShred,
    },
    total: {
      critRate_: nodeA4CritBonus,
    },
  },
})
