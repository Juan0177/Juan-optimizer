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
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'SangonomiyaKokomi' satisfies CharacterKey
const elementKey = 'hydro' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  c6i = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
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
    heal_: skillParam_gen.skill[s++],
    heal: skillParam_gen.skill[s++],
    dmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    heal_: skillParam_gen.burst[b++],
    heal: skillParam_gen.burst[b++],
    nBonus_: skillParam_gen.burst[b++],
    cBonus_: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
    sBonus_: skillParam_gen.burst[b++],
  },
  p: {
    heal_: 0.25,
    critRate_: -1,
  },
  p2: {
    heal_ratio_: skillParam_gen.passive2[0][0],
  },
  c1: {
    hp_: skillParam_gen.constellation1[0],
  },
  c2: {
    s_heal_: skillParam_gen.constellation2[1],
    nc_heal_: skillParam_gen.constellation2[2],
  },
  c4: {
    atkSPD_: skillParam_gen.constellation4[0],
    energy: skillParam_gen.constellation4[1],
  },
  c6: {
    hp_: skillParam_gen.constellation6[c6i++],
    hydro_: skillParam_gen.constellation6[c6i++],
    duration: skillParam_gen.constellation6[c6i++],
  },
} as const

export const [condBurstPath, condBurst] = cond(key, 'burst')
export const [condC2Path, condC2] = cond(key, 'c2')
export const [condC6Path, condC6] = cond(key, 'c6')

export const burstNormalDmgInc = equal(
  condBurst,
  'on',
  prod(
    sum(
      subscript(input.total.burstIndex, dm.burst.nBonus_, { unit: '%' }),
      greaterEq(
        input.asc,
        4,
        prod(percent(dm.p2.heal_ratio_), input.premod.heal_)
      )
    ),
    input.premod.hp
  ),
  { variant: 'invalid' }
)
export const burstChargedDmgInc = equal(
  condBurst,
  'on',
  prod(
    sum(
      subscript(input.total.burstIndex, dm.burst.cBonus_, { unit: '%' }),
      greaterEq(
        input.asc,
        4,
        prod(percent(dm.p2.heal_ratio_), input.premod.heal_)
      )
    ),
    input.premod.hp
  ),
  { variant: 'invalid' }
)
export const burstSkillDmgInc = equal(
  condBurst,
  'on',
  prod(
    subscript(input.total.burstIndex, dm.burst.sBonus_, { unit: '%' }),
    input.premod.hp
  )
)

export const passiveHeal_ = constant(dm.p.heal_)
export const passiveCritRate_ = constant(dm.p.critRate_)
export const c2SkillHeal = greaterEq(
  input.constellation,
  2,
  equal(condC2, 'on', prod(percent(dm.c2.s_heal_), input.total.hp))
)
export const c2BurstHeal = greaterEq(
  input.constellation,
  2,
  equal(condC2, 'on', prod(percent(dm.c2.nc_heal_), input.total.hp))
)
// C4: Normal Attack SPD +10% while she wears the Ceremonial Garment
export const c4AtkSpd_ = greaterEq(
  input.constellation,
  4,
  equal(condBurst, 'on', dm.c4.atkSPD_)
)
export const c6Hydro_ = greaterEq(
  input.constellation,
  6,
  equal(condC6, 'on', dm.c6.hydro_)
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
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
    heal: healNodeTalent('hp', dm.skill.heal_, dm.skill.heal, 'skill', {
      premod: { healInc: c2SkillHeal },
    }),
  },
  burst: {
    dmg: dmgNode('hp', dm.burst.dmg, 'burst'),
    heal: healNodeTalent('hp', dm.burst.heal_, dm.burst.heal, 'burst', {
      premod: { healInc: c2BurstHeal },
    }),
  },
  // (the rotation engine's heals for a member at 50% HP or less: C2's bonus included, whatever
  // the switch says)
  constellation2: {
    skillHeal: greaterEq(
      input.constellation,
      2,
      healNodeTalent('hp', dm.skill.heal_, dm.skill.heal, 'skill', {
        premod: { healInc: prod(percent(dm.c2.s_heal_), input.total.hp) },
      })
    ),
    burstHeal: greaterEq(
      input.constellation,
      2,
      healNodeTalent('hp', dm.burst.heal_, dm.burst.heal, 'burst', {
        premod: { healInc: prod(percent(dm.c2.nc_heal_), input.total.hp) },
      })
    ),
  },
  constellation1: {
    dmg: greaterEq(
      input.constellation,
      1,
      customDmgNode(prod(input.total.hp, percent(dm.c1.hp_)), 'elemental', {
        hit: { ele: constant(elementKey) },
      })
    ),
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
    heal_: passiveHeal_,
    critRate_: passiveCritRate_,
    atkSPD_: c4AtkSpd_,
    hydro_dmg_: c6Hydro_,
    normal_dmgInc: burstNormalDmgInc,
    charged_dmgInc: burstChargedDmgInc,
    skill_dmgInc: burstSkillDmgInc,
  },
})
infoMut(dmgFormulas.burst.heal, { variant: 'heal' })
