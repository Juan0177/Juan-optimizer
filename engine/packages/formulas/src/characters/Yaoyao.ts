import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  input,
  min,
  percent,
  prod,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Yaoyao' satisfies CharacterKey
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
    heal_hp_: skillParam_gen.skill[s++],
    heal_base: skillParam_gen.skill[s++],
    throwDuration: skillParam_gen.skill[s++][0],
    radishDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    radish_dmg: skillParam_gen.burst[b++],
    radish_heal_hp: skillParam_gen.burst[b++],
    radish_heal_flat: skillParam_gen.burst[b++],
    skill_dmg: skillParam_gen.burst[b++],
    dendro_res_: skillParam_gen.burst[b++][0],
    moveSPD_: 0.15,
    legacyDuration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    cost: skillParam_gen.burst[b++][0],
  },
  // passive1: {
  //   cd: skillParam_gen.passive1[0][0]
  // },
  passive2: {
    cd: skillParam_gen.passive2[0][0],
    heal_hp: skillParam_gen.passive2[1][0],
    duration: skillParam_gen.passive2[2][0],
  },
  constellation1: {
    duration: skillParam_gen.constellation1[0],
    dendro_dmg_: skillParam_gen.constellation1[1],
    staminaRestore: skillParam_gen.constellation1[2],
    cd: skillParam_gen.constellation1[3],
  },
  constellation2: {
    energyRegen: skillParam_gen.constellation2[0],
    cd: skillParam_gen.constellation2[1],
  },
  constellation4: {
    eleMas_Hp: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
    maxEleMas: skillParam_gen.constellation4[2],
  },
  constellation6: {
    dmg: skillParam_gen.constellation6[0],
    heal_hp: skillParam_gen.constellation6[1],
  },
} as const

export const [condAdeptalLegacyPath, condAdeptalLegacy] = cond(
  key,
  'adeptalLegacy'
)
export const adeptalLegacy_dendro_res_ = equal(
  condAdeptalLegacy,
  'on',
  dm.burst.dendro_res_
)
export const adeptalLegacy_moveSPD_ = equal(
  condAdeptalLegacy,
  'on',
  dm.burst.moveSPD_
)

export const [condC1ExplodePath, condC1Explode] = cond(key, 'c1Explode')
export const c1Explode_dendro_dmg_disp = greaterEq(
  input.constellation,
  1,
  equal(condC1Explode, 'on', dm.constellation1.dendro_dmg_),
  { path: 'dendro_dmg_', isTeamBuff: true }
)
const c1Explode_dendro_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  c1Explode_dendro_dmg_disp
)

export const [condC4AfterSkillBurstPath, condC4AfterSkillBurst] = cond(
  key,
  'c4AfterSkillBurst'
)
export const c4AfterSkillBurst_eleMas = greaterEq(
  input.constellation,
  4,
  equal(
    condC4AfterSkillBurst,
    'on',
    min(
      prod(percent(dm.constellation4.eleMas_Hp), input.premod.hp),
      dm.constellation4.maxEleMas
    )
  )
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
    heal: healNodeTalent('hp', dm.skill.heal_hp_, dm.skill.heal_base, 'skill'),
  },
  burst: {
    skillDmg: dmgNode('atk', dm.burst.skill_dmg, 'burst'),
    radish: dmgNode('atk', dm.burst.radish_dmg, 'burst'),
    radishHeal: healNodeTalent(
      'hp',
      dm.burst.radish_heal_hp,
      dm.burst.radish_heal_flat,
      'burst'
    ),
  },
  passive2: {
    heal: greaterEq(
      input.asc,
      4,
      customHealNode(prod(percent(dm.passive2.heal_hp), input.total.hp))
    ),
  },
  constellation4: {
    eleMas: c4AfterSkillBurst_eleMas,
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(percent(dm.constellation6.dmg), input.total.atk),
        'elemental',
        // (a polearm user's 'elemental' hit would otherwise be inferred Physical)
        { hit: { ele: constant('dendro') } }
      )
    ),
    heal: greaterEq(
      input.constellation,
      6,
      customHealNode(prod(percent(dm.constellation6.heal_hp), input.total.hp))
    ),
  },
}

export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    dendro_res_: adeptalLegacy_dendro_res_,
    moveSPD_: adeptalLegacy_moveSPD_,
  },
  total: {
    eleMas: c4AfterSkillBurst_eleMas,
  },
  teamBuff: {
    premod: {
      dendro_dmg_: c1Explode_dendro_dmg_,
    },
  },
})
