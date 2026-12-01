import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  min,
  prod,
  subscript,
  sum,
  tally,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  healNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Gorou' satisfies CharacterKey
const elementKey = 'geo' satisfies ElementKey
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
    aimed: skillParam_gen.auto[a++], // Aimed
    fully: skillParam_gen.auto[a++], // Fully-charged
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    dmg: skillParam_gen.skill[s++],
    defInc: skillParam_gen.skill[s++],
    geo_dmg_: skillParam_gen.skill[s++][0],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg_def: skillParam_gen.burst[b++],
    crystalDmg_def: skillParam_gen.burst[b++],
    crystalHits: 6,
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    def_: skillParam_gen.passive1[0][0],
    duration: skillParam_gen.passive1[1][0],
  },
  passive2: {
    skill_dmgInc: skillParam_gen.passive2[0][0],
    burst_dmgInc: skillParam_gen.passive2[1][0],
  },
  constellation4: {
    heal_def_: skillParam_gen.constellation4[0],
  },
  constellation6: {
    geo_critDMG_: [
      skillParam_gen.constellation6[0],
      skillParam_gen.constellation6[1],
      skillParam_gen.constellation6[2],
      skillParam_gen.constellation6[2],
    ] as number[],
    duration: skillParam_gen.constellation6[3],
  },
} as const

export const [condInFieldPath, condInField] = cond(key, 'inField')
export const skill1_defDisp = infoMut(
  equal(
    condInField,
    'inField',
    greaterEq(
      tally['geo'],
      1,
      subscript(input.total.skillIndex, dm.skill.defInc)
    )
  ),
  { path: 'def' }
)
const skill1_def = equal(input.activeCharKey, target.charKey, skill1_defDisp)
export const skill3_geo_dmg_Disp = infoMut(
  equal(condInField, 'inField', greaterEq(tally['geo'], 3, dm.skill.geo_dmg_)),
  { path: 'geo_dmg_' }
)
const skill3_geo_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  skill3_geo_dmg_Disp
)

export const [condAfterBurstPath, condAfterBurst] = cond(key, 'afterBurst')
export const afterBurst_def_ = greaterEq(
  input.asc,
  1,
  equal(condAfterBurst, 'afterBurst', dm.passive1.def_)
)

export const p2_skill_dmgInc = greaterEq(
  input.asc,
  4,
  prod(input.total.def, dm.passive2.skill_dmgInc)
)
export const p2_burst_dmgInc = greaterEq(
  input.asc,
  4,
  prod(input.total.def, dm.passive2.burst_dmgInc)
)

export const [condAfterSkillBurstPath, condAfterSkillBurst] = cond(
  key,
  'afterSkillBurst'
)
export const c6_geo_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(
    condAfterSkillBurst,
    'afterSkillBurst',
    subscript(sum(min(tally['geo'], 3), -1), dm.constellation6.geo_critDMG_)
  )
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    fully: dmgNode('atk', dm.charged.fully, 'charged', {
      hit: { ele: constant(elementKey) },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
  },
  burst: {
    dmg: dmgNode('def', dm.burst.dmg_def, 'burst'),
    crystalCollapse: dmgNode('def', dm.burst.crystalDmg_def, 'burst'),
  },
  constellation4: {
    heal: greaterEq(
      input.constellation,
      4,
      healNode('def', dm.constellation4.heal_def_, 0)
    ),
  },
}

export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  teamBuff: {
    premod: {
      def: skill1_def,
      geo_dmg_: skill3_geo_dmg_,
      def_: afterBurst_def_,
      geo_critDMG_: c6_geo_critDMG_,
    },
  },
  premod: {
    burstBoost: burstC5,
    skillBoost: skillC3,
    skill_dmgInc: p2_skill_dmgInc,
    burst_dmgInc: p2_burst_dmgInc,
  },
})
infoMut(dmgFormulas.burst.crystalCollapse, { multi: dm.burst.crystalHits })
