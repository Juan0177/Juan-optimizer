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
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  shieldElement,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'Xinyan' satisfies CharacterKey
const elementKey = 'pyro' satisfies ElementKey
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
    dmg: skillParam_gen.skill[s++],
    shieldArr: [
      {
        defShield_: skillParam_gen.skill[s++],
        baseShield: skillParam_gen.skill[s++],
      },
      {
        defShield_: skillParam_gen.skill[s++],
        baseShield: skillParam_gen.skill[s++],
      },
      {
        defShield_: skillParam_gen.skill[s++],
        baseShield: skillParam_gen.skill[s++],
      },
    ],
    lvl3Dmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    pressPhysDmg: skillParam_gen.burst[b++],
    dotPyroDmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
    duration: skillParam_gen.burst[b++][0],
  },
  passive2: {
    physical_dmg_: skillParam_gen.passive2[0][0],
  },
  c1: {
    atkSPD_: skillParam_gen.constellation1[0],
    duration: skillParam_gen.constellation1[1],
    cd: skillParam_gen.constellation1[1],
  },
  c2: {
    burstphysical_critRate_: skillParam_gen.constellation2[0],
  },
  c4: {
    physical_enemyRes_: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
  },
  c6: {
    staminaChargedDec_: -skillParam_gen.constellation6[0],
    charged_atkBonus: skillParam_gen.constellation6[1],
  },
} as const

export const [condP2ShieldPath, condP2Shield] = cond(key, 'p2Shield')
export const p2Shield_physical_dmg_Disp = infoMut(
  greaterEq(input.asc, 4, equal(condP2Shield, 'on', dm.passive2.physical_dmg_)),
  { path: 'physical_dmg_' }
)
const p2Shield_physical_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  p2Shield_physical_dmg_Disp
)

export const [condC1CritPath, condC1Crit] = cond(key, 'c1Crit')
export const c1Crit_atkSPD_ = greaterEq(
  input.constellation,
  1,
  equal(condC1Crit, 'on', dm.c1.atkSPD_)
)

export const c2BurstPhysical_critRate_ = infoMut(
  greaterEq(input.constellation, 2, dm.c2.burstphysical_critRate_),
  { unit: '%' }
)

export const [condC4SkillHitPath, condC4SkillHit] = cond(key, 'c4Burst')
export const c4SkillHit_physical_enemyRes_ = greaterEq(
  input.constellation,
  4,
  equal(condC4SkillHit, 'on', dm.c4.physical_enemyRes_)
)

export const c6_staminaChargedDec_ = greaterEq(
  input.constellation,
  6,
  dm.c6.staminaChargedDec_
)
export const [condC6ChargedPath, condC6Charged] = cond(key, 'c6Charged')
export const c6_chargedAtkBonus = greaterEq(
  input.constellation,
  6,
  equal(
    condC6Charged,
    'on',
    prod(input.total.def, percent(dm.c6.charged_atkBonus))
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
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
    ...Object.fromEntries(
      dm.skill.shieldArr.map((data, i) => [
        `normShield${i + 1}`,
        shieldNodeTalent('def', data.defShield_, data.baseShield, 'skill'),
      ])
    ),
    ...Object.fromEntries(
      dm.skill.shieldArr.map((data, i) => [
        `pyroShield${i + 1}`,
        shieldElement(
          elementKey,
          shieldNodeTalent('def', data.defShield_, data.baseShield, 'skill')
        ),
      ])
    ),
    lvl3Dmg: dmgNode('atk', dm.skill.lvl3Dmg, 'skill'),
  },
  burst: {
    pressPhysDmg: dmgNode('atk', dm.burst.pressPhysDmg, 'burst', {
      hit: { ele: constant('physical') },
      premod: {
        burst_critRate_: c2BurstPhysical_critRate_,
      },
    }),
    dotPyroDmg: dmgNode('atk', dm.burst.dotPyroDmg, 'burst'),
  },
} as const

export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  teamBuff: {
    premod: {
      physical_dmg_: p2Shield_physical_dmg_,
      physical_enemyRes_: c4SkillHit_physical_enemyRes_,
    },
  },
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    atkSPD_: c1Crit_atkSPD_,
    staminaChargedDec_: c6_staminaChargedDec_,
    atk: c6_chargedAtkBonus,
  },
})
