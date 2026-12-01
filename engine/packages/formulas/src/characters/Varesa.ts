import { objKeyMap, objKeyValMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  min,
  naught,
  percent,
  prod,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { charNames } from '../names'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'Varesa' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]
const ct = charNames(key)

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
    stam: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  fp: {
    normal: {
      hitArr: [
        skillParam_gen.auto[a++], // 1
        skillParam_gen.auto[a++], // 2
        skillParam_gen.auto[a++], // 3
      ],
    },
    charged: {
      dmg: skillParam_gen.auto[a++],
      stam: skillParam_gen.auto[a++][0],
    },
    plunging: {
      dmg: skillParam_gen.auto[a++],
      low: skillParam_gen.auto[a++],
      high: skillParam_gen.auto[a++],
    },
  },
  skill: {
    rushDmg: skillParam_gen.skill[s++],
    fpRushDmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    nsLimit: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    kickDmg: skillParam_gen.burst[b++],
    fpKickDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
    volcanoDmg: skillParam_gen.burst[b++],
    volcanoCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    impact_dmgInc: skillParam_gen.passive1[0][0],
    fpImpact_dmgInc: skillParam_gen.passive1[1][0],
    duration: 5,
  },
  passive2: {
    atk_: skillParam_gen.passive2[0][0],
    duration: skillParam_gen.passive2[1][0],
    maxStacks: 2,
  },
  constellation1: {
    impact_dmgInc: skillParam_gen.constellation1[0],
    nsConsumptionDec: skillParam_gen.constellation1[1],
  },
  constellation2: {
    energyRestore: skillParam_gen.constellation2[0],
  },
  constellation4: {
    impact_dmgInc: skillParam_gen.constellation4[0],
    max_dmgInc: skillParam_gen.constellation4[1],
    burst_dmg_: skillParam_gen.constellation4[2],
    duration: 15,
  },
  constellation6: {
    critRate_: skillParam_gen.constellation6[0],
    critDMG_: skillParam_gen.constellation6[1],
  },
} as const

export const [condA1RainbowPath, condA1Rainbow] = cond(key, 'a1Rainbow')
export const a1Rainbow_impact_dmgInc = greaterEq(
  input.asc,
  1,
  equal(
    condA1Rainbow,
    'on',
    prod(
      // If > C1, give 180% of atk, otherwise 50%
      threshold(
        input.constellation,
        1,
        percent(dm.passive1.fpImpact_dmgInc),
        percent(dm.passive1.impact_dmgInc)
      ),
      input.total.atk
    )
  ),
  { path: 'plunging_impact_dmgInc' }
)
export const a1Rainbow_fpImpact_dmgInc = infoMut(
  greaterEq(
    input.asc,
    1,
    equal(
      condA1Rainbow,
      'on',
      prod(percent(dm.passive1.fpImpact_dmgInc), input.total.atk)
    )
  ),
  { name: ct.ch('fpImpact_dmgInc') }
)

export const [condA4NsBurstPath, condA4NsBurst] = cond(key, 'a4NsBurst')
export const a4NsBurst_arr = range(1, dm.passive2.maxStacks)
const a4NsBurst = lookup(
  condA4NsBurst,
  objKeyMap(a4NsBurst_arr, (v) => constant(v)),
  naught
)
export const a4NsBurst_atk_ = greaterEq(
  input.asc,
  4,
  prod(a4NsBurst, dm.passive2.atk_)
)

export const [condC4DiligentPath, condC4Diligent] = cond(key, 'c4Diligent')
export const c4Diligent_impact_dmgInc = greaterEq(
  input.constellation,
  4,
  equal(
    condC4Diligent,
    'on',
    min(
      prod(percent(dm.constellation4.impact_dmgInc), input.total.atk),
      dm.constellation4.max_dmgInc
    )
  ),
  { path: 'plunging_impact_dmgInc' }
)
export const [condC4FpApexPath, condC4FpApex] = cond(key, 'c4FpApex')
export const c4FpApex_burst_dmg_ = greaterEq(
  input.constellation,
  4,
  equal(condC4FpApex, 'on', dm.constellation4.burst_dmg_)
)
export const c4FpApex_volcano_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    4,
    equal(condC4FpApex, 'on', dm.constellation4.burst_dmg_)
  ),
  { unit: '%' }
)

export const c6_plunging_critRate_ = greaterEq(
  input.constellation,
  6,
  dm.constellation6.critRate_
)
export const c6_plunging_critDMG_ = greaterEq(
  input.constellation,
  6,
  dm.constellation6.critDMG_
)
export const c6_burst_critRate_ = { ...c6_plunging_critRate_ }
export const c6_burst_critDMG_ = { ...c6_plunging_critDMG_ }

const nonFpPlungingAddl = {
  premod: {
    plunging_impact_dmgInc: a1Rainbow_impact_dmgInc,
  },
}
const fpPlungingAddl = {
  premod: {
    plunging_impact_dmgInc: a1Rainbow_fpImpact_dmgInc,
  },
}

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
    ...Object.fromEntries(
      dm.fp.normal.hitArr.map((arr, i) => [
        `fp${i}`,
        dmgNode('atk', arr, 'normal'),
      ])
    ),
  },
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
    fpDmg: dmgNode('atk', dm.fp.charged.dmg, 'charged'),
  },
  plunging: {
    ...plungingDmgNodes('atk', dm.plunging, nonFpPlungingAddl),
    ...objKeyValMap(
      Object.entries(plungingDmgNodes('atk', dm.fp.plunging, fpPlungingAddl)),
      ([k, v]) => [`fp${k}`, v]
    ),
  },
  skill: {
    rushDmg: dmgNode('atk', dm.skill.rushDmg, 'skill'),
    fpRushDmg: dmgNode('atk', dm.skill.fpRushDmg, 'skill'),
  },
  burst: {
    kickDmg: dmgNode('atk', dm.burst.kickDmg, 'burst'),
    fpKickDmg: dmgNode('atk', dm.burst.fpKickDmg, 'burst'),
    volcanoDmg: dmgNode(
      'atk',
      dm.burst.volcanoDmg,
      'plunging_impact',
      {
        premod: {
          plunging_impact_dmgInc: greaterEq(
            input.constellation,
            1,
            a1Rainbow_fpImpact_dmgInc
          ),
          plunging_dmg_: c4FpApex_volcano_dmg_,
        },
      },
      undefined,
      'burst'
    ),
  },
  passive1: {
    a1Rainbow_impact_dmgInc,
    a1Rainbow_fpImpact_dmgInc,
  },
  constellation4: {
    c4Diligent_impact_dmgInc,
  },
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const autoC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    autoBoost: autoC5,
    burstBoost: burstC3,
    atk_: a4NsBurst_atk_,
    plunging_impact_dmgInc: c4Diligent_impact_dmgInc,
    burst_dmg_: c4FpApex_burst_dmg_,
    burst_critRate_: c6_burst_critRate_,
    burst_critDMG_: c6_burst_critDMG_,
    plunging_critRate_: c6_plunging_critRate_,
    plunging_critDMG_: c6_plunging_critDMG_,
  },
})
