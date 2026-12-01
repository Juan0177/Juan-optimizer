import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import { equal, greaterEq, input, target } from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Barbara' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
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
    cregen_hp_: skillParam_gen.skill[s++],
    cregen_hp: skillParam_gen.skill[s++],
    regen_hp_: skillParam_gen.skill[s++],
    regen_hp: skillParam_gen.skill[s++],
    dmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    hp_: skillParam_gen.burst[b++],
    hp: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    stam: -skillParam_gen.passive1[0][0],
  },
  passive2: {
    ext: skillParam_gen.passive2[0][0],
    maxExt: skillParam_gen.passive2[0][1],
  },
  constellation2: {
    cdDec: 0.15,
    hydro_dmg_: 0.15,
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const [condSkillPath, condSkill] = cond(key, 'skill')
const nodeA1 = greaterEq(
  input.asc,
  1,
  equal(
    condSkill,
    'on',
    equal(input.activeCharKey, target.charKey, dm.passive1.stam)
  )
)

export const [condC2Path, condC2] = cond(key, 'c2')
const nodeC2 = greaterEq(
  input.constellation,
  2,
  equal(
    condC2,
    'on',
    equal(input.activeCharKey, target.charKey, dm.constellation2.hydro_dmg_)
  )
)
export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    regen: healNodeTalent('hp', dm.skill.regen_hp_, dm.skill.regen_hp, 'skill'),
    cregen: healNodeTalent(
      'hp',
      dm.skill.cregen_hp_,
      dm.skill.cregen_hp,
      'skill'
    ),
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
  },
  burst: {
    regen: healNodeTalent('hp', dm.burst.hp_, dm.burst.hp, 'burst'),
  },
}

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
  },
  teamBuff: {
    premod: {
      staminaDec_: nodeA1,
      hydro_dmg_: nodeC2,
    },
  },
})
