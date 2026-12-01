import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  naught,
  percent,
  prod,
  sum,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Ororon' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]
const ele = allStats.char.data[key].ele!

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
    ],
  },
  charged: {
    aimed: skillParam_gen.auto[a++],
    fullyAimed: skillParam_gen.auto[a++],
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
    activationDmg: skillParam_gen.burst[b++],
    soundwaveDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    nsPoint: skillParam_gen.passive1[0][0],
    dmg: skillParam_gen.passive1[1][0],
    ten: skillParam_gen.passive1[2][0],
    blessingDuration: skillParam_gen.passive1[3][0],
  },
  passive2: {
    duration: skillParam_gen.passive2[0][0],
    energyRegen: skillParam_gen.passive2[1][0],
    selfEnergyRegen: skillParam_gen.passive2[2][0],
    cd: skillParam_gen.passive2[3][0],
    triggerQuota: skillParam_gen.passive2[4][0],
  },
  constellation1: {
    dmg_: skillParam_gen.constellation1[0],
    duration: skillParam_gen.constellation1[1],
  },
  constellation2: {
    electro_dmg_base: skillParam_gen.constellation2[0],
    electro_dmg_arr: [
      // Offset by 1 because of how the buff is coded in GO
      skillParam_gen.constellation2[0],
      skillParam_gen.constellation2[1],
      skillParam_gen.constellation2[2],
      skillParam_gen.constellation2[3],
    ],
    duration: skillParam_gen.constellation2[5],
  },
  constellation6: {
    atk_: skillParam_gen.constellation6[0],
    duration: skillParam_gen.constellation6[1],
    stacks: skillParam_gen.constellation6[2],
    dmg: skillParam_gen.constellation6[3],
  },
} as const

export const [condC1AfterSkillHitPath, condC1AfterSkillHit] = cond(
  key,
  'c1AfterSkillHit'
)
export const c1AfterSkillHit_hypersense_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    1,
    greaterEq(
      input.asc,
      1,
      equal(condC1AfterSkillHit, 'on', dm.constellation1.dmg_)
    )
  ),
  { unit: '%' }
)

export const [condC2SupersensePath, condC2Supersense] = cond(
  key,
  'c2Supersense'
)
export const c2Supersense_electro_dmg_ = greaterEq(
  input.constellation,
  2,
  equal(condC2Supersense, 'on', dm.constellation2.electro_dmg_base),
  { path: 'electro_dmg_' }
)

export const c2BurstHitArr = range(1, dm.constellation2.electro_dmg_arr.length)
export const [condC2BurstHitStackPath, condC2BurstHitStack] = cond(
  key,
  'c2BurstHitStack'
)
export const c2BurstHitStack_electro_dmg_ = greaterEq(
  input.constellation,
  2,
  equal(
    condC2Supersense,
    'on',
    lookup(
      condC2BurstHitStack,
      objKeyMap(c2BurstHitArr, (stack) =>
        percent(dm.constellation2.electro_dmg_arr[stack - 1])
      ),
      naught
    )
  ),
  { path: 'electro_dmg_' }
)

export const c6StacksArr = range(1, dm.constellation6.stacks)
export const [condC6StacksPath, condC6Stacks] = cond(key, 'c6Stacks')
export const c6Stacks_atk_disp = greaterEq(
  input.constellation,
  6,
  lookup(
    condC6Stacks,
    objKeyMap(c6StacksArr, (stack) =>
      prod(percent(dm.constellation6.atk_), stack)
    ),
    naught
  ),
  { path: 'atk_', isTeamBuff: true }
)
const c6Stacks_atk_ = equal(
  input.activeCharKey,
  target.charKey,
  c6Stacks_atk_disp
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    fullyAimed: dmgNode('atk', dm.charged.fullyAimed, 'charged', hitEle[ele]),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
  },
  burst: {
    activationDmg: dmgNode('atk', dm.burst.activationDmg, 'burst'),
    soundwaveDmg: dmgNode('atk', dm.burst.soundwaveDmg, 'burst'),
  },
  passive1: {
    dmg: greaterEq(
      input.asc,
      1,
      customDmgNode(
        prod(percent(dm.passive1.dmg), input.total.atk),
        'elemental',
        {
          ...hitEle[ele],
          premod: { all_dmg_: c1AfterSkillHit_hypersense_dmg_ },
        }
      )
    ),
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(
          percent(dm.passive1.dmg),
          input.total.atk,
          percent(dm.constellation6.dmg)
        ),
        'elemental',
        {
          ...hitEle[ele],
          premod: { all_dmg_: c1AfterSkillHit_hypersense_dmg_ },
        }
      )
    ),
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
    electro_dmg_: sum(c2Supersense_electro_dmg_, c2BurstHitStack_electro_dmg_),
  },
  teamBuff: {
    premod: {
      atk_: c6Stacks_atk_,
    },
  },
})
