import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  percent,
  prod,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Jean' satisfies CharacterKey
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
      skillParam_gen.auto[a++], // 3
      skillParam_gen.auto[a++], // 4
      skillParam_gen.auto[a++], // 5
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    dmg: skillParam_gen.skill[s++],
    stamina: skillParam_gen.skill[s++][0],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    enterExitDmg: skillParam_gen.burst[b++],
    burstActivationAtkModifier: skillParam_gen.burst[b++],
    burstActionFlatModifier: skillParam_gen.burst[b++],
    burstRegenAtkModifier: skillParam_gen.burst[b++],
    burstRegenFlatModifier: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    chance: skillParam_gen.passive1[p1++][0],
    atkPercentage: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    energyRegen: skillParam_gen.passive2[p2++][0],
  },
  constellation1: {
    increaseDmg: skillParam_gen.constellation1[0],
  },
  constellation2: {
    moveSpd: skillParam_gen.constellation2[0],
    atkSpd: skillParam_gen.constellation2[1],
    duration: skillParam_gen.constellation2[2],
  },
  constellation4: {
    anemoRes: skillParam_gen.constellation4[0],
  },
  constellation6: {
    dmgReduction: skillParam_gen.constellation6[0],
  },
} as const

const regen = healNodeTalent(
  'atk',
  dm.burst.burstActivationAtkModifier,
  dm.burst.burstActionFlatModifier,
  'burst'
)
const contRegen = healNodeTalent(
  'atk',
  dm.burst.burstRegenAtkModifier,
  dm.burst.burstRegenFlatModifier,
  'burst'
)
const a1Regen = greaterEq(
  input.asc,
  1,
  customHealNode(prod(percent(dm.passive1.atkPercentage), input.total.atk))
)

export const [condC1Path, condC1] = cond(key, 'c1')
export const skill_dmg_ = greaterEq(
  input.constellation,
  1,
  equal(condC1, 'on', dm.constellation1.increaseDmg)
)

export const [condC2Path, condC2] = cond(key, 'c2')
export const atkSPD_ = greaterEq(
  input.constellation,
  2,
  equal(condC2, 'on', percent(dm.constellation2.atkSpd))
)
export const moveSPD_ = greaterEq(
  input.constellation,
  2,
  equal(condC2, 'on', percent(dm.constellation2.moveSpd))
)

export const [condC4Path, condC4] = cond(key, 'c4')
export const anemo_enemyRes_ = greaterEq(
  input.constellation,
  4,
  equal(condC4, 'on', percent(-Math.abs(dm.constellation4.anemoRes)))
)

export const [condC6Path, condC6] = cond(key, 'c6')
export const dmgRed_disp = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(condC6, 'on', percent(dm.constellation6.dmgReduction))
  ),
  { path: 'dmgRed_' }
)
const dmgRed_ = equal(input.activeCharKey, target.charKey, dmgRed_disp)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
    enterExitDmg: dmgNode('atk', dm.burst.enterExitDmg, 'burst'),
    regen,
    contRegen,
  },
  passive1: {
    a1Regen,
  },
}
export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
    skill_dmg_,
  },
  teamBuff: {
    premod: {
      atkSPD_,
      moveSPD_,
      anemo_enemyRes_,
      dmgRed_,
    },
  },
})
