import { range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  input,
  lookup,
  naught,
  percent,
  prod,
  subscript,
  sum,
  tally,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Yelan' satisfies CharacterKey
const elementKey = 'hydro' satisfies ElementKey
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
      skillParam_gen.auto[a++], // 4x3
    ],
  },
  charged: {
    aimed: skillParam_gen.auto[a++],
    aimedCharged: skillParam_gen.auto[a++],
    barb: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    dmg: skillParam_gen.skill[s++],
    resetChance: skillParam_gen.skill[s++][0],
    maxDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    pressDmg: skillParam_gen.burst[b++],
    throwDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    hp_Arr: [0, ...skillParam_gen.passive1.map(([a]) => a)],
  },
  passive2: {
    baseDmg_: skillParam_gen.passive2[0][0],
    stackDmg_: skillParam_gen.passive2[1][0],
    maxDmg_: skillParam_gen.passive2[2][0],
    maxStacks: 14,
  },
  constellation1: {
    addlCharge: skillParam_gen.constellation1[0],
  },
  constellation2: {
    arrowDmg_: skillParam_gen.constellation2[0],
    cd: skillParam_gen.constellation2[1],
  },
  constellation4: {
    bonusHp_: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
    maxHp_: skillParam_gen.constellation4[2],
    maxStacks: 4,
  },
  constellation6: {
    charges: skillParam_gen.constellation6[0],
    duration: skillParam_gen.constellation6[1],
    dmg_: skillParam_gen.constellation6[2],
  },
}

export const a1_hp_ = greaterEq(
  input.asc,
  1,
  subscript(tally.ele, dm.passive1.hp_Arr)
)

export const [condA4StacksPath, condA4Stacks] = cond(key, 'a4Stacks')
export const a4Stacks = range(0, dm.passive2.maxStacks)
export const a4Dmg_Disp = greaterEq(
  input.asc,
  4,
  lookup(
    condA4Stacks,
    Object.fromEntries(
      a4Stacks.map((stacks) => [
        stacks,
        sum(
          percent(dm.passive2.baseDmg_),
          prod(stacks, percent(dm.passive2.stackDmg_))
        ),
      ])
    ),
    naught
  )
)
const a4Dmg = equal(target.charKey, input.activeCharKey, a4Dmg_Disp)

export const [condC4StacksPath, condC4Stacks] = cond(key, 'c4Stacks')
export const c4Stacks = range(1, dm.constellation4.maxStacks)
export const c4Hp_ = greaterEq(
  input.constellation,
  4,
  lookup(
    condC4Stacks,
    Object.fromEntries(
      c4Stacks.map((stacks) => [
        stacks,
        prod(stacks, percent(dm.constellation4.bonusHp_)),
      ])
    ),
    naught
  )
)

const hitEle = { hit: { ele: constant(elementKey) } }
export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    aimedCharged: dmgNode('atk', dm.charged.aimedCharged, 'charged', hitEle),
    barb: dmgNode('hp', dm.charged.barb, 'charged', hitEle),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('hp', dm.skill.dmg, 'skill'),
  },
  burst: {
    pressDmg: dmgNode('hp', dm.burst.pressDmg, 'burst'),
    throwDmg: dmgNode('hp', dm.burst.throwDmg, 'burst'),
  },
  constellation2: {
    arrowDmg: greaterEq(
      input.constellation,
      2,
      customDmgNode(
        prod(percent(dm.constellation2.arrowDmg_), input.total.hp),
        'burst',
        hitEle
      )
    ),
  },
  constellation6: {
    barbDmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(
          subscript(input.total.autoIndex, dm.charged.barb, { unit: '%' }),
          percent(dm.constellation6.dmg_),
          input.total.hp
        ),
        'charged',
        hitEle
      )
    ),
  },
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC5,
    burstBoost: burstC3,
    hp_: a1_hp_,
  },
  teamBuff: {
    premod: {
      all_dmg_: a4Dmg,
      hp_: c4Hp_,
    },
  },
})
