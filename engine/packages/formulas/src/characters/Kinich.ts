import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  naught,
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

export const key = 'Kinich' satisfies CharacterKey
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
      skillParam_gen.auto[8], // mid-air (the last row)
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[a++], // x3
    stam: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    shotDmg: skillParam_gen.skill[s++],
    cannonDmg: skillParam_gen.skill[s++],
    // (the data lists the CD before the point limit)
    cd: skillParam_gen.skill[s++][0],
    pointLimit: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    laserDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    pointGain: skillParam_gen.passive1[0][0],
    cd: skillParam_gen.passive1[1][0],
  },
  passive2: {
    duration: skillParam_gen.passive2[0][0],
    dmgPerStack: skillParam_gen.passive2[1][0],
  },
  constellation1: {
    moveSPD_: skillParam_gen.constellation1[0],
    duration: skillParam_gen.constellation1[1],
    cannon_critDMG_: skillParam_gen.constellation1[2],
  },
  constellation2: {
    dendro_enemyRes_: skillParam_gen.constellation2[0],
    duration: skillParam_gen.constellation2[1],
    cannon_dmg_: skillParam_gen.constellation2[2],
  },
  constellation4: {
    energyRegen: skillParam_gen.constellation4[0],
    cd: skillParam_gen.constellation4[1],
    burst_dmg_: skillParam_gen.constellation4[2],
  },
  constellation6: {
    dmg: skillParam_gen.constellation6[0],
  },
} as const

export const a4StacksArr = range(1, 2)
export const [condA4StacksPath, condA4Stacks] = cond(key, 'a4Stacks')
const a4Stacks = lookup(
  condA4Stacks,
  objKeyMap(a4StacksArr, (stack) => constant(stack)),
  naught
)
export const a4Stacks_cannon_dmgInc = greaterEq(
  input.asc,
  4,
  prod(a4Stacks, percent(dm.passive2.dmgPerStack), input.total.atk)
)

export const c1Cannon_critDMG_ = infoMut(
  greaterEq(input.constellation, 1, dm.constellation1.cannon_critDMG_),
  { unit: '%' }
)

export const [condC2HitPath, condC2Hit] = cond(key, 'c2Hit')
export const c2Hit_dendro_enemyRes_ = greaterEq(
  input.constellation,
  2,
  equal(condC2Hit, 'on', -dm.constellation2.dendro_enemyRes_)
)

export const [condC2FirstHitPath, condC2FirstHit] = cond(key, 'c2FirstHit')
export const c2FirstHit_cannon_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    2,
    equal(condC2FirstHit, 'on', dm.constellation2.cannon_dmg_)
  ),
  { unit: '%' }
)

export const c4_burst_dmg_ = greaterEq(
  input.constellation,
  4,
  dm.constellation4.burst_dmg_
)

const cannonAddl = {
  premod: {
    skill_dmgInc: a4Stacks_cannon_dmgInc,
    skill_critDMG_: c1Cannon_critDMG_,
    skill_dmg_: c2FirstHit_cannon_dmg_,
  },
}
export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
  },
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    shotDmg: dmgNode('atk', dm.skill.shotDmg, 'skill'),
    cannonDmg: dmgNode('atk', dm.skill.cannonDmg, 'skill', cannonAddl),
  },
  burst: {
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
    laserDmg: dmgNode('atk', dm.burst.laserDmg, 'burst'),
  },
  passive2: {
    a4Stacks_cannon_dmgInc,
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(percent(dm.constellation6.dmg), input.total.atk),
        'skill',
        {
          hit: { ele: constant('dendro') },
          ...cannonAddl,
        }
      )
    ),
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    burst_dmg_: c4_burst_dmg_,
  },
  teamBuff: {
    premod: {
      dendro_enemyRes_: c2Hit_dendro_enemyRes_,
    },
  },
})
infoMut(dmgFormulas.charged.dmg, { multi: 3 })
