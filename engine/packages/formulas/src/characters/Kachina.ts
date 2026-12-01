import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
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
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Kachina' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2.1
      skillParam_gen.auto[++a], // 2.2
      skillParam_gen.auto[++a], // 3
      skillParam_gen.auto[++a], // 4
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[++a],
    stam: skillParam_gen.auto[++a][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[++a],
    low: skillParam_gen.auto[++a],
    high: skillParam_gen.auto[++a],
  },
  skill: {
    rideDmg: skillParam_gen.skill[s++],
    independentDmg: skillParam_gen.skill[s++],
    pointLimit: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    geo_dmg_: skillParam_gen.passive1[0][0],
    duration: skillParam_gen.passive1[1][0],
  },
  passive2: {
    dmgInc: skillParam_gen.passive2[0][0],
  },
  constellation1: {
    energyRegen: skillParam_gen.constellation1[0],
    cd: skillParam_gen.constellation1[1],
  },
  constellation2: {
    pointsRegen: skillParam_gen.constellation2[0],
  },
  constellation4: {
    def_: skillParam_gen.constellation4,
  },
  constellation6: {
    dmg: skillParam_gen.constellation6[0],
    cd: skillParam_gen.constellation6[1],
  },
} as const

export const [condA1NightsoulBurstPath, condA1NightsoulBurst] = cond(
  key,
  'a1NightsoulBurst'
)
export const a1NightsoulBurst_geo_dmg_ = greaterEq(
  input.asc,
  1,
  equal(condA1NightsoulBurst, 'on', dm.passive1.geo_dmg_)
)

export const a4_skill_dmgInc = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.dmgInc), input.total.def)
)

export const c4OpponentsArr = range(1, 4)
export const [condC4OpponentsPath, condC4Opponents] = cond(key, 'c4Opponents')
const c4Opponents = lookup(
  condC4Opponents,
  objKeyMap(c4OpponentsArr, (opp) => constant(opp)),
  naught
)
export const c4Opponents_def_ = subscript(c4Opponents, [
  0,
  ...dm.constellation4.def_,
])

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
    rideDmg: dmgNode('def', dm.skill.rideDmg, 'skill'),
    independentDmg: dmgNode('def', dm.skill.independentDmg, 'skill'),
  },
  burst: {
    skillDmg: dmgNode('def', dm.burst.skillDmg, 'burst'),
  },
  passive2: {
    a4_skill_dmgInc,
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(percent(dm.constellation6.dmg), input.total.def),
        'elemental',
        { hit: { ele: constant('geo') } }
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
    skill_dmgInc: a4_skill_dmgInc,
    geo_dmg_: a1NightsoulBurst_geo_dmg_,
  },
  teamBuff: {
    premod: {
      def_: c4Opponents_def_,
    },
  },
})
