import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  percent,
  prod,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Collei' satisfies CharacterKey
const elementKey = 'dendro' satisfies ElementKey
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
    dmg: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    explosionDmg: skillParam_gen.burst[b++],
    leapDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    unknown: skillParam_gen.passive1[p1++][0],
    sproutDmg: skillParam_gen.passive1[p1++][0],
    duration: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    durationInc: skillParam_gen.passive2[p2++][0],
    maxExtension: skillParam_gen.passive2[p2++][0],
  },
  constellation1: {
    enerRech_: skillParam_gen.constellation1[0],
  },
  constellation2: {
    duration: skillParam_gen.constellation2[0],
    sproutDmg: skillParam_gen.constellation2[1],
    durationInc: skillParam_gen.constellation2[2],
  },
  constellation4: {
    eleMas: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
  },
  constellation6: {
    anbarDmg: skillParam_gen.constellation6[0],
  },
} as const

export const [condAfterBurstPath, condAfterBurst] = cond(key, 'afterBurst')
export const c4AfterBurst_eleMasDisp = infoMut(
  greaterEq(
    input.constellation,
    4,
    equal(condAfterBurst, 'on', dm.constellation4.eleMas)
  ),
  { path: 'eleMas' }
)
const c4AfterBurst_eleMas = unequal(
  target.charKey,
  key,
  c4AfterBurst_eleMasDisp
)
export const [condC1OffFieldPath, condC1OffField] = cond(key, 'offField')
export const c1_enerRech_ = greaterEq(
  input.constellation,
  1,
  equal(condC1OffField, 'on', dm.constellation1.enerRech_)
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    aimedCharged: dmgNode('atk', dm.charged.aimedCharged, 'charged', {
      hit: { ele: constant(elementKey) },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
  },
  burst: {
    explosionDmg: dmgNode('atk', dm.burst.explosionDmg, 'burst'),
    leapDmg: dmgNode('atk', dm.burst.leapDmg, 'burst'),
  },
  passive1: {
    dmg: greaterEq(
      input.asc,
      1,
      customDmgNode(
        prod(percent(dm.passive1.sproutDmg), input.total.atk),
        'skill',
        { hit: { ele: constant(elementKey) } }
      )
    ),
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(percent(dm.constellation6.anbarDmg), input.total.atk),
        'elemental',
        { hit: { ele: constant(elementKey) } }
      )
    ), // This is possibly burst damage
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC5,
    skillBoost: skillC3,
    enerRech_: c1_enerRech_,
  },
  teamBuff: {
    premod: {
      eleMas: c4AfterBurst_eleMas,
    },
  },
})
