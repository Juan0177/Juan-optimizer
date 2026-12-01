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
  percent,
  prod,
  sum,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  shieldElement,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'Candace' satisfies CharacterKey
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
    shield_hp_: skillParam_gen.skill[s++],
    shield_base: skillParam_gen.skill[s++],
    basic_dmg: skillParam_gen.skill[s++],
    charged_dmg: skillParam_gen.skill[s++],
    pressCd: skillParam_gen.skill[s++][0],
    holdCd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skill_dmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    dmg_bonus_: skillParam_gen.burst[b++][0],
    wave_dmg: skillParam_gen.burst[b++],
    num_waves: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    cost: skillParam_gen.burst[b++][0],
  },
  passive2: {
    normalEle_dmg_: skillParam_gen.passive2[0][0],
  },
  constellation1: {
    durationInc: skillParam_gen.constellation1[0],
  },
  constellation2: {
    hp_: skillParam_gen.constellation2[0],
    duration: skillParam_gen.constellation2[1],
  },
  constellation6: {
    dmg: skillParam_gen.constellation6[0],
    cd: skillParam_gen.constellation6[1],
  },
} as const

export const [condAfterBurstPath, condAfterBurst] = cond(key, 'afterBurst')
export const normalEle_dmg_ = equal(
  condAfterBurst,
  'on',
  percent(dm.burst.dmg_bonus_),
  { path: 'normalEle_dmg_' }
)

const hydroInfusion = equalStr(
  condAfterBurst,
  'on',
  lookup(
    target.weaponType,
    {
      sword: constant('hydro'),
      claymore: constant('hydro'),
      polearm: constant('hydro'),
    },
    constant('')
  )
)

export const a4_normalEle_dmg_ = infoMut(
  greaterEq(
    input.asc,
    4,
    equal(
      condAfterBurst,
      'on',
      prod(percent(dm.passive2.normalEle_dmg_), input.total.hp, 1 / 1000)
    )
  ),
  { path: 'normalEle_dmg_' }
)

export const [condC2AfterSkillHitPath, condC2AfterSkillHit] = cond(
  key,
  'c2AfterSkillHit'
)
export const c2_hp_ = greaterEq(
  input.constellation,
  2,
  equal(condC2AfterSkillHit, 'on', percent(dm.constellation2.hp_))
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
    shield: shieldNodeTalent(
      'hp',
      dm.skill.shield_hp_,
      dm.skill.shield_base,
      'skill'
    ),
    hydroShield: shieldElement(
      'hydro',
      shieldNodeTalent('hp', dm.skill.shield_hp_, dm.skill.shield_base, 'skill')
    ),
    basicDmg: dmgNode('hp', dm.skill.basic_dmg, 'skill'),
    chargedDmg: dmgNode('hp', dm.skill.charged_dmg, 'skill'),
  },
  burst: {
    skillDmg: dmgNode('hp', dm.burst.skill_dmg, 'burst'),
    waveDmg: dmgNode('hp', dm.burst.wave_dmg, 'burst'),
  },
  passive2: {
    normalEle_dmg_: a4_normalEle_dmg_,
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(percent(dm.constellation6.dmg), input.total.hp),
        'burst'
      )
    ),
  },
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC3,
    skillBoost: skillC5,
    hp_: c2_hp_,
  },
  teamBuff: {
    premod: {
      normalEle_dmg_: sum(normalEle_dmg_, a4_normalEle_dmg_),
    },
    infusion: {
      team: hydroInfusion,
    },
  },
})
