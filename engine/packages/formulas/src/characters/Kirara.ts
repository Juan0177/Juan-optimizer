import { objKeyMap } from '@genshin-optimizer/common/util'
import {
  allElementKeys,
  type CharacterKey,
  type ElementKey,
} from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  percent,
  prod,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  shieldElement,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'Kirara' satisfies CharacterKey
export const elementKey = 'dendro' satisfies ElementKey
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
    dmg3: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    tailDmg: skillParam_gen.skill[s++],
    shield_hp_: skillParam_gen.skill[s++],
    shield_base: skillParam_gen.skill[s++],
    maxShield_hp_: skillParam_gen.skill[s++],
    maxShield_base: skillParam_gen.skill[s++],
    shieldDuration: skillParam_gen.skill[s++][0],
    parcelDmg: skillParam_gen.skill[s++],
    parcelDuration: skillParam_gen.skill[s++][0],
    strikeDmg: skillParam_gen.skill[s++],
    cdMin: skillParam_gen.skill[s++][0],
    cdMax: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    explosionDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    cost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    shieldMult_: skillParam_gen.passive1[0][0],
    maxStacks: skillParam_gen.passive1[1][0],
    cd: skillParam_gen.passive1[2][0],
  },
  passive2: {
    skill_dmg_: skillParam_gen.passive2[0][0],
    burst_dmg_: skillParam_gen.passive2[1][0],
  },
  constellation1: {
    hpThresh: 1 / skillParam_gen.constellation1[0],
  },
  constellation2: {
    shieldMult_: skillParam_gen.constellation2[0],
    duration: skillParam_gen.constellation2[1],
    cd: skillParam_gen.constellation2[2],
  },
  constellation4: {
    dmg: skillParam_gen.constellation4[0],
    cd: skillParam_gen.constellation4[1],
  },
  constellation6: {
    all_dmg_: skillParam_gen.constellation6[0],
    duration: skillParam_gen.constellation6[1],
  },
} as const

const skillShield = shieldNodeTalent(
  'hp',
  dm.skill.shield_hp_,
  dm.skill.shield_base,
  'skill'
)
const maxSkillShield = shieldNodeTalent(
  'hp',
  dm.skill.maxShield_hp_,
  dm.skill.maxShield_base,
  'skill'
)
const p1Shield = shieldNodeTalent(
  'hp',
  dm.skill.shield_hp_,
  dm.skill.shield_base,
  'skill',
  undefined,
  percent(dm.passive1.shieldMult_)
)
const c2Shield = prod(percent(dm.constellation2.shieldMult_), maxSkillShield)

export const [condC6AfterSkillBurstPath, condC6AfterSkillBurst] = cond(
  key,
  'c6AfterSkillBurst'
)
export const c6Ele_dmg_map = objKeyMap(
  allElementKeys.map((ele) => `${ele}_dmg_`),
  (_ele) =>
    greaterEq(
      input.constellation,
      6,
      equal(condC6AfterSkillBurst, 'on', dm.constellation6.all_dmg_)
    )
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
    tailDmg: dmgNode('atk', dm.skill.tailDmg, 'skill'),
    shield: skillShield,
    dendroShield: shieldElement('dendro', skillShield),
    maxShield: maxSkillShield,
    maxDendroShield: shieldElement('dendro', maxSkillShield),
    parcelDmg: dmgNode('atk', dm.skill.parcelDmg, 'skill'),
    strikeDmg: dmgNode('atk', dm.skill.strikeDmg, 'skill'),
  },
  burst: {
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
    explosionDmg: dmgNode('atk', dm.burst.explosionDmg, 'burst'),
  },
  passive1: {
    shield: greaterEq(input.asc, 1, p1Shield),
    dendroShield: greaterEq(input.asc, 1, shieldElement('dendro', p1Shield)),
  },
  passive2: {
    skill_dmg_: greaterEq(
      input.asc,
      4,
      prod(percent(dm.passive2.skill_dmg_), input.total.hp, 1 / 1000)
    ),
    burst_dmg_: greaterEq(
      input.asc,
      4,
      prod(percent(dm.passive2.burst_dmg_), input.total.hp, 1 / 1000)
    ),
  },
  constellation1: {
    extraCardamom: greaterEq(
      input.constellation,
      1,
      threshold(
        input.total.hp,
        dm.constellation1.hpThresh * 4,
        4,
        threshold(
          input.total.hp,
          dm.constellation1.hpThresh * 3,
          3,
          threshold(
            input.total.hp,
            dm.constellation1.hpThresh * 2,
            2,
            threshold(input.total.hp, dm.constellation1.hpThresh, 1, 0)
          )
        )
      )
    ),
  },
  constellation2: {
    shield: greaterEq(input.constellation, 2, c2Shield),
    dendroShield: greaterEq(
      input.constellation,
      2,
      shieldElement('dendro', c2Shield)
    ),
  },
  constellation4: {
    dmg: greaterEq(
      input.constellation,
      4,
      customDmgNode(
        prod(percent(dm.constellation4.dmg), input.total.atk),
        'burst',
        { hit: { ele: constant(elementKey) } }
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
    skill_dmg_: dmgFormulas.passive2.skill_dmg_,
    burst_dmg_: dmgFormulas.passive2.burst_dmg_,
  },
  teamBuff: {
    premod: c6Ele_dmg_map,
  },
})
infoMut(dmgFormulas.charged.dmg2, { multi: 2 })
