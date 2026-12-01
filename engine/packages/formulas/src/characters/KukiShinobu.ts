import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  percent,
  prod,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'KukiShinobu' satisfies CharacterKey
const elementKey = 'electro' satisfies ElementKey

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
    ],
  },
  charged: {
    dmg1: skillParam_gen.auto[a++],
    dmg2: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    pressDmg: skillParam_gen.skill[s++],
    ringHealHP_: skillParam_gen.skill[s++],
    ringHealFlat: skillParam_gen.skill[s++],
    ringDmg: skillParam_gen.skill[s++],
    cost: skillParam_gen.skill[s++][0],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    singleDmg: skillParam_gen.burst[b++],
    maxDmgBase: skillParam_gen.burst[b++],
    maxDmgExtend: skillParam_gen.burst[b++],
    durationBase: skillParam_gen.burst[b++][0],
    durationExtend: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    cost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    hpThresh_: skillParam_gen.passive1[p1++][0],
    heal_: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    emSkillHeal_: skillParam_gen.passive2[p2++][0],
    emSkillDmg_: skillParam_gen.passive2[p2++][0],
  },
  constellation1: {
    aoeInc: 0.5,
  },
  constellation2: {
    skillDurInc: skillParam_gen.constellation2[0],
  },
  constellation4: {
    markDmg: skillParam_gen.constellation4[0],
    cd: skillParam_gen.constellation4[1],
  },
  constellation6: {
    hpThresh_: skillParam_gen.constellation6[0],
    duration: skillParam_gen.constellation6[1],
    em: skillParam_gen.constellation6[2],
    cd: skillParam_gen.constellation6[3],
  },
} as const

export const [condUnderHPPath, condUnderHP] = cond(key, 'underHP')
export const a1Heal_ = greaterEq(
  input.asc,
  1,
  equal(condUnderHP, 'on', dm.passive1.heal_)
)

export const a4Skill_healInc = infoMut(
  greaterEq(
    input.asc,
    4,
    prod(percent(dm.passive2.emSkillHeal_), input.total.eleMas)
  ),
  { variant: 'heal' }
)
export const a4Skill_dmgInc = greaterEq(
  input.asc,
  4,
  prod(percent(dm.passive2.emSkillDmg_), input.total.eleMas)
)

export const [condC6TriggerPath, condC6Trigger] = cond(key, 'c6Trigger')
export const c6eleMas = greaterEq(
  input.constellation,
  6,
  equal(condC6Trigger, 'on', dm.constellation6.em)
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
    pressDmg: dmgNode('atk', dm.skill.pressDmg, 'skill'),
    ringHeal: healNodeTalent(
      'hp',
      dm.skill.ringHealHP_,
      dm.skill.ringHealFlat,
      'skill',
      { premod: { healInc: a4Skill_healInc } }
    ),
    ringDmg: dmgNode('atk', dm.skill.ringDmg, 'skill'),
  },
  burst: {
    singleDmg: dmgNode('hp', dm.burst.singleDmg, 'burst'),
  },
  passive2: {
    a4Skill_dmgInc,
    a4Skill_healInc,
  },
  constellation4: {
    markDmg: greaterEq(
      input.constellation,
      4,
      customDmgNode(
        prod(percent(dm.constellation4.markDmg), input.total.hp),
        'skill',
        {
          hit: { ele: constant(elementKey) },
          // A4 boosts Sanctifying Ring's own DMG, not the Thundergrass Mark
          premod: { skill_dmgInc: prod(a4Skill_dmgInc, -1) },
        }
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
    heal_: a1Heal_,
    skill_dmgInc: a4Skill_dmgInc,
    eleMas: c6eleMas,
  },
})
