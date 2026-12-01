import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  infoMut,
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
  splitScaleDmgNode,
} from './dataUtil'

export const key = 'Dehya' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0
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
    spin: skillParam_gen.auto[a++],
    final: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
    duration: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    indomitableDmg: skillParam_gen.skill[s++],
    rangingDmg: skillParam_gen.skill[s++],
    fieldDmgAtk: skillParam_gen.skill[s++],
    fieldDmgHp: skillParam_gen.skill[s++],
    mitigation: skillParam_gen.skill[s++],
    redmaneMax: skillParam_gen.skill[s++][0],
    fieldDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    fistDmgAtk: skillParam_gen.burst[b++],
    fistDmgHp: skillParam_gen.burst[b++],
    driveDmgAtk: skillParam_gen.burst[b++],
    driveDmgHp: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive2: {
    hpThreshold: skillParam_gen.passive2[0][0],
    initialHeal: skillParam_gen.passive2[1][0],
    dotHeal: skillParam_gen.passive2[2][0],
    dotInterval: skillParam_gen.passive2[3][0],
    duration: skillParam_gen.passive2[4][0],
    cd: skillParam_gen.passive2[5][0],
  },
  c1: {
    hp_: skillParam_gen.constellation1[0],
    skill_dmgInc: skillParam_gen.constellation1[1],
    burst_dmgInc: skillParam_gen.constellation1[2],
  },
  c2: {
    fieldDurationIncrease: skillParam_gen.constellation2[0],
    field_dmg_: skillParam_gen.constellation2[1],
  },
  c4: {
    energyRestore: skillParam_gen.constellation4[0],
    heal: skillParam_gen.constellation4[1],
    cd: skillParam_gen.constellation4[2],
  },
  c6: {
    burst_critRate_: skillParam_gen.constellation6[0],
    burst_critDMG_: skillParam_gen.constellation6[1],
    duration: skillParam_gen.constellation6[2],
    maxDuration: skillParam_gen.constellation6[3],
    maxBurst_critDMG_: skillParam_gen.constellation6[4],
  },
} as const

export const c1_hp_ = greaterEq(input.constellation, 1, dm.c1.hp_)
export const c1_skill_dmgInc = greaterEq(
  input.constellation,
  1,
  prod(percent(dm.c1.skill_dmgInc), input.total.hp)
)
export const c1_burst_dmgInc = greaterEq(
  input.constellation,
  1,
  prod(percent(dm.c1.burst_dmgInc), input.total.hp)
)

export const [condC2InFieldPath, condC2InField] = cond(key, 'c2InField')
export const c2InField_field_dmg_ = infoMut(
  greaterEq(
    input.constellation,
    2,
    equal(condC2InField, 'on', dm.c2.field_dmg_)
  ),
  { unit: '%' }
)

export const c6_burst_critRate_ = greaterEq(
  input.constellation,
  6,
  dm.c6.burst_critRate_
)
export const c6CritStacksArr = range(1, 4)
export const [condC6CritStacksPath, condC6CritStacks] = cond(
  key,
  'c6CritStacks'
)
export const c6CritStacks_burst_critDMG_ = greaterEq(
  input.constellation,
  6,
  lookup(
    condC6CritStacks,
    objKeyMap(c6CritStacksArr, (stack) =>
      prod(stack, percent(dm.c6.burst_critDMG_))
    ),
    naught
  )
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    spin: dmgNode('atk', dm.charged.spin, 'charged'),
    final: dmgNode('atk', dm.charged.final, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    indomitableDmg: dmgNode('atk', dm.skill.indomitableDmg, 'skill'),
    rangingDmg: dmgNode('atk', dm.skill.rangingDmg, 'skill'),
    fieldDmg: splitScaleDmgNode(
      ['atk', 'hp'],
      [dm.skill.fieldDmgAtk, dm.skill.fieldDmgHp],
      'skill',
      { premod: { skill_dmg_: c2InField_field_dmg_ } }
    ),
    redmaneMax: prod(percent(dm.skill.redmaneMax), input.total.hp),
  },
  burst: {
    fistDmg: splitScaleDmgNode(
      ['atk', 'hp'],
      [dm.burst.fistDmgAtk, dm.burst.fistDmgHp],
      'burst'
    ),
    driveDmg: splitScaleDmgNode(
      ['atk', 'hp'],
      [dm.burst.driveDmgAtk, dm.burst.driveDmgHp],
      'burst'
    ),
  },
  passive2: {
    initialHeal: greaterEq(
      input.asc,
      4,
      customHealNode(prod(percent(dm.passive2.initialHeal), input.total.hp))
    ),
    dotHeal: greaterEq(
      input.asc,
      4,
      customHealNode(prod(percent(dm.passive2.dotHeal), input.total.hp))
    ),
  },
  constellation1: {
    c1_skill_dmgInc,
    c1_burst_dmgInc,
  },
  constellation4: {
    heal: greaterEq(
      input.constellation,
      4,
      customHealNode(prod(percent(dm.c4.heal), input.total.hp))
    ),
  },
} as const

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC3,
    skillBoost: skillC5,
    hp_: c1_hp_,
    skill_dmgInc: c1_skill_dmgInc,
    burst_dmgInc: c1_burst_dmgInc,
    burst_critRate_: c6_burst_critRate_,
    burst_critDMG_: c6CritStacks_burst_critDMG_,
  },
})
infoMut(dmgFormulas.passive2.dotHeal, { multi: 5 })
