import { objKeyMap, objKeyValMap, range } from '@genshin-optimizer/common/util'
import {
  allElementWithPhyKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  input,
  lookup,
  naught,
  percent,
  prod,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  shieldElement,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'Zhongli' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p1 = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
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
    stele: skillParam_gen.skill[s++],
    resonance: skillParam_gen.skill[s++],
    pressCD: skillParam_gen.skill[s++][0],
    holdDMG: skillParam_gen.skill[s++],
    shield: skillParam_gen.skill[s++],
    shield_: skillParam_gen.skill[s++],
    shileDuration: skillParam_gen.skill[s++][0],
    holdCD: skillParam_gen.skill[s++][0],
    enemyRes_: -0.2,
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    shield_: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    auto_: skillParam_gen.passive2[p2++][0],
    skill_: skillParam_gen.passive2[p2++][0],
    burst_: skillParam_gen.passive2[p2++][0],
  },
  constellation4: {
    durationInc: skillParam_gen.constellation4[1],
  },
  constellation6: {
    hp_: skillParam_gen.constellation6[1],
  },
} as const
export const [condSkillPath, condSkill] = cond(key, 'skill')
export const nodesSkill = objKeyValMap(allElementWithPhyKeys, (k) => [
  `${k}_enemyRes_`,
  equal('on', condSkill, percent(dm.skill.enemyRes_)),
])

export const [condP1Path, condP1] = cond(key, 'p1')
export const nodeP1 = greaterEq(
  input.asc,
  1,
  lookup(
    condP1,
    objKeyMap(range(1, 5), (i) => percent(dm.passive1.shield_ * i)),
    naught
  )
)

const p4AutoDmgInc = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.auto_), input.premod.hp)
)
export const p4normalDmgInc = { ...p4AutoDmgInc }
export const p4ChargedDmgInc = { ...p4AutoDmgInc }
export const p4PlungingDmgInc = { ...p4AutoDmgInc }
export const p4SKillDmgInc = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.skill_), input.premod.hp)
)
export const p4BurstDmgInc = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.burst_), input.premod.hp)
)

const nodeC6 = greaterEq(
  input.constellation,
  6,
  customHealNode(prod(percent(dm.constellation6.hp_), input.total.hp))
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
    stele: dmgNode('atk', dm.skill.stele, 'skill'),
    resonance: dmgNode('atk', dm.skill.resonance, 'skill'),
    holdDMG: dmgNode('atk', dm.skill.holdDMG, 'skill'),
    shield: shieldElement(
      'geo',
      shieldNodeTalent('hp', dm.skill.shield_, dm.skill.shield, 'skill')
    ),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
  },
  passive2: {
    p4normalDmgInc,
    p4ChargedDmgInc,
    p4PlungingDmgInc,
    p4SKillDmgInc,
    p4BurstDmgInc,
  },
  constellation6: {
    heal: nodeC6,
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC3,
    burstBoost: nodeC5,
    normal_dmgInc: p4normalDmgInc,
    charged_dmgInc: p4ChargedDmgInc,
    plunging_dmgInc: p4PlungingDmgInc,
    skill_dmgInc: p4SKillDmgInc,
    burst_dmgInc: p4BurstDmgInc,
  },
  teamBuff: {
    premod: {
      shield_: nodeP1,
      ...nodesSkill,
    },
  },
})
