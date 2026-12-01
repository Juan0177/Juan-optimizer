import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  input,
  lookup,
  naught,
  percent,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Kaveh' satisfies CharacterKey
const elementKey = 'dendro' satisfies ElementKey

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
    spin: skillParam_gen.auto[a++],
    final: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
    duration: skillParam_gen.auto[a++][0],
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
    duration: skillParam_gen.burst[b++][0],
    bloom_dmg_: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    cd: skillParam_gen.passive1[0][0],
    heal_eleMas: skillParam_gen.passive1[1][0],
  },
  passive2: {
    maxStacks: skillParam_gen.passive2[0][0],
    eleMas: skillParam_gen.passive2[1][0],
  },
  c1: {
    duration: skillParam_gen.constellation1[0],
    dendro_res_: skillParam_gen.constellation1[1],
    incHeal_: skillParam_gen.constellation1[2],
  },
  c2: {
    atkSPD_: skillParam_gen.constellation2[0],
  },
  c4: {
    bloom_dmg_: skillParam_gen.constellation4[0],
  },
  c6: {
    dmg_: skillParam_gen.constellation6[0],
    cd: skillParam_gen.constellation6[1],
  },
} as const

export const [condAfterBurstPath, condAfterBurst] = cond(key, 'afterBurst')
const afterBurst_infusion = equalStr(condAfterBurst, 'on', constant(elementKey))
export const afterBurst_bloom_dmg_ = equal(
  condAfterBurst,
  'on',
  subscript(input.total.burstIndex, dm.burst.bloom_dmg_)
)

export const [condA4StacksPath, condA4Stacks] = cond(key, 'a4Stacks')
export const a4StacksArr = range(1, dm.passive2.maxStacks)
export const a4_eleMas = greaterEq(
  input.asc,
  4,
  equal(
    condAfterBurst,
    'on',
    lookup(
      condA4Stacks,
      objKeyMap(a4StacksArr, (stack) => prod(stack, dm.passive2.eleMas)),
      naught
    )
  )
)

export const [condC1AfterSkillPath, condC1AfterSkill] = cond(
  key,
  'c1AfterSkill'
)
export const c1AfterSkill_dendro_res_ = greaterEq(
  input.constellation,
  1,
  equal(condC1AfterSkill, 'on', percent(dm.c1.dendro_res_))
)
export const c1AfterSkill_incHeal_ = greaterEq(
  input.constellation,
  1,
  equal(condC1AfterSkill, 'on', percent(dm.c1.incHeal_))
)

export const c2_atkSPD_ = greaterEq(
  input.constellation,
  2,
  equal(condAfterBurst, 'on', dm.c2.atkSPD_)
)

export const c4_bloom_dmg_ = greaterEq(input.constellation, 4, dm.c4.bloom_dmg_)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    spin: dmgNode('atk', dm.charged.spin, 'charged'),
    final: dmgNode('atk', dm.charged.final, 'charged'),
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
      customHealNode(prod(percent(dm.passive1.heal_eleMas), input.total.eleMas))
    ),
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(prod(percent(dm.c6.dmg_), input.total.atk), 'elemental', {
        hit: { ele: constant(elementKey) },
      })
    ),
  },
} as const

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC3,
    skillBoost: skillC5,
    eleMas: a4_eleMas,
    dendro_res_: c1AfterSkill_dendro_res_,
    incHeal_: c1AfterSkill_incHeal_,
    atkSPD_: c2_atkSPD_,
    bloom_dmg_: c4_bloom_dmg_,
  },
  teamBuff: {
    premod: {
      bloom_dmg_: afterBurst_bloom_dmg_,
    },
  },
  infusion: {
    nonOverridableSelf: afterBurst_infusion,
  },
})
