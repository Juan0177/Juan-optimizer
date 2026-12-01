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
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'Amber' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p1 = 0,
  p2 = 0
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
    aimed: skillParam_gen.auto[a++],
    aimedCharged: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    inheritedHp: skillParam_gen.skill[s++],
    dmg: skillParam_gen.skill[s++],
    unknown: skillParam_gen.skill[s++], // what is this??
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmgPerWave: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
    rainDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
  },
  passive1: {
    critRateInc: skillParam_gen.passive1[p1++][0],
    aoeInc: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    atkInc: skillParam_gen.passive2[p2++][0],
    duration: skillParam_gen.passive2[p2++][0],
  },
  constellation1: {
    secArrowDmg: skillParam_gen.constellation1[0],
  },
  constellation2: {
    manualDetionationDmg: skillParam_gen.constellation2[0],
  },
  constellation6: {
    moveSpdInc: skillParam_gen.constellation6[0],
    atkInc: skillParam_gen.constellation6[1],
    duration: skillParam_gen.constellation6[2],
  },
} as const

export const burst_critRate_ = greaterEq(
  input.asc,
  1,
  percent(dm.passive1.critRateInc)
)
export const [condA4Path, condA4] = cond(key, 'A4')
export const atk_ = greaterEq(
  input.asc,
  4,
  equal('on', condA4, percent(dm.passive2.atkInc))
)

export const [condC6Path, condC6] = cond(key, 'C6')
export const moveSPD_ = greaterEq(
  input.constellation,
  6,
  equal('on', condC6, percent(dm.constellation6.moveSpdInc))
)
export const teamAtk_ = greaterEq(
  input.constellation,
  6,
  equal('on', condC6, percent(dm.constellation6.atkInc))
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    aimedCharged: dmgNode('atk', dm.charged.aimedCharged, 'charged', {
      hit: { ele: constant('pyro') },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    inheritedHp: prod(
      subscript(input.total.skillIndex, dm.skill.inheritedHp),
      input.total.hp
    ),
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
  },
  burst: {
    rainDmg: dmgNode('atk', dm.burst.rainDmg, 'burst'),
    dmgPerWave: dmgNode('atk', dm.burst.dmgPerWave, 'burst'),
  },
  constellation1: {
    secondAimed: greaterEq(
      input.constellation,
      1,
      prod(
        percent(dm.constellation1.secArrowDmg),
        dmgNode('atk', dm.charged.aimed, 'charged')
      )
    ),
    secondAimedCharged: greaterEq(
      input.constellation,
      1,
      prod(
        dmgNode('atk', dm.charged.aimedCharged, 'charged', {
          hit: { ele: constant('pyro') },
        }),
        percent(dm.constellation1.secArrowDmg)
      )
    ),
  },
  constellation2: {
    manualDetonationDmg: greaterEq(
      input.constellation,
      2,
      dmgNode('atk', dm.skill.dmg, 'skill', {
        premod: { skill_dmg_: percent(dm.constellation2.manualDetionationDmg) },
      })
    ),
  },
}
export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
    atk_,
    burst_critRate_,
  },
  teamBuff: {
    premod: {
      moveSPD_,
      atk_: teamAtk_,
    },
  },
})
infoMut(dmgFormulas.skill.inheritedHp, { variant: 'heal' })
