import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  infoMut,
  input,
  lookup,
  min,
  naught,
  percent,
  prod,
  subscript,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  healNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Alyosha' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
      skillParam_gen.auto[++a], // 3.1
      skillParam_gen.auto[++a], // 3.2
      skillParam_gen.auto[++a], // 4
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[++a],
    stam: skillParam_gen.auto[++a][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[++a],
    low: skillParam_gen.auto[++a],
    high: skillParam_gen.auto[++a],
  },
  skill: {
    pressDmg: skillParam_gen.skill[s++],
    holdDmg: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
    markDuration: skillParam_gen.skill[s++][0],
    precisionAtk_: skillParam_gen.skill[s++],
    precisionDuration: skillParam_gen.skill[s++][0],
  },
  burst: {
    fieldDmg: skillParam_gen.burst[b++],
    tugarinDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    heal: skillParam_gen.passive1[0][0],
  },
  passive2: {
    skillBurst_dmg_: skillParam_gen.passive2[0][0],
    maxEnerRech_: skillParam_gen.passive2[1][0],
  },
  passive3: {
    stellarconduct_dmg_: skillParam_gen.passive3![0][0],
  },
  constellation1: {
    energyRegen: skillParam_gen.constellation1[0],
    cd: skillParam_gen.constellation1[1],
  },
  constellation2: {
    durationInc: skillParam_gen.constellation2[0],
  },
  constellation4: {
    heal: skillParam_gen.constellation4[0],
  },
  constellation6: {
    eleMas: skillParam_gen.constellation6[0],
  },
} as const

export const [condSkillPrecisionPath, condSkillPrecision] = cond(
  key,
  'skillPrecision'
)
const skillPrecision = lookup(
  condSkillPrecision,
  {
    1: constant(1),
    2: greaterEq(input.constellation, 6, 2),
  },
  naught
)
export const skillPrecision_atk_disp = infoMut(
  prod(
    skillPrecision,
    subscript(input.total.skillIndex, dm.skill.precisionAtk_)
  ),
  { path: 'atk_', isTeamBuff: true }
)
const skillPrecision_atk_ = equal(
  input.activeCharKey,
  target.charKey,
  skillPrecision_atk_disp
)

export const [condA0StellarRadianceScPath, condA0StellarRadianceSc] = cond(
  key,
  'a0StellarRadianceSc'
)
export const a0Precision_stellarconduct_dmg_disp = infoMut(
  equal(
    condA0StellarRadianceSc,
    'on',
    prod(skillPrecision, dm.passive3.stellarconduct_dmg_)
  ),
  { path: 'stellarconduct_dmg_', isTeamBuff: true }
)
const a0Precision_stellarconduct_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  a0Precision_stellarconduct_dmg_disp
)

const a4_skill_dmg_ = greaterEq(
  input.asc,
  4,
  prod(
    percent(dm.passive2.skillBurst_dmg_),
    min(prod(input.total.enerRech_, 100), dm.passive2.maxEnerRech_)
  )
)
const a4_burst_dmg_ = { ...a4_skill_dmg_ }

export const c6Precision_eleMasDisp = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(condSkillPrecision, '2', dm.constellation6.eleMas)
  ),
  { path: 'eleMas', isTeamBuff: true }
)
const c6Precision_eleMas = equal(
  input.activeCharKey,
  target.charKey,
  c6Precision_eleMasDisp
)

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
  },
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    pressDmg: dmgNode('atk', dm.skill.pressDmg, 'skill'),
    holdDmg: dmgNode('atk', dm.skill.holdDmg, 'skill'),
  },
  burst: {
    fieldDmg: dmgNode('atk', dm.burst.fieldDmg, 'burst'),
    tugarinDmg: dmgNode('atk', dm.burst.tugarinDmg, 'burst'),
  },
  passive1: {
    heal: greaterEq(input.asc, 1, healNode('atk', dm.passive1.heal, 0)),
  },
  passive2: {
    a4_skill_dmg_,
    a4_burst_dmg_,
  },
  constellation4: {
    heal: greaterEq(
      input.constellation,
      4,
      healNode('atk', dm.constellation4.heal, 0)
    ),
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    skill_dmg_: a4_skill_dmg_,
    burst_dmg_: a4_burst_dmg_,
  },
  teamBuff: {
    premod: {
      atk_: skillPrecision_atk_,
      stellarconduct_dmg_: a0Precision_stellarconduct_dmg_,
      eleMas: c6Precision_eleMas,
    },
  },
  flags: {
    radiance: equalStr(condA0StellarRadianceSc, 'on', 'sc'),
  },
})
