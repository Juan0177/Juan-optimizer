import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  infoMut,
  input,
  min,
  percent,
  prod,
  target,
} from '@genshin-optimizer/gi/wr'
import { charNames } from '../names'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Dori' satisfies CharacterKey
export const elementKey = 'electro' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]
const ct = charNames(key)

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2.1
      skillParam_gen.auto[a++], // 2.2
      skillParam_gen.auto[a++], // 3
    ],
  },
  charged: {
    spinningDmg: skillParam_gen.auto[a++],
    finalDmg: skillParam_gen.auto[a++],
    stamina: skillParam_gen.auto[a++][0],
    duration: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    shotDmg: skillParam_gen.skill[s++],
    roundDmg: skillParam_gen.skill[s++],
    numRounds: 2,
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    connectorDmg: skillParam_gen.burst[b++],
    healMult: skillParam_gen.burst[b++],
    healBase: skillParam_gen.burst[b++],
    energyRegen: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    cdRed: skillParam_gen.passive1[0][0],
    cd: skillParam_gen.passive1[1][0],
  },
  passive2: {
    energyRegen: skillParam_gen.passive2[0][0],
    maxEnergyRegen: skillParam_gen.passive2[1][0],
  },
  constellation1: {
    addlRounds: 1,
  },
  constellation2: {
    toopDmg: skillParam_gen.constellation2[0],
  },
  constellation4: {
    hpThresh: 50,
    energyThresh: 50,
    incHeal_: skillParam_gen.constellation4[0],
    enerRech_: skillParam_gen.constellation4[1],
  },
  constellation6: {
    infusionDuration: skillParam_gen.constellation6[0],
    heal_: skillParam_gen.constellation6[1],
    cd: 0.1,
  },
} as const

export const [condC4BelowHpPath, condC4BelowHp] = cond(key, 'c4BelowHp')
export const [condC4BelowEnerPath, condC4BelowEner] = cond(key, 'c4BelowEner')
export const c4BelowHp_incHeal_disp = infoMut(
  greaterEq(
    input.constellation,
    4,
    equal(condC4BelowHp, 'belowHp', dm.constellation4.incHeal_)
  ),
  { path: 'incHeal_' }
)
const c4BelowHp_incHeal_ = equal(
  input.activeCharKey,
  target.charKey,
  c4BelowHp_incHeal_disp
)
export const c4BelowEner_enerRech_disp = infoMut(
  greaterEq(
    input.constellation,
    4,
    equal(condC4BelowEner, 'belowEner', dm.constellation4.enerRech_)
  ),
  { path: 'enerRech_' }
)
const c4BelowEner_enerRech_ = equal(
  input.activeCharKey,
  target.charKey,
  c4BelowEner_enerRech_disp
)

export const [condC6AfterSkillPath, condC6AfterSkill] = cond(
  key,
  'c6AfterSkill'
)
const c6AfterSkill_infusion = greaterEqStr(
  input.constellation,
  6,
  equalStr(condC6AfterSkill, 'on', elementKey)
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    spinningDmg: dmgNode('atk', dm.charged.spinningDmg, 'charged'),
    finalDmg: dmgNode('atk', dm.charged.finalDmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    shotDmg: dmgNode('atk', dm.skill.shotDmg, 'skill'),
    roundDmg: dmgNode('atk', dm.skill.roundDmg, 'skill'),
  },
  burst: {
    connectorDmg: dmgNode('atk', dm.burst.connectorDmg, 'burst'),
    heal: healNodeTalent('hp', dm.burst.healMult, dm.burst.healBase, 'burst'),
  },
  passive2: {
    energyRegen: greaterEq(
      input.asc,
      4,
      min(
        prod(constant(dm.passive2.energyRegen), input.total.enerRech_),
        constant(dm.passive2.maxEnergyRegen)
      )
    ),
  },
  constellation2: {
    dmg: greaterEq(
      input.constellation,
      2,
      customDmgNode(
        prod(
          infoMut(percent(dm.constellation2.toopDmg), {
            name: ct.ch('c2MultiplierKey_'),
          }),
          input.total.atk
        ),
        'elemental',
        { hit: { ele: constant(elementKey) } }
      )
    ),
  },
  constellation6: {
    heal: greaterEq(
      input.constellation,
      6,
      equal(
        condC6AfterSkill,
        'on',
        customHealNode(prod(percent(dm.constellation6.heal_), input.total.hp))
      )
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
  infusion: {
    overridableSelf: c6AfterSkill_infusion, // This might end up being non-overridable, though I doubt it
  },
  teamBuff: {
    premod: {
      incHeal_: c4BelowHp_incHeal_,
      enerRech_: c4BelowEner_enerRech_,
    },
  },
})
infoMut(dmgFormulas.constellation6.heal, { variant: 'heal' })
infoMut(dmgFormulas.burst.heal, { variant: 'heal' })
