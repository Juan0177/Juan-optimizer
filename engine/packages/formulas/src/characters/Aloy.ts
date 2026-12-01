import { range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  compareEq,
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  naught,
  percent,
  subscript,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'Aloy' satisfies CharacterKey
const elementKey = 'cryo' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p1 = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1.1
      skillParam_gen.auto[a++], // 1.2
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
      skillParam_gen.auto[a++], // 4
    ],
  },
  charged: {
    aimed: skillParam_gen.auto[a++],
    aimedCharged: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    freezeBombDmg: skillParam_gen.skill[s++],
    chillWaterBomblets: skillParam_gen.skill[s++],
    atkDecrease: skillParam_gen.skill[s++],
    atkDecreaseDuration: skillParam_gen.skill[s++][0],
    coilNormalDmgBonus1: skillParam_gen.skill[s++],
    coilNormalDmgBonus2: skillParam_gen.skill[s++],
    coilNormalDmgBonus3: skillParam_gen.skill[s++],
    rushingNormalDmgBonus: skillParam_gen.skill[s++],
    rushingDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    atkInc: 0.16,
    teamAtkInc: skillParam_gen.passive1[p1++][0],
    duration: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    cryoDmgBonus: skillParam_gen.passive2[p2++][0],
  },
} as const

export const [condCoilPath, condCoil] = cond(key, 'coil')
export const normal_dmg_ = lookup(
  condCoil,
  {
    coil1: subscript(input.total.skillIndex, dm.skill.coilNormalDmgBonus1, {
      unit: '%',
    }),
    coil2: subscript(input.total.skillIndex, dm.skill.coilNormalDmgBonus2, {
      unit: '%',
    }),
    coil3: subscript(input.total.skillIndex, dm.skill.coilNormalDmgBonus3, {
      unit: '%',
    }),
    rush: subscript(input.total.skillIndex, dm.skill.rushingNormalDmgBonus, {
      unit: '%',
    }),
  },
  naught
)

export const [condA1Path, condA1] = cond(key, 'A1')
export const atk_ = infoMut(
  greaterEq(
    input.asc,
    1,
    // (her own premod: `target` is not Aloy here, so a target check never matched)
    equal(condA1, 'on', percent(dm.passive1.atkInc))
  ),
  { path: 'atk_' }
)
export const teamAtk_disp = infoMut(
  greaterEq(input.asc, 1, equal(condA1, 'on', percent(dm.passive1.teamAtkInc))),
  { path: 'atk_', isTeamBuff: true }
)
const teamAtk_ = unequal(target.charKey, key, teamAtk_disp)

export const [condA4Path, condA4] = cond(key, 'A4')
export const cryo_dmg_ = greaterEq(
  input.asc,
  4,
  lookup(
    condA4,
    Object.fromEntries(
      range(1, 10).map((i) => [i, percent(dm.passive2.cryoDmgBonus * i)])
    ),
    naught
  )
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [
      i,
      dmgNode('atk', arr, 'normal', {
        hit: {
          ele: compareEq('rush', condCoil, elementKey, 'physical'),
        },
      }),
    ])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    aimedCharged: dmgNode('atk', dm.charged.aimedCharged, 'charged', {
      hit: { ele: constant('cryo') },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    freezeBombDmg: dmgNode('atk', dm.skill.freezeBombDmg, 'skill'),
    chillWaterBomblets: dmgNode('atk', dm.skill.chillWaterBomblets, 'skill'),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
  },
}

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    normal_dmg_,
    atk_,
    cryo_dmg_,
  },
  teamBuff: {
    premod: {
      atk_: teamAtk_,
    },
  },
})
