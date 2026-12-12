import { range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  type Data,
  equal,
  equalStr,
  greaterEq,
  input,
  lookup,
  sum,
} from '@genshin-optimizer/gi/wr'
import { enemyHpUptime } from '../runShares'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'Diluc' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p1 = 0,
  p2 = 0,
  c2i = 0,
  c6i = 0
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
    firstHit: skillParam_gen.skill[s++],
    secondHit: skillParam_gen.skill[s++],
    thridHit: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    slashDmg: skillParam_gen.burst[b++],
    dotDmg: skillParam_gen.burst[b++],
    explosionDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    duration: skillParam_gen.burst[b++][0],
    cost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    stamReduction: skillParam_gen.passive1[p1++][0],
    duration: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    durationInc: skillParam_gen.passive2[p2++][0],
    pyroInc: skillParam_gen.passive2[p2++][0],
  },
  constellation1: {
    dmgInc: skillParam_gen.constellation1[0],
    hpThresh_: 0.5,
  },
  constellation2: {
    atkInc: skillParam_gen.constellation2[c2i++],
    atkSpdInc: skillParam_gen.constellation2[c2i++],
    duration: skillParam_gen.constellation2[c2i++],
    maxStack: skillParam_gen.constellation2[c2i++],
    cd: skillParam_gen.constellation2[c2i++],
  },
  constellation4: {
    dmgInc: skillParam_gen.constellation4[0],
  },
  constellation6: {
    duration: skillParam_gen.constellation6[c6i++],
    dmgInc: skillParam_gen.constellation6[c6i++],
    atkSpdInc: skillParam_gen.constellation6[c6i++],
  },
} as const

export const [condBurstPath, condBurst] = cond(key, 'Burst')
export const [condC1Path, condC1] = cond(key, 'DilucC1')
export const [condC2Path, condC2] = cond(key, 'DilucC2')
export const [condC6Path, condC6] = cond(key, 'DilucC6')

const nodeBurstInfusion = equalStr(condBurst, 'on', 'pyro')
export const nodeA4Bonus = greaterEq(
  input.asc,
  4,
  equal(condBurst, 'on', dm.passive2.pyroInc)
)

export const nodeC1Bonus = greaterEq(
  input.constellation,
  1,
  enemyHpUptime(condC1, 'on', dm.constellation1.dmgInc)
)
export const nodeC2AtkBonus = greaterEq(
  input.constellation,
  2,
  lookup(
    condC2,
    Object.fromEntries(
      range(1, dm.constellation2.maxStack).map((i) => [
        i,
        constant(dm.constellation2.atkInc * i),
      ])
    ),
    0,
    { path: 'atk_' }
  )
)
export const nodeC2SpdBonus = greaterEq(
  input.constellation,
  2,
  lookup(
    condC2,
    Object.fromEntries(
      range(1, dm.constellation2.maxStack).map((i) => [
        i,
        constant(dm.constellation2.atkSpdInc * i),
      ])
    ),
    0,
    { path: 'atkSPD_' }
  )
)
export const nodeC6DmgBonus = greaterEq(
  input.constellation,
  6,
  equal(condC6, 'on', dm.constellation6.dmgInc)
)
export const nodeC6SpdBonus = greaterEq(
  input.constellation,
  6,
  equal(condC6, 'on', dm.constellation6.atkSpdInc),
  { path: 'atkSPD_' }
)

const skillAdditional: Data = {
  premod: { skill_dmg_: constant(dm.constellation4.dmgInc) },
  hit: { ele: constant('pyro') },
}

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
    firstHit: dmgNode('atk', dm.skill.firstHit, 'skill'),
    secondHit: dmgNode('atk', dm.skill.secondHit, 'skill'),
    thirdHit: dmgNode('atk', dm.skill.thridHit, 'skill'),
  },
  burst: {
    slashDmg: dmgNode('atk', dm.burst.slashDmg, 'burst'),
    dotDmg: dmgNode('atk', dm.burst.dotDmg, 'burst'),
    explosionDmg: dmgNode('atk', dm.burst.explosionDmg, 'burst'),
  },
  constellation4: {
    secondHitBoost: greaterEq(
      input.constellation,
      4,
      dmgNode('atk', dm.skill.secondHit, 'skill', skillAdditional)
    ),
    thirdHitBoost: greaterEq(
      input.constellation,
      4,
      dmgNode('atk', dm.skill.thridHit, 'skill', skillAdditional)
    ),
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC3,
    burstBoost: nodeC5,
    pyro_dmg_: nodeA4Bonus,
    atk_: nodeC2AtkBonus,
    atkSPD_: sum(nodeC6SpdBonus, nodeC2SpdBonus),
    all_dmg_: nodeC1Bonus,
    normal_dmg_: nodeC6DmgBonus,
  },
  infusion: {
    // CAUTION: Technically, this infusion is overridable,
    // but it should also be higher prio than `team` because
    // it refreshes faster than auras. So we put it here instead.
    nonOverridableSelf: nodeBurstInfusion,
  },
})
