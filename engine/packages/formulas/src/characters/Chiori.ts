import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  input,
  type NumNode,
  percent,
  prod,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  splitScaleDmgNode,
} from './dataUtil'

export const key = 'Chiori' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
      skillParam_gen.auto[++a], // 3x2
      skillParam_gen.auto[(a += 2)], // 4
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[++a], // x2
    stam: skillParam_gen.auto[(a += 2)][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[++a],
    low: skillParam_gen.auto[++a],
    high: skillParam_gen.auto[++a],
  },
  skill: {
    turretDmg_atk: skillParam_gen.skill[s++],
    turretDmg_def: skillParam_gen.skill[s++],
    turretDuration: skillParam_gen.skill[s++][0],
    turretInterval: skillParam_gen.skill[s++][0],
    sweepDmg_atk: skillParam_gen.skill[s++],
    sweepDmg_def: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    bloomDmg_atk: skillParam_gen.burst[b++],
    bloomDmg_def: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    dollDmg: skillParam_gen.passive1[0][0],
    momentDuration: skillParam_gen.passive1[1][0],
    dollInterval: skillParam_gen.passive1[2][0],
    dollTriggers: skillParam_gen.passive1[3][0],
    infusionDuration: skillParam_gen.passive1[4][0],
  },
  passive2: {
    geo_dmg_: skillParam_gen.passive2[0][0],
    duration: skillParam_gen.passive2[1][0],
  },
  constellation1: {
    aoeIncrease: skillParam_gen.constellation1[0],
  },
  constellation2: {
    interval: skillParam_gen.constellation2[0],
    duration: skillParam_gen.constellation2[1],
    dmg: skillParam_gen.constellation2[2],
    dollDuration: skillParam_gen.constellation2[3],
  },
  constellation4: {
    duration: skillParam_gen.constellation4[0],
    dollDuration: skillParam_gen.constellation4[1],
    maxDolls: skillParam_gen.constellation4[2],
    cd: skillParam_gen.constellation4[4],
  },
  constellation6: {
    cdReduction: skillParam_gen.constellation6[0],
    auto_dmgInc_def: skillParam_gen.constellation6[1],
  },
} as const

export const [condA1InfusionPath, condA1Infusion] = cond(key, 'a1Infusion')
const a1Infusion = greaterEqStr(
  input.asc,
  1,
  equalStr(condA1Infusion, 'on', constant('geo'))
)

export const [condA4ConstructPath, condA4Construct] = cond(key, 'a4Construct')
export const a4Construct_geo_dmg_ = greaterEq(
  input.asc,
  4,
  equal(condA4Construct, 'on', dm.passive2.geo_dmg_)
)

export const c6Beauty_normal_dmgInc = greaterEq(
  input.constellation,
  6,
  prod(percent(dm.constellation6.auto_dmgInc_def), input.total.def)
)

function sweepDmg(specialMultiplier?: NumNode) {
  return splitScaleDmgNode(
    ['atk', 'def'],
    [dm.skill.sweepDmg_atk, dm.skill.sweepDmg_def],
    'skill',
    undefined,
    specialMultiplier
  )
}

function turretDmg(specialMultiplier?: NumNode) {
  return splitScaleDmgNode(
    ['atk', 'def'],
    [dm.skill.turretDmg_atk, dm.skill.turretDmg_def],
    'skill',
    undefined,
    specialMultiplier
  )
}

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
    turretDmg: turretDmg(),
    sweepDmg: sweepDmg(),
  },
  burst: {
    bloomDmg: splitScaleDmgNode(
      ['atk', 'def'],
      [dm.burst.bloomDmg_atk, dm.burst.bloomDmg_def],
      'burst'
    ),
  },
  passive1: {
    dollDmg: greaterEq(input.asc, 1, sweepDmg(percent(dm.passive1.dollDmg))),
  },
  constellation2: {
    dollDmg: greaterEq(
      input.constellation,
      2,
      turretDmg(percent(dm.passive1.dollDmg * dm.constellation2.dmg))
    ),
  },
  constellation6: {
    c6_normal_dmgInc: c6Beauty_normal_dmgInc,
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    normal_dmgInc: c6Beauty_normal_dmgInc,
    geo_dmg_: a4Construct_geo_dmg_,
  },
  infusion: {
    overridableSelf: a1Infusion,
  },
})
