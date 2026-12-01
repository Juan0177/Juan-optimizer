import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  type Data,
  equal,
  greaterEq,
  input,
  lookup,
  min,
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

export const key = 'Tighnari' satisfies CharacterKey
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
      skillParam_gen.auto[a++], // 3x2
      skillParam_gen.auto[a++], // 4
    ],
  },
  charged: {
    aimed: skillParam_gen.auto[a++],
    aimedCharged: skillParam_gen.auto[a++],
    wreathArrow: skillParam_gen.auto[a++],
    clusterArrow: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    dmg: skillParam_gen.skill[s++],
    fieldDuration: skillParam_gen.skill[s++][0],
    penetratorDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    primaryDmg: skillParam_gen.burst[b++],
    secondaryDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    energyCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    eleMas: skillParam_gen.passive1[p1++][0],
    duration: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    charged_burst_dmg_: skillParam_gen.passive2[p2++][0],
    maxDmg_: skillParam_gen.passive2[p2++][0],
  },
  constellation1: {
    charged_critRate_: skillParam_gen.constellation1[0],
  },
  constellation2: {
    dendro_dmg_: skillParam_gen.constellation2[0],
    duration: skillParam_gen.constellation2[1],
  },
  constellation4: {
    eleMas: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
  },
  constellation6: {
    unknown: skillParam_gen.constellation6[0],
    dmg: skillParam_gen.constellation6[1],
    chargeTimeRed: 0.9,
  },
} as const

export const [condA1AfterWreathPath, condA1AfterWreath] = cond(
  key,
  'p1AfterWreath'
)
export const a1AfterWreath_eleMas = greaterEq(
  input.asc,
  1,
  equal(condA1AfterWreath, 'on', dm.passive1.eleMas)
)

export const a4_charged_dmg_ = greaterEq(
  input.asc,
  4,
  min(
    prod(
      percent(dm.passive2.charged_burst_dmg_, { fixed: 2 }),
      input.total.eleMas
    ),
    percent(dm.passive2.maxDmg_)
  )
)
export const a4_burst_dmg_ = { ...a4_charged_dmg_ }
const chargedShaftAddl: Data = {
  hit: { ele: constant(elementKey) },
}

export const c1_charged_critRate_ = greaterEq(
  input.constellation,
  1,
  dm.constellation1.charged_critRate_
)

export const [condC2EnemyFieldPath, condC2EnemyField] = cond(
  key,
  'c2EnemyField'
)
export const c2EnemyField_dendro_dmg_ = greaterEq(
  input.constellation,
  2,
  equal(condC2EnemyField, 'on', dm.constellation2.dendro_dmg_)
)

export const [condC4Path, condC4] = cond(key, 'c4')
export const c4_eleMas = greaterEq(
  input.constellation,
  4,
  lookup(
    condC4,
    {
      after: constant(dm.constellation4.eleMas),
      react: constant(dm.constellation4.eleMas * 2),
    },
    naught
  )
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    aimedCharged: dmgNode(
      'atk',
      dm.charged.aimedCharged,
      'charged',
      chargedShaftAddl
    ),
    wreath: dmgNode('atk', dm.charged.wreathArrow, 'charged', chargedShaftAddl),
    cluster: dmgNode(
      'atk',
      dm.charged.clusterArrow,
      'charged',
      chargedShaftAddl
    ),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
  },
  burst: {
    primaryDmg: dmgNode('atk', dm.burst.primaryDmg, 'burst'),
    secondaryDmg: dmgNode('atk', dm.burst.secondaryDmg, 'burst'),
  },
  passive2: {
    charged_dmg_: a4_charged_dmg_,
    burst_dmg_: a4_burst_dmg_,
  },
  constellation6: {
    cluster: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(percent(dm.constellation6.dmg), input.total.atk),
        'charged',
        { hit: { ele: constant(elementKey) } }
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
    eleMas: a1AfterWreath_eleMas,
    charged_dmg_: a4_charged_dmg_,
    burst_dmg_: a4_burst_dmg_,
    charged_critRate_: c1_charged_critRate_,
    dendro_dmg_: c2EnemyField_dendro_dmg_,
  },
  teamBuff: {
    premod: {
      eleMas: c4_eleMas,
    },
  },
})
