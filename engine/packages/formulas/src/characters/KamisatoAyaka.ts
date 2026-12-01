import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  equalStr,
  greaterEq,
  infoMut,
  input,
  percent,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'KamisatoAyaka' satisfies CharacterKey
export const elementKey = 'cryo' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  sp = 0,
  p1 = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
      skillParam_gen.auto[a++], // 4x3
      skillParam_gen.auto[a++], // 5
    ],
  },
  charged: {
    dmg1: skillParam_gen.auto[a++], // 1x3
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    press: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    cutDmg: skillParam_gen.burst[b++],
    bloomDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  sprint: {
    active_stam: skillParam_gen?.sprint?.[sp++]?.[0],
    drain_stam: skillParam_gen?.sprint?.[sp++]?.[0],
    duration: skillParam_gen?.sprint?.[sp++]?.[0],
  },
  passive1: {
    dmg_bonus: skillParam_gen.passive1[p1++][0],
    duration: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    stamina: skillParam_gen.passive2[p2++][0],
    cryo: skillParam_gen.passive2[p2++][0],
    duration: skillParam_gen.passive2[p2++][0],
  },
  constellation2: {
    snowflake: skillParam_gen.constellation2[0],
  },
  constellation4: {
    def_red: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
  },
  constellation6: {
    cd: skillParam_gen.constellation6[0],
    charged_bonus: skillParam_gen.constellation6[1],
  },
} as const

export const [condAfterSprintPath, condAfterSprint] = cond(key, 'afterSprint')
export const afterSprintInfusion = equalStr(
  'afterSprint',
  condAfterSprint,
  elementKey
)

export const [condAfterSkillA1Path, condAfterSkillA1] = cond(
  key,
  'afterSkillA1'
)
export const a1NormDmg_ = greaterEq(
  input.asc,
  1,
  equal('afterSkill', condAfterSkillA1, percent(dm.passive1.dmg_bonus))
)
export const a1ChargedDmg_ = greaterEq(
  input.asc,
  1,
  equal('afterSkill', condAfterSkillA1, percent(dm.passive1.dmg_bonus), {
    path: 'charged_dmg_',
  })
)

export const [condAfterApplySprintPath, condAfterApplySprint] = cond(
  key,
  'afterApplySprint'
)
export const afterApplySprintCryo = greaterEq(
  input.asc,
  4,
  equal('afterApplySprint', condAfterApplySprint, percent(dm.passive2.cryo))
)

export const [condAfterBurstPath, condAfterBurst] = cond(key, 'afterBurst')
export const afterBurst = greaterEq(
  input.constellation,
  4,
  equal('c4', condAfterBurst, dm.constellation4.def_red)
)

export const [condC6Path, condC6] = cond(key, 'C6')
export const c6ChargedDmg_ = greaterEq(
  input.constellation,
  6,
  equal('c6', condC6, dm.constellation6.charged_bonus),
  { path: 'charged_dmg_' }
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg1: dmgNode('atk', dm.charged.dmg1, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    press: dmgNode('atk', dm.skill.press, 'skill'),
  },
  burst: {
    cutting: dmgNode('atk', dm.burst.cutDmg, 'burst'),
    bloom: dmgNode('atk', dm.burst.bloomDmg, 'burst'),
  },
  constellation2: {
    dmg: greaterEq(
      input.constellation,
      2,
      dmgNode(
        'atk',
        dm.burst.cutDmg,
        'burst',
        undefined,
        percent(dm.constellation2.snowflake)
      )
    ),
    bloom: greaterEq(
      input.constellation,
      2,
      dmgNode(
        'atk',
        dm.burst.bloomDmg,
        'burst',
        undefined,
        percent(dm.constellation2.snowflake)
      )
    ),
  },
}
export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  teamBuff: {
    premod: {
      enemyDefRed_: afterBurst,
    },
  },
  infusion: {
    overridableSelf: afterSprintInfusion,
  },
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
    normal_dmg_: a1NormDmg_,
    charged_dmg_: sum(a1ChargedDmg_, c6ChargedDmg_),
    cryo_dmg_: afterApplySprintCryo,
  },
})
infoMut(dmgFormulas.charged.dmg1, { multi: 3 })
infoMut(dmgFormulas.burst.cutting, { multi: 19 })
infoMut(dmgFormulas.constellation2.dmg, { multi: 38 })
infoMut(dmgFormulas.constellation2.bloom, { multi: 2 })
