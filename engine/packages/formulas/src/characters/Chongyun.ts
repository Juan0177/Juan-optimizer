import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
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
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'
import { enlightened } from './enlightened'

export const key = 'Chongyun' satisfies CharacterKey
export const en = enlightened(key, 'yang')
export const elementKey = 'cryo' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

let s = 0,
  b = 0,
  p1 = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[0], // 1
      skillParam_gen.auto[1], // 2
      skillParam_gen.auto[2], // 3
      skillParam_gen.auto[3], // 4
    ],
  },
  charged: {
    spin_dmg: skillParam_gen.auto[4],
    final_dmg: skillParam_gen.auto[5],
    stamina: skillParam_gen.auto[6][0],
    duration: skillParam_gen.auto[7][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[8],
    low: skillParam_gen.auto[9],
    high: skillParam_gen.auto[10],
  },
  skill: {
    dmg: skillParam_gen.skill[s++],
    infusionDuration: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
    fieldDuration: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    atk_spd: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    dmg: skillParam_gen.passive2[p2++][0],
    res: skillParam_gen.passive2[p2++][0],
    duration: skillParam_gen.passive2[p2++][0],
  },
  constellation1: {
    dmg: skillParam_gen.constellation1[0],
  },
  constellation2: {
    cdr: skillParam_gen.constellation2[0],
  },
  constellation4: {
    energy_regen: skillParam_gen.constellation4[0],
    cd: skillParam_gen.constellation4[1],
  },
  // Enlightenment: Overbalanced (no params in the game data: the numbers of its text)
  lockedPassive: {
    bladeMult: 0.4,
    bladeCd: 3,
    grandAccord_skill_dmg_: 1,
  },
  constellation6: {
    burst_dmg_: skillParam_gen.constellation6[0],
    critDMG_: skillParam_gen.constellation6[1],
    duration: skillParam_gen.constellation6[2],
  },
} as const

export const [condAsc4Path, condAsc4] = cond(key, 'asc4')
export const [condSkillPath, condSkill] = cond(key, 'skill')
export const [condC6Path, condC6] = cond(key, 'c6')
// Grand Accord: +100% Elemental Skill DMG while Layered Frost's field lasts
export const [condFieldActivePath, condFieldActive] = cond(key, 'fieldActive')
// Enlightened C6, Accord: +60% CRIT DMG for 12 s after his Skill or Burst
export const [condC6AfterCastPath, condC6AfterCast] = cond(key, 'c6AfterCast')

const skillDmg = dmgNode('atk', dm.skill.dmg, 'skill')

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    spinningDmg: dmgNode('atk', dm.charged.spin_dmg, 'charged'),
    finalDmg: dmgNode('atk', dm.charged.final_dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: skillDmg,
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
  },
  passive2: {
    dmg: greaterEq(input.asc, 4, skillDmg),
  },
  // Accord (needs Rimechaser Blade): his normal and charged hits in the field call Spirit Blades
  // for 40% of Layered Frost's DMG (Elemental Skill DMG, as A4's blade)
  lockedPassive: {
    bladeDmg: greaterEq(
      input.asc,
      4,
      equal(
        en.accord,
        1,
        dmgNode(
          'atk',
          dm.skill.dmg,
          'skill',
          {},
          percent(dm.lockedPassive.bladeMult)
        )
      )
    ),
  },
  constellation1: {
    dmg: greaterEq(
      input.constellation,
      1,
      customDmgNode(
        prod(percent(dm.constellation1.dmg), input.total.atk),
        'elemental',
        { hit: { ele: constant(elementKey) } }
      )
    ),
  },
}

export const nodeAsc4 = greaterEq(input.asc, 4, equal(condAsc4, 'hit', -0.1))
const activeInArea = equal(
  'activeInArea',
  condSkill,
  equal(input.activeCharKey, target.charKey, 1)
)

export const nodeAsc1Disp = infoMut(greaterEq(input.asc, 1, percent(0.08)), {
  path: 'atkSPD_',
})
const nodeAsc1 = equal(activeInArea, 1, nodeAsc1Disp)

const correctWep = lookup(
  target.weaponType,
  { sword: constant(1), claymore: constant(1), polearm: constant(1) },
  constant(0)
)

const activeInAreaInfusion = equalStr(
  correctWep,
  1,
  equalStr(activeInArea, 1, elementKey)
)

export const nodeC6 = greaterEq(
  input.constellation,
  6,
  equal(condC6, 'on', dm.constellation6.burst_dmg_)
)

export const fieldActive_skill_dmg_ = equal(
  en.isEnlightened,
  1,
  equal(
    en.grandAccord,
    1,
    equal(
      'on',
      condFieldActive,
      percent(dm.lockedPassive.grandAccord_skill_dmg_)
    )
  )
)
export const c6AfterCast_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(
    en.accord,
    1,
    equal('on', condC6AfterCast, percent(dm.constellation6.critDMG_))
  )
)

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
    burst_dmg_: nodeC6,
    skill_dmg_: fieldActive_skill_dmg_,
    critDMG_: c6AfterCast_critDMG_,
  },
  teamBuff: {
    premod: {
      cryo_enemyRes_: nodeAsc4,
      atkSPD_: nodeAsc1,
    },
    infusion: {
      team: activeInAreaInfusion,
    },
  },
  flags: en.flags,
})
