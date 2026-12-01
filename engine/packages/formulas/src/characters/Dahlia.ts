import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  input,
  min,
  percent,
  prod,
  sum,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  shieldElement,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'Dahlia' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3.1
      skillParam_gen.auto[a++], // 3.2
      skillParam_gen.auto[a++], // 4
    ],
  },
  charged: {
    dmg1: skillParam_gen.auto[a++],
    dmg2: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    skillDmg: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    shieldFlat: skillParam_gen.burst[b++],
    shieldMult: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    cd: skillParam_gen.passive1[0][0],
  },
  passive2: {
    atkSPD_: skillParam_gen.passive2[0][0],
    maxAtkSpd_: skillParam_gen.passive2[1][0],
  },
  constellation1: {
    energyRegen: skillParam_gen.constellation1[0],
  },
  constellation2: {
    shield_: skillParam_gen.constellation2[0],
    duration: skillParam_gen.constellation2[1],
  },
  constellation4: {
    durationInc: skillParam_gen.constellation4[0],
  },
  constellation6: {
    atkSPD_: skillParam_gen.constellation6[0],
  },
} as const

const burstShield = shieldNodeTalent(
  'hp',
  dm.burst.shieldMult,
  dm.burst.shieldFlat,
  'burst'
)

export const [condBurstActivePath, condBurstActive] = cond(key, 'burstActive')
export const a4BurstActive_atkSPD_disp = greaterEq(
  input.asc,
  4,
  equal(
    condBurstActive,
    'on',
    min(
      prod(input.total.hp, percent(dm.passive2.atkSPD_)),
      percent(dm.passive2.maxAtkSpd_)
    )
  ),
  { path: 'atkSPD_', isTeamBuff: true }
)
const a4BurstActive_atkSPD_ = equal(
  input.activeCharKey,
  target.charKey,
  a4BurstActive_atkSPD_disp
)

export const [condC2BurstConsumedPath, condC2BurstConsumed] = cond(
  key,
  'c2BurstConsumed'
)
export const c2BurstConsumed_shield_disp = greaterEq(
  input.constellation,
  2,
  equal(condC2BurstConsumed, 'on', dm.constellation2.shield_),
  { path: 'shield_', isTeamBuff: true }
)
const c2BurstConsumed_shield_ = equal(
  input.activeCharKey,
  target.charKey,
  c2BurstConsumed_shield_disp
)

export const c6BurstActive_atkSPD_disp = greaterEq(
  input.constellation,
  6,
  equal(condBurstActive, 'on', dm.constellation6.atkSPD_),
  { path: 'atkSPD_', isTeamBuff: true }
)
const c6BurstActive_atkSPD_ = equal(
  input.activeCharKey,
  target.charKey,
  c6BurstActive_atkSPD_disp
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg1: dmgNode('atk', dm.charged.dmg1, 'charged'),
    dmg2: dmgNode('atk', dm.charged.dmg2, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    skillDmg: dmgNode('atk', dm.skill.skillDmg, 'skill'),
  },
  burst: {
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
    shield: burstShield,
    hydroShield: shieldElement('hydro', burstShield),
  },
  passive2: {
    a4BurstActive_atkSPD_,
  },
}
export const skillC5 = greaterEq(input.constellation, 5, 3)
export const burstC3 = greaterEq(input.constellation, 3, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC5,
    burstBoost: burstC3,
  },
  teamBuff: {
    premod: {
      atkSPD_: sum(a4BurstActive_atkSPD_, c6BurstActive_atkSPD_),
      shield_: c2BurstConsumed_shield_,
    },
  },
})
