import { objKeyMap, range } from '@genshin-optimizer/common/util'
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
  subscript,
  target,
  threshold,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Iansan' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
      skillParam_gen.auto[++a], // 3
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[++a],
    swiftDmg: skillParam_gen.auto[++a],
    stam: skillParam_gen.auto[++a][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[++a],
    low: skillParam_gen.auto[++a],
    high: skillParam_gen.auto[++a],
  },
  skill: {
    skillDmg: skillParam_gen.skill[s++],
    nsLimit: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    highAtkConversion: skillParam_gen.burst[b++][0],
    lowAtkConversionPerNs: skillParam_gen.burst[b++][0],
    maxAtk: skillParam_gen.burst[b++],
    nonCombatDuration: skillParam_gen.burst[b++][0],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    atk_: skillParam_gen.passive1[0][0],
    extraNs: skillParam_gen.passive1[1][0],
    duration: skillParam_gen.passive1[2][0],
    addlNs: skillParam_gen.passive1[3][0],
    cd: skillParam_gen.passive1[4][0],
  },
  passive2: {
    duration: skillParam_gen.passive2[0][0],
    heal: skillParam_gen.passive2[1][0],
    cd: skillParam_gen.passive2[2][0],
  },
  constellation1: {
    nsConsumed: skillParam_gen.constellation1[0],
    energyRegen: skillParam_gen.constellation1[1],
    cd: skillParam_gen.constellation1[2],
  },
  constellation2: {
    atk_: skillParam_gen.constellation2[0],
    duration: 15,
  },
  constellation4: {
    addlNs: skillParam_gen.constellation4[0],
    overflowRefund: skillParam_gen.constellation4[1],
  },
  constellation6: {
    durationInc: skillParam_gen.constellation6[0],
    duration: skillParam_gen.constellation6[1],
    dmg_: skillParam_gen.constellation6[2],
  },
} as const

export const [condBurstNsPath, condBurstNs] = cond(key, 'burstNs')
export const burstNsArr = range(1, 42)
const burstNs = lookup(
  condBurstNs,
  objKeyMap(burstNsArr, (ns) => constant(ns)),
  naught
)
export const burstNs_atkDisp = infoMut(
  min(
    threshold(
      burstNs,
      42,
      prod(percent(dm.burst.highAtkConversion), input.premod.atk),
      prod(percent(dm.burst.lowAtkConversionPerNs), burstNs, input.premod.atk)
    ),
    subscript(input.total.burstIndex, dm.burst.maxAtk)
  ),
  { path: 'atk', isTeamBuff: true }
)
const burstNs_atk = equal(input.activeCharKey, target.charKey, burstNs_atkDisp)

export const [condA1PrecisePath, condA1Precise] = cond(key, 'a1Precise')
export const a1Precise_atk_ = greaterEq(
  input.asc,
  1,
  equal(condA1Precise, 'on', dm.passive1.atk_)
)

export const c2OffFieldPrecise_atk_disp = greaterEq(
  input.constellation,
  2,
  greaterEq(input.asc, 1, equal(condA1Precise, 'on', dm.constellation2.atk_), {
    path: 'atk_',
    isTeamBuff: true,
  })
)
// C2: only while Iansan is off-field, i.e. for an active member other than her
const c2OffFieldPrecise_atk_ = equal(
  input.activeCharKey,
  target.charKey,
  unequal(target.charKey, key, c2OffFieldPrecise_atk_disp)
)

export const [condC6ExtremePath, condC6Extreme] = cond(key, 'c6Extreme')
export const c6Extreme_dmg_disp = greaterEq(
  input.constellation,
  6,
  equal(condC6Extreme, 'on', dm.constellation6.dmg_),
  { path: 'all_dmg_', isTeamBuff: true }
)
const c6Extreme_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  c6Extreme_dmg_disp
)

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
  },
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
    swiftDmg: dmgNode('atk', dm.charged.swiftDmg, 'charged', {
      hit: { ele: constant('electro') },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    skillDmg: dmgNode('atk', dm.skill.skillDmg, 'skill'),
  },
  burst: {
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
    burstNs_atkDisp,
  },
  passive2: {
    heal: greaterEq(
      input.asc,
      4,
      customHealNode(prod(percent(dm.passive2.heal), input.total.atk))
    ),
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    atk_: a1Precise_atk_,
  },
  teamBuff: {
    premod: {
      atk_: c2OffFieldPrecise_atk_,
      all_dmg_: c6Extreme_dmg_,
    },
    total: {
      atk: burstNs_atk,
    },
  },
})
