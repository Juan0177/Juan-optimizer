import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  input,
  lookup,
  type NumNode,
  naught,
  percent,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  splitScaleDmgNode,
} from './dataUtil'

export const key = 'Sethos' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]
const ele = allStats.char.data[key].ele!

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2.1
      skillParam_gen.auto[a++], // 2.2
      skillParam_gen.auto[a++], // 3
    ],
  },
  charged: {
    aimed: skillParam_gen.auto[a++],
    fullyAimed: skillParam_gen.auto[a++],
    shadowAtk: skillParam_gen.auto[a++],
    shadowEm: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    dmg: skillParam_gen.skill[s++],
    energyRegen: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dusk_dmgInc: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    maxEnergyConsume: skillParam_gen.passive1[0][0],
    level1ConsumeRatio: skillParam_gen.passive1[1][0],
  },
  passive2: {
    cd: skillParam_gen.passive2[0][0],
    dmg: skillParam_gen.passive2[1][0],
    duration: skillParam_gen.passive2[2][0],
    maxShots: skillParam_gen.passive2[3][0],
  },
  constellation1: {
    shadow_crit_rate_: skillParam_gen.constellation1[0],
  },
  constellation2: {
    electro_dmg_: skillParam_gen.constellation2[0],
    maxStacks: skillParam_gen.constellation2[1],
    duration: skillParam_gen.constellation2[2],
  },
  constellation4: {
    teamEleMas: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
  },
  constellation6: {
    cd: skillParam_gen.constellation6[0],
  },
} as const

const burst_dusk_dmgInc = prod(
  subscript(input.total.burstIndex, dm.burst.dusk_dmgInc, { unit: '%' }),
  input.total.eleMas
)

export const [condA4SandshadePath, condA4Sandshade] = cond(key, 'a4Sandshade')
export const a4Sandshade_shadow_dmgInc = greaterEq(
  input.asc,
  4,
  equal(
    condA4Sandshade,
    'on',
    prod(percent(dm.passive2.dmg), input.total.eleMas)
  )
)

const c1_shadow_critRate_ = greaterEq(
  input.constellation,
  1,
  dm.constellation1.shadow_crit_rate_
)

export const c2StacksArr = range(1, dm.constellation2.maxStacks)
export const [condC2StacksPath, condC2Stacks] = cond(key, 'c2Stacks')
const c2Stacks = lookup(
  condC2Stacks,
  objKeyMap(c2StacksArr, (stack) => constant(stack)),
  naught
)
export const c2Stacks_electro_dmg_ = greaterEq(
  input.constellation,
  2,
  prod(dm.constellation2.electro_dmg_, c2Stacks)
)

export const [condC4StrikePath, condC4Strike] = cond(key, 'c4Strike')
export const c4Strike_eleMas = greaterEq(
  input.constellation,
  4,
  equal(condC4Strike, 'on', dm.constellation4.teamEleMas)
)

const electroHit = { hit: { ele: constant(ele) } }
export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    fullyAimed: dmgNode('atk', dm.charged.fullyAimed, 'charged', electroHit),
    shadow: splitScaleDmgNode(
      ['atk', 'eleMas'],
      [dm.charged.shadowAtk, dm.charged.shadowEm],
      'charged',
      {
        premod: {
          charged_dmgInc: a4Sandshade_shadow_dmgInc,
          charged_critRate_: c1_shadow_critRate_,
        },
        ...electroHit,
      }
    ),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
  },
  burst: {
    dusk_dmgInc: burst_dusk_dmgInc,
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [
        `dusk_${i}`,
        dmgNode('atk', arr, 'charged', {
          premod: {
            charged_dmgInc: burst_dusk_dmgInc,
          },
          ...electroHit,
        }),
      ])
    ),
  } as { dusk_dmgInc: NumNode; [k: string]: NumNode },
}
export const autoC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC5,
    autoBoost: autoC3,
    electro_dmg_: c2Stacks_electro_dmg_,
  },
  teamBuff: {
    premod: {
      eleMas: c4Strike_eleMas,
    },
  },
})
