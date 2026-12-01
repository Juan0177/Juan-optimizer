import { range } from '@genshin-optimizer/common/util'
import { absorbableEle, type CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  greaterEq,
  infoMut,
  input,
  lookup,
  min,
  naught,
  percent,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Sayu' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[0], // 1
      skillParam_gen.auto[1], // 2
      skillParam_gen.auto[2], // 3x2
      skillParam_gen.auto[4], // 4
    ],
  },
  charged: {
    spin: skillParam_gen.auto[5],
    final: skillParam_gen.auto[6],
    stamina: skillParam_gen.auto[7][0],
    duration: skillParam_gen.auto[8][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[9],
    low: skillParam_gen.auto[10],
    high: skillParam_gen.auto[11],
  },
  skill: {
    wheelDmg: skillParam_gen.skill[s++],
    eleWheelDmg: skillParam_gen.skill[s++],
    kickPressDmg: skillParam_gen.skill[s++],
    kickHoldDmg: skillParam_gen.skill[s++],
    eleKickDmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    cdMin: skillParam_gen.skill[s++][0],
    cdMax: skillParam_gen.skill[s++][0],
  },
  burst: {
    pressDmg: skillParam_gen.burst[b++],
    pressBaseHeal: skillParam_gen.burst[b++],
    pressAtkHeal: skillParam_gen.burst[b++],
    darumaDmg: skillParam_gen.burst[b++],
    darumaBaseHeal: skillParam_gen.burst[b++],
    darumaAtkHeal: skillParam_gen.burst[b++],
    darumaHits: 7,
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    baseHeal: skillParam_gen.passive1[0][0],
    emHeal: skillParam_gen.passive1[1][0],
    cd: skillParam_gen.passive1[2][0],
  },
  passive2: {
    nearHeal: skillParam_gen.passive2[0][0],
  },
  constellation2: {
    dmgInc: skillParam_gen.constellation2[0],
    maxStacks: skillParam_gen.constellation2[1],
  },
  constellation4: {
    ener: skillParam_gen.constellation4[0],
    cd: skillParam_gen.constellation4[1],
  },
  constellation6: {
    darumaDmgInc: skillParam_gen.constellation6[0],
    maxStacks:
      skillParam_gen.constellation6[1] / skillParam_gen.constellation6[0],
    darumaHealInc: skillParam_gen.constellation6[2],
  },
} as const

export const [condSkillAbsorptionPath, condSkillAbsorption] = cond(
  key,
  'skillAbsorption'
)

export const [condC2SkillStackPath, condC2SkillStack] = cond(
  key,
  'c2SkillStack'
)
export const c2_kickPressDmg_ = infoMut(
  greaterEq(input.constellation, 2, percent(dm.constellation2.dmgInc)),
  { unit: '%' }
)
export const c2_kickDmg_ = greaterEq(
  input.constellation,
  2,
  lookup(
    condC2SkillStack,
    Object.fromEntries(
      range(1, dm.constellation2.maxStacks).map((stack) => [
        stack,
        prod(stack, percent(dm.constellation2.dmgInc)),
      ])
    ),
    naught
  )
)

export const c6_daruma_dmg_inc = infoMut(
  greaterEq(
    input.constellation,
    6,
    prod(
      min(input.total.eleMas, dm.constellation6.maxStacks),
      dm.constellation6.darumaDmgInc,
      input.total.atk
    )
  ),
  { variant: 'anemo' }
)
export const c6_daruma_heal_inc = infoMut(
  greaterEq(
    input.constellation,
    6,
    prod(
      min(input.total.eleMas, dm.constellation6.maxStacks),
      dm.constellation6.darumaHealInc
    )
  ),
  { variant: 'heal' }
)
// Using customHealNode so I can have healInc
const darumaHeal = customHealNode(
  sum(
    prod(
      subscript(input.total.burstIndex, dm.burst.darumaAtkHeal, { unit: '%' }),
      input.total.atk
    ),
    subscript(input.total.burstIndex, dm.burst.darumaBaseHeal),
    c6_daruma_heal_inc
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
    wheelDmg: dmgNode('atk', dm.skill.wheelDmg, 'skill'),
    kickPressDmg: dmgNode('atk', dm.skill.kickPressDmg, 'skill', {
      premod: { skill_dmg_: c2_kickPressDmg_ },
    }),
    kickHoldDmg: dmgNode('atk', dm.skill.kickHoldDmg, 'skill', {
      premod: { skill_dmg_: c2_kickDmg_ },
    }),
    eleWheelDmg: lookup(
      condSkillAbsorption,
      Object.fromEntries(
        absorbableEle.map((eleKey) => [
          eleKey,
          dmgNode('atk', dm.skill.eleWheelDmg, 'skill', {
            hit: { ele: constant(eleKey) },
          }),
        ])
      ),
      naught
    ),
    eleKickDmg: lookup(
      condSkillAbsorption,
      Object.fromEntries(
        absorbableEle.map((eleKey) => [
          eleKey,
          dmgNode('atk', dm.skill.eleKickDmg, 'skill', {
            hit: { ele: constant(eleKey) },
            premod: { skill_dmg_: c2_kickDmg_ },
          }),
        ])
      ),
      naught
    ),
  },
  burst: {
    pressDmg: dmgNode('atk', dm.burst.pressDmg, 'burst'),
    pressHeal: healNodeTalent(
      'atk',
      dm.burst.pressAtkHeal,
      dm.burst.pressBaseHeal,
      'burst'
    ),
    darumaDmg: dmgNode('atk', dm.burst.darumaDmg, 'burst', {
      premod: { burst_dmgInc: c6_daruma_dmg_inc },
    }),
    darumaHeal,
  },
  passive1: {
    heal: greaterEq(
      input.asc,
      1,
      customHealNode(
        sum(dm.passive1.baseHeal, prod(dm.passive1.emHeal, input.total.eleMas))
      )
    ),
  },
  passive2: {
    extraHeal: greaterEq(
      input.asc,
      4,
      prod(darumaHeal, percent(dm.passive2.nearHeal))
    ),
  },
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC5,
    burstBoost: burstC3,
  },
})
infoMut(dmgFormulas.passive2.extraHeal, { variant: 'heal' })
