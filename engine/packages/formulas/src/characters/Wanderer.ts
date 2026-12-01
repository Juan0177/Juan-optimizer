import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  compareEq,
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  naught,
  one,
  percent,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { charNames, st } from '../names'
import { cond } from '../sheetUtil'
import { customDmgNode, dataObjForCharacterSheet, dmgNode } from './dataUtil'

export const key = 'Wanderer' satisfies CharacterKey
const elementKey = 'anemo' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]
const ct = charNames(key)

let a = 0,
  s = 0,
  b = 0,
  p1 = 0,
  p2 = 0
export const datamine = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3x2
    ],
  },
  throwaway: a++,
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
    normal_mult: skillParam_gen.skill[s++],
    charged_mult: skillParam_gen.skill[s++],
    skyDwellerPoints: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    pyro_atk_: skillParam_gen.passive1[p1++][0],
    hydro_point: skillParam_gen.passive1[p1++][0],
    cryo_critRate_: skillParam_gen.passive1[p1++][0],
    electro_energy: skillParam_gen.passive1[p1++][0],
    electro_cd: 0.2,
  },
  passive2: {
    chance_: skillParam_gen.passive2[p2++][0],
    chanceInc_: skillParam_gen.passive2[p2++][0],
    dmg: skillParam_gen.passive2[p2++][0],
    arrowAmt: 4,
    cd: 0.1,
  },
  constellation1: {
    atkSPD_: skillParam_gen.constellation1[0],
    dmg: skillParam_gen.constellation1[1],
  },
  constellation2: {
    burst_dmg_perPoint: skillParam_gen.constellation2[0],
    max_burst_dmg_: skillParam_gen.constellation2[1],
  },
  constellation6: {
    dmg: skillParam_gen.constellation6[0],
    pointRestore: skillParam_gen.constellation6[1],
    threshold: skillParam_gen.constellation6[2],
    cd: 0.2,
    maxRestoreTimes: 5,
  },
} as const

export const [condAfterSkillPath, condAfterSkill] = cond(key, 'afterSkill')
export const afterSkill_normal_mult_ = infoMut(
  compareEq(
    condAfterSkill,
    'on',
    subscript(input.total.skillIndex, datamine.skill.normal_mult),
    one
  ),
  { name: st('dmgMult.normal'), unit: '%' }
)
export const afterSkill_charged_mult_ = infoMut(
  compareEq(
    condAfterSkill,
    'on',
    subscript(input.total.skillIndex, datamine.skill.charged_mult),
    one
  ),
  { name: st('dmgMult.charged'), unit: '%' }
)

export const [condSkillPyroContactPath, condSkillPyroContact] = cond(
  key,
  'skillPyroContact'
)
export const skillPyro_atk_ = greaterEq(
  input.asc,
  1,
  equal(
    condAfterSkill,
    'on',
    equal(condSkillPyroContact, 'pyro', datamine.passive1.pyro_atk_)
  )
)
export const [condSkillCryoContactPath, condSkillCryoContact] = cond(
  key,
  'skillCryoContact'
)
export const skillCryo_critRate_ = greaterEq(
  input.asc,
  1,
  equal(
    condAfterSkill,
    'on',
    equal(condSkillCryoContact, 'cryo', datamine.passive1.cryo_critRate_)
  )
)

export const c1AfterSkill_atkSPD_ = greaterEq(
  input.constellation,
  1,
  equal(condAfterSkill, 'on', datamine.constellation1.atkSPD_)
)
export const c1BonusScaling_ = greaterEq(
  input.constellation,
  1,
  infoMut(equal(condAfterSkill, 'on', datamine.constellation1.dmg), {
    name: ct.ch('c1BonusKey'),
    unit: '%',
  })
)

export const [condC2PointsPath, condC2Points] = cond(key, 'c2Points')
export const c2PointsArr = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50]
export const c2AfterSkill_burst_dmg_ = greaterEq(
  input.constellation,
  2,
  equal(
    condAfterSkill,
    'on',
    lookup(
      condC2Points,
      Object.fromEntries(
        c2PointsArr.map((points) => [
          points,
          prod(points, datamine.constellation2.burst_dmg_perPoint),
        ])
      ),
      naught
    )
  )
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    datamine.normal.hitArr.map((arr, i) => [
      i,
      dmgNode('atk', arr, 'normal', undefined, afterSkill_normal_mult_),
    ])
  ),
  charged: {
    dmg: dmgNode(
      'atk',
      datamine.charged.dmg,
      'charged',
      undefined,
      afterSkill_charged_mult_
    ),
  },
  plunging: Object.fromEntries(
    Object.entries(datamine.plunging).map(([key, value]) => [
      key,
      dmgNode(
        'atk',
        value,
        key === 'dmg' ? 'plunging_collision' : 'plunging_impact'
      ),
    ])
  ),
  skill: {
    dmg: dmgNode('atk', datamine.skill.dmg, 'skill'),
  },
  burst: {
    dmg: dmgNode('atk', datamine.burst.dmg, 'burst'),
  },
  passive2: {
    dmg: greaterEq(
      input.asc,
      4,
      customDmgNode(
        prod(
          sum(percent(datamine.passive2.dmg), c1BonusScaling_),
          input.total.atk
        ),
        'elemental',
        { hit: { ele: constant(elementKey) } }
      )
    ),
  },
  constellation6: Object.fromEntries(
    datamine.normal.hitArr.map((arr, i) => [
      i,
      greaterEq(
        input.constellation,
        6,
        equal(
          condAfterSkill,
          'on',
          customDmgNode(
            prod(
              subscript(input.total.autoIndex, arr, { unit: '%' }),
              infoMut(constant(datamine.constellation6.dmg), {
                name: ct.ch('c6Key'),
                unit: '%',
              }),
              input.total.atk,
              afterSkill_normal_mult_
            ),
            'normal',
            {
              hit: {
                ele: constant(elementKey),
              },
            }
          )
        )
      ),
    ])
  ),
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC5,
    burstBoost: burstC3,
    atk_: skillPyro_atk_,
    critRate_: skillCryo_critRate_,
    atkSPD_: c1AfterSkill_atkSPD_,
    burst_dmg_: c2AfterSkill_burst_dmg_,
  },
})
infoMut(dmgFormulas.burst.dmg, { multi: 5 })
