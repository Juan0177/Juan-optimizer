import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  greaterEq,
  infoMut,
  input,
  lookup,
  naught,
  one,
  percent,
  prod,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Neuvillette' satisfies CharacterKey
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
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[a++],
    judgmentDmg: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
    hpRestore: skillParam_gen.auto[a++][0],
    hpCost: skillParam_gen.auto[a++][0],
    hpCostInterval: skillParam_gen.auto[a++][0],
    hpThresh: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    skillDmg: skillParam_gen.skill[s++],
    thornDmg: skillParam_gen.skill[s++],
    dropletDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
    thornInterval: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    waterfallDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    dmg_: [
      0,
      skillParam_gen.passive1[0][0],
      skillParam_gen.passive1[1][0],
      skillParam_gen.passive1[2][0],
    ],
    duration: skillParam_gen.passive1[3][0],
  },
  passive2: {
    hpThresh: skillParam_gen.passive2[0][0],
    idk: skillParam_gen.passive2[1][0],
    hydro_dmg_: skillParam_gen.passive2[2][0] / 100,
    maxHydro_dmg_: 0.3,
  },
  constellation2: {
    charged_critDMG_: skillParam_gen.constellation2[0],
  },
  constellation6: {
    current_dmg_: skillParam_gen.constellation6[0],
  },
} as const

export const [condA1StacksPath, condA1Stacks] = cond(key, 'a1Stacks')
export const a1StacksArr = range(1, dm.passive1.dmg_.length - 1)
export const a1Stacks_judgmentSpecialMult_ = threshold(
  input.asc,
  1,
  lookup(
    condA1Stacks,
    objKeyMap(a1StacksArr, (stack) => percent(1 + dm.passive1.dmg_[stack])),
    one
  ),
  one
)

export const a4Arr = range(1, 50)
export const [condA4HpPath, condA4Hp] = cond(key, 'a4Hp')
export const a4Hp_hydro_dmg_ = greaterEq(
  input.asc,
  4,
  lookup(
    condA4Hp,
    objKeyMap(a4Arr, (hp) => percent(hp * dm.passive2.hydro_dmg_)),
    naught
  )
)

export const c2Judgment_critDMG_ = greaterEq(
  input.constellation,
  2,
  lookup(
    condA1Stacks,
    objKeyMap(a1StacksArr, (stack) =>
      percent(stack * dm.constellation2.charged_critDMG_)
    ),
    naught
  )
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
    judgmentDmg: dmgNode(
      'hp',
      dm.charged.judgmentDmg,
      'charged',
      {
        premod: {
          charged_critDMG_: c2Judgment_critDMG_,
        },
      },
      a1Stacks_judgmentSpecialMult_
    ),
    hpRestore: healNode('hp', dm.charged.hpRestore, 0),
    hpLoss: prod(percent(dm.charged.hpCost), input.total.hp),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    skillDmg: dmgNode('hp', dm.skill.skillDmg, 'skill'),
    thornDmg: dmgNode('atk', dm.skill.thornDmg, 'skill', {
      hit: { reaction: constant('') },
    }),
  },
  burst: {
    skillDmg: dmgNode('hp', dm.burst.skillDmg, 'burst'),
    waterfallDmg: dmgNode('hp', dm.burst.waterfallDmg, 'burst'),
  },
  constellation6: {
    currentDmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(
          percent(dm.constellation6.current_dmg_),
          input.total.hp,
          a1Stacks_judgmentSpecialMult_
        ),
        'charged',
        {
          premod: {
            charged_critDMG_: c2Judgment_critDMG_,
          },
        }
      )
    ),
  },
}
export const autoC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC5,
    autoBoost: autoC3,
    hydro_dmg_: a4Hp_hydro_dmg_,
  },
})
infoMut(dmgFormulas.constellation6.currentDmg, { multi: 2 })
