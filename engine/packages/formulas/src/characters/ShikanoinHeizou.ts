import { range } from '@genshin-optimizer/common/util'
import { absorbableEle, type CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  naught,
  percent,
  prod,
  subscript,
  sum,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { charNames, st } from '../names'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'ShikanoinHeizou' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]
const ct = charNames(key)

let a = 0,
  s = 0,
  b = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
      skillParam_gen.auto[a++], // 4.1
      skillParam_gen.auto[a++], // 4.2
      skillParam_gen.auto[a++], // 4.3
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
    declension_dmg_: skillParam_gen.skill[s++],
    conviction_dmg_: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
    declension_duration: skillParam_gen.skill[s++][0],
  },
  burst: {
    slugger_dmg: skillParam_gen.burst[b++],
    iris_dmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive2: {
    duration: skillParam_gen.passive2[p2++][0],
    eleMas: skillParam_gen.passive2[p2++][0],
  },
  passive3: {
    staminaSprintDec_: 0.25,
  },
  constellation1: {
    duration: skillParam_gen.constellation1[0],
    atkSpd_: skillParam_gen.constellation1[1],
    cd: skillParam_gen.constellation1[2],
  },
  constellation4: {
    baseEnergy: skillParam_gen.constellation4[0],
    addlEnergy: skillParam_gen.constellation4[1],
  },
  constellation6: {
    hsCritRate_: skillParam_gen.constellation6[0],
    hsCritDmg_: skillParam_gen.constellation6[1],
  },
} as const

export const stacksArr = range(1, 4)
export const [condDeclensionStacksPath, condDeclensionStacks] = cond(
  key,
  'declensionStacks'
)
const declension_dmg_ = infoMut(
  lookup(
    condDeclensionStacks,
    Object.fromEntries(
      stacksArr.map((stacks) => [
        stacks,
        prod(
          infoMut(subscript(input.total.skillIndex, dm.skill.declension_dmg_), {
            name: st('bonusScaling.skill_'),
            unit: '%',
          }),
          infoMut(constant(stacks), { name: ct.ch('declensionStacks') })
        ),
      ])
    ),
    naught
  ),
  { name: st('bonusScaling.skill_'), unit: '%' }
)
const conviction_dmg_ = infoMut(
  equal(
    condDeclensionStacks,
    '4',
    subscript(input.total.skillIndex, dm.skill.conviction_dmg_, { unit: '%' })
  ),
  { name: st('bonusScaling.skill_'), unit: '%' }
)
export const totalStacks_dmg_ = sum(declension_dmg_, conviction_dmg_)

export const [condSkillHitPath, condSkillHit] = cond(key, 'skillHit')
export const a4_eleMasDisp = infoMut(
  greaterEq(input.asc, 4, equal(condSkillHit, 'on', dm.passive2.eleMas)),
  { path: 'eleMas' }
)
const a4_eleMas = unequal(target.charKey, key, a4_eleMasDisp)

export const [condTakeFieldPath, condTakeField] = cond(key, 'takeField')
export const c1_atkSpd_ = greaterEq(
  input.constellation,
  1,
  equal(condTakeField, 'on', percent(dm.constellation1.atkSpd_))
)

export const c6_skill_critRate_ = greaterEq(
  input.constellation,
  6,
  lookup(
    condDeclensionStacks,
    Object.fromEntries(
      stacksArr.map((stacks) => [
        stacks,
        prod(
          percent(dm.constellation6.hsCritRate_),
          infoMut(constant(stacks), { name: ct.ch('declensionStacks') })
        ),
      ])
    ),
    naught
  )
)
export const c6_skill_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(condDeclensionStacks, '4', percent(dm.constellation6.hsCritDmg_))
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
    dmg: customDmgNode(
      prod(
        sum(
          subscript(input.total.skillIndex, dm.skill.dmg, { unit: '%' }),
          totalStacks_dmg_
        ),
        input.total.atk
      ),
      'skill',
      { hit: { ele: constant('anemo') } }
    ),
  },
  burst: {
    slugger_dmg: dmgNode('atk', dm.burst.slugger_dmg, 'burst'),
    ...Object.fromEntries(
      absorbableEle.map((ele) => [
        `${ele}_iris_dmg`,
        dmgNode('atk', dm.burst.iris_dmg, 'burst', {
          hit: { ele: constant(ele) },
        }),
      ])
    ),
  },
}

export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    atkSPD_: c1_atkSpd_,
    skill_critRate_: c6_skill_critRate_,
    skill_critDMG_: c6_skill_critDMG_,
  },
  teamBuff: {
    premod: {
      eleMas: a4_eleMas,
    },
  },
})
