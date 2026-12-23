import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  infoMut,
  input,
  lookup,
  naught,
  one,
  percent,
  sum,
  tally,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { charNames } from '../names'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'Navia' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]
const ct = charNames(key)

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3x3
      skillParam_gen.auto[a++], // 4
    ],
  },
  charged: {
    cyclicDmg: skillParam_gen.auto[a++],
    finalDmg: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
    duration: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    baseShardDmg: skillParam_gen.skill[s++],
    addlCharge_dmg_: skillParam_gen.skill[s++][0],
    shrapnelDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
    bladeDmg: skillParam_gen.skill[s++],
    bladeInterval: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    supportDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    auto_dmg_: skillParam_gen.passive1[0][0],
    duration: skillParam_gen.passive1[1][0],
  },
  passive2: {
    atk_: skillParam_gen.passive2[0][0],
  },
  constellation1: {
    energyRegen: skillParam_gen.constellation1[0],
    cdReduction: skillParam_gen.constellation1[1],
  },
  constellation2: {
    critRate_: skillParam_gen.constellation2[0],
  },
  constellation4: {
    geo_enemyRes_: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
  },
  constellation6: {
    shot_critDMG_: skillParam_gen.constellation6[0],
  },
} as const

export const skillChargesArr = range(1, 6)
export const [condSkillChargesPath, condSkillCharges] = cond(
  key,
  'skillCharges'
)
export const skillShotsFired = lookup(
  condSkillCharges,
  {
    1: constant(7),
    2: constant(9),
    3: constant(11),
    4: constant(11),
    5: constant(11),
    6: constant(11),
  },
  constant(5)
)
const shotsHitArr = range(1, 11) as Array<
  1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11
>
const shotsHit_mult_map = {
  1: 0,
  2: 0.05,
  3: 0.1,
  4: 0.15,
  5: 0.2,
  6: 0.36,
  7: 0.4,
  8: 0.6,
  9: 0.66,
  10: 0.9,
  11: 1,
}
export const [condShotsHitPath, condShotsHit] = cond(key, 'shotsHit')
export const shotsHit_shot_mult_ = lookup(
  condShotsHit,
  objKeyMap(shotsHitArr, (shot) =>
    greaterEq(skillShotsFired, shot, percent(shotsHit_mult_map[shot]))
  ),
  naught
)
export const excessSkillCharges_skill_dmg_ = lookup(
  condSkillCharges,
  objKeyMap(skillChargesArr, (charge) =>
    charge > 3 ? constant((charge - 3) * dm.skill.addlCharge_dmg_) : naught
  ),
  naught
)

export const [condA1AfterSkillPath, condA1AfterSkill] = cond(
  key,
  'a1AfterSkill'
)
const a1AfterSkillInfusion = greaterEqStr(
  input.asc,
  1,
  equalStr(condA1AfterSkill, 'on', constant('geo'))
)
const a1AfterSkill_auto_dmg_ = greaterEq(
  input.asc,
  1,
  equal(condA1AfterSkill, 'on', dm.passive1.auto_dmg_)
)
export const a1AfterSkill_normal_dmg_ = { ...a1AfterSkill_auto_dmg_ }
export const a1AfterSkill_charged_dmg_ = { ...a1AfterSkill_auto_dmg_ }
export const a1AfterSkill_plunging_dmg_ = { ...a1AfterSkill_auto_dmg_ }

const a4ElementArr = ['pyro', 'electro', 'cryo', 'hydro']
const numTeammates = sum(
  ...a4ElementArr.map((ele) => tally[ele as keyof typeof tally])
)
export const a4Element_atk_ = greaterEq(
  input.asc,
  4,
  threshold(
    numTeammates,
    2,
    dm.passive2.atk_ * 2,
    greaterEq(numTeammates, 1, dm.passive2.atk_)
  )
)

export const c2Shot_critRate_ = infoMut(
  greaterEq(
    input.constellation,
    2,
    lookup(
      condSkillCharges,
      objKeyMap(skillChargesArr, (charge) =>
        percent(Math.min(charge, 3) * dm.constellation2.critRate_)
      ),
      naught
    )
  ),
  { unit: '%' }
)

export const [condC4AfterBurstHitPath, condC4AfterBurstHit] = cond(
  key,
  'c4AfterBurstHit'
)
export const c4AfterBurstHit_geo_enemyRes_ = greaterEq(
  input.constellation,
  4,
  equal(condC4AfterBurstHit, 'on', -dm.constellation4.geo_enemyRes_)
)

export const c6Shot_critDMG_ = infoMut(
  greaterEq(
    input.constellation,
    6,
    lookup(
      condSkillCharges,
      objKeyMap(skillChargesArr, (charge) =>
        charge > 3
          ? percent((charge - 3) * dm.constellation6.shot_critDMG_)
          : naught
      ),
      naught
    )
  ),
  { unit: '%' }
)

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
  },
  charged: {
    cyclicDmg: dmgNode('atk', dm.charged.cyclicDmg, 'charged'),
    finalDmg: dmgNode('atk', dm.charged.finalDmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    totalShardDmg: dmgNode(
      'atk',
      dm.skill.baseShardDmg,
      'skill',
      {
        premod: {
          skill_critRate_: c2Shot_critRate_,
          skill_critDMG_: c6Shot_critDMG_,
        },
      },
      infoMut(sum(shotsHit_shot_mult_, one), {
        name: ct.ch('shot_mult_'),
        asConst: true,
        unit: '%',
      })
    ),
    bladeDmg: dmgNode('atk', dm.skill.bladeDmg, 'skill', {
      premod: {
        skill_critRate_: c2Shot_critRate_,
        skill_critDMG_: c6Shot_critDMG_,
      },
      hit: { reaction: constant('') },
    }),
  },
  burst: {
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
    supportDmg: dmgNode('atk', dm.burst.supportDmg, 'burst'),
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    normal_dmg_: a1AfterSkill_normal_dmg_,
    charged_dmg_: a1AfterSkill_charged_dmg_,
    plunging_dmg_: a1AfterSkill_plunging_dmg_,
    atk_: a4Element_atk_,
    skill_dmg_: excessSkillCharges_skill_dmg_,
  },
  infusion: {
    nonOverridableSelf: a1AfterSkillInfusion,
  },
  teamBuff: {
    premod: {
      geo_enemyRes_: c4AfterBurstHit_geo_enemyRes_,
    },
  },
})
