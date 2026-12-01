import { range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  equalStr,
  greaterEq,
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'Xiao' satisfies CharacterKey
const elementKey = 'anemo' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[0], // 1
      skillParam_gen.auto[2], // 2
      skillParam_gen.auto[3], // 3
      skillParam_gen.auto[4], // 4
      skillParam_gen.auto[6], // 5
      skillParam_gen.auto[7], // 6
    ],
  },
  charged: {
    dmg1: skillParam_gen.auto[8], // 1
    stamina: skillParam_gen.auto[9][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[10],
    low: skillParam_gen.auto[11],
    high: skillParam_gen.auto[12],
  },
  skill: {
    press: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmgBonus: skillParam_gen.burst[b++],
    drain: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    dmgBonus: skillParam_gen.passive1[0][0],
  },
  passive2: {
    duration: skillParam_gen.passive2[0][0],
    skillDmgBonus: skillParam_gen.passive2[1][0],
    maxStacks: skillParam_gen.passive2[2][0],
  },
  passive3: {
    staminaClimbingDec_: 0.2,
  },
  constellation2: {
    enerRech_: skillParam_gen.constellation2[0],
  },
  constellation4: {
    hpThresh: skillParam_gen.constellation4[0],
    def_: skillParam_gen.constellation4[1],
  },
  constellation6: {
    duration: skillParam_gen.constellation6[0],
  },
} as const

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg1: dmgNode('atk', dm.charged.dmg1, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    press: dmgNode('atk', dm.skill.press, 'skill'),
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const [condInBurstPath, condInBurst] = cond(key, 'inBurst')
const auto_dmg_ = subscript(input.total.burstIndex, dm.burst.dmgBonus, {
  unit: '%',
})
export const normal_dmg_ = equal('inBurst', condInBurst, auto_dmg_, {
  unit: '%',
})
export const charged_dmg_ = { ...normal_dmg_ }
export const plunging_dmg_ = { ...normal_dmg_ }
const infusion = equalStr('inBurst', condInBurst, elementKey)

export const [condA1BurstStackPath, condA1BurstStack] = cond(
  key,
  'a1BurstStack'
)
export const a1BurstStackArr = range(0, 4)
export const all_dmg_ = greaterEq(
  input.asc,
  1,
  equal(
    'inBurst',
    condInBurst,
    lookup(
      condA1BurstStack,
      Object.fromEntries(
        a1BurstStackArr.map((i) => [i, prod(dm.passive1.dmgBonus, i + 1)])
      ),
      naught
    )
  )
)

export const [condA4SkillStackPath, condA4SkillStack] = cond(
  key,
  'a4SkillStack'
)
export const a4SkillStackArr = range(1, dm.passive2.maxStacks)
export const skill_dmg_ = greaterEq(
  input.asc,
  4,
  lookup(
    condA4SkillStack,
    Object.fromEntries(
      a4SkillStackArr.map((i) => [i, prod(dm.passive2.skillDmgBonus, i)])
    ),
    naught
  )
)
export const [condC2OffFieldPath, condC2OffField] = cond(key, 'offField')
export const c2_enerRech_ = greaterEq(
  input.constellation,
  2,
  equal(condC2OffField, 'on', dm.constellation2.enerRech_)
)

export const [condC4BelowHPPath, condC4BelowHP] = cond(key, 'c4BelowHP')
export const c4BelowHP_def_ = greaterEq(
  input.constellation,
  4,
  equal('c4BelowHP', condC4BelowHP, dm.constellation4.def_)
)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC3,
    burstBoost: nodeC5,
    normal_dmg_,
    charged_dmg_,
    plunging_dmg_,
    all_dmg_,
    skill_dmg_,
    enerRech_: c2_enerRech_,
    def_: c4BelowHP_def_,
  },
  infusion: {
    nonOverridableSelf: infusion,
  },
})
