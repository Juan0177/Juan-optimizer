import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  percent,
  prod,
  subscript,
  sum,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'
import { enlightened, targetEnlightened } from './enlightened'

export const key = 'Shenhe' satisfies CharacterKey
export const en = enlightened(key, 'yin')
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
      skillParam_gen.auto[3], // 4x2
      skillParam_gen.auto[5], // 5
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[6],
    stamina: skillParam_gen.auto[7][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[8],
    low: skillParam_gen.auto[9],
    high: skillParam_gen.auto[10],
  },
  skill: {
    press: skillParam_gen.skill[s++],
    hold: skillParam_gen.skill[s++],
    dmgAtk_: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    durationHold: skillParam_gen.skill[s++][0],
    trigger: skillParam_gen.skill[s++][0],
    triggerHold: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
    cdHold: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    res_: skillParam_gen.burst[b++],
    dot: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    cryo_dmg_: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    press_dmg_: skillParam_gen.passive2[p2++][0],
    durationPress: skillParam_gen.passive2[p2++][0],
    hold_dmg_: skillParam_gen.passive2[p2++][0],
    durationHold: skillParam_gen.passive2[p2++][0],
    enlightenedPress_dmg_: skillParam_gen.passive2[p2++][0],
    enlightenedHold_dmg_: skillParam_gen.passive2[p2++][0],
  },
  lockedPassive: {
    grandAccord_atk_: 0.5,
  },
  constellation1: {
    pressQuota: skillParam_gen.constellation1[0],
    holdQuota: skillParam_gen.constellation1[1],
  },
  constellation2: {
    durationInc: skillParam_gen.constellation2[0],
    a4Dmg_: skillParam_gen.constellation2[1],
  },
  constellation4: {
    dmg_: skillParam_gen.constellation4[0],
    maxStacks: skillParam_gen.constellation4[1],
    critRate_: skillParam_gen.constellation4[2],
    critRateStacks: 10,
  },
  constellation6: {
    quillCritDMG_: skillParam_gen.constellation6[0],
  },
} as const

export const [condQuillPath, condQuill] = cond(key, 'quill')
export const nodeSkill = equal(
  'quill',
  condQuill,
  prod(
    input.total.atk,
    subscript(input.total.skillIndex, dm.skill.dmgAtk_, { unit: '%' })
  )
)

export const [condBurstPath, condBurst] = cond(key, 'burst')
const enemyRes_ = equal(
  'burst',
  condBurst,
  subscript(
    input.total.burstIndex,
    dm.burst.res_.map((x) => -x),
    { unit: '%' }
  )
)

export const nodeBurstCryo_enemyRes_ = { ...enemyRes_ }
export const nodeBurstPhysical_enemyRes_ = { ...enemyRes_ }

export const [condAsc1Path, condAsc1] = cond(key, 'asc1')
export const nodeAsc1Disp = infoMut(
  greaterEq(input.asc, 1, equal(condAsc1, 'field', dm.passive1.cryo_dmg_)),
  { path: 'cryo_dmg_' }
)
const nodeAsc1 = equal(input.activeCharKey, target.charKey, nodeAsc1Disp)

export const [condAsc4Path, condAsc4] = cond(key, 'asc4')
export const [condAsc4HoldPath, condAsc4Hold] = cond(key, 'asc4Hold')
/** Enlightened: A4's bonus is 35%; C2, Accord: 80% */
const asc4Amount = (dmg_: number, enlightenedDmg_: number) =>
  sum(
    dmg_,
    equal(en.isEnlightened, 1, enlightenedDmg_ - dmg_),
    greaterEq(
      input.constellation,
      2,
      equal(en.accord, 1, dm.constellation2.a4Dmg_ - enlightenedDmg_)
    )
  )
const asc4Press = asc4Amount(
  dm.passive2.press_dmg_,
  dm.passive2.enlightenedPress_dmg_
)
const asc4Hold = asc4Amount(
  dm.passive2.hold_dmg_,
  dm.passive2.enlightenedHold_dmg_
)
// Enlightened: press and hold each give all five; the other's (assumed not to stack)
const nodeAsc4 = greaterEq(
  input.asc,
  4,
  sum(
    equal(condAsc4, 'press', asc4Press),
    equal(
      en.isEnlightened,
      1,
      unequal(condAsc4, 'press', equal(condAsc4Hold, 'hold', asc4Hold))
    )
  )
)
export const nodeAsc4Press_skill_dmg_ = { ...nodeAsc4 }
export const nodeAsc4Press_burst_dmg_ = { ...nodeAsc4 }
const nodeAsc4Hold = greaterEq(
  input.asc,
  4,
  sum(
    equal(condAsc4Hold, 'hold', asc4Hold),
    equal(
      en.isEnlightened,
      1,
      unequal(condAsc4Hold, 'hold', equal(condAsc4, 'press', asc4Press))
    )
  )
)
export const nodeAsc4Hold_normal_dmg_ = { ...nodeAsc4Hold }
export const nodeAsc4Hold_charged_dmg_ = { ...nodeAsc4Hold }
export const nodeAsc4Hold_plunging_dmg_ = { ...nodeAsc4Hold }

export const nodeC2Disp = infoMut(
  greaterEq(
    input.constellation,
    2,
    equal(condAsc1, 'field', dm.passive1.cryo_dmg_)
  ),
  { path: 'cryo_critDMG_' }
)
const nodeC2 = equal(input.activeCharKey, target.charKey, nodeC2Disp)
// (game files: the C2 CRIT DMG also counts on Stellar Swirl's Anemo part)
export const nodeC2StellarSwirlDisp = infoMut(
  { ...nodeC2Disp },
  { path: 'stellarswirlAnemo_critDMG_' }
)
const nodeC2StellarSwirl = equal(
  input.activeCharKey,
  target.charKey,
  nodeC2StellarSwirlDisp
)

export const [condC4Path, condC4] = cond(key, 'c4')
export const c4Inc = greaterEq(
  input.constellation,
  4,
  lookup(
    condC4,
    objKeyMap(range(1, dm.constellation4.maxStacks), (i) =>
      percent(i * dm.constellation4.dmg_)
    ),
    0
  )
)
/** C4 Enlightened: 10 or more stacks consumed: that Skill's CRIT Rate +100% */
export const c4CritRate_ = greaterEq(
  input.constellation,
  4,
  equal(
    en.isEnlightened,
    1,
    lookup(
      condC4,
      objKeyMap(
        range(dm.constellation4.critRateStacks, dm.constellation4.maxStacks),
        () => percent(dm.constellation4.critRate_)
      ),
      0
    )
  ),
  { path: 'critRate_' }
)

/** Accord: Enlightened members' Hydro DMG also triggers Icy Quill */
const quillHydro_dmgInc = targetEnlightened(equal(en.accord, 1, nodeSkill))
/** C6 Accord: a hit that triggers Icy Quill gets +80% CRIT DMG */
export const c6Quill_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(
    en.accord,
    1,
    equal('quill', condQuill, percent(dm.constellation6.quillCritDMG_))
  ),
  { path: 'critDMG_' }
)
export const grandAccord_atk_ = equal(
  en.isEnlightened,
  1,
  equal(en.grandAccord, 1, percent(dm.lockedPassive.grandAccord_atk_)),
  { path: 'atk_' }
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
    press: dmgNode('atk', dm.skill.press, 'skill', {
      hit: { dmgBonus: c4Inc },
      premod: { critRate_: c4CritRate_ },
    }),
    hold: dmgNode('atk', dm.skill.hold, 'skill', {
      hit: { dmgBonus: c4Inc },
      premod: { critRate_: c4CritRate_ },
    }),
    quillDmg: nodeSkill,
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
    dot: dmgNode('atk', dm.burst.dot, 'burst'),
  },
}
export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC3,
    burstBoost: nodeC5,
    // (C4's bonus is on the press and hold hits themselves: hit.dmgBonus above)
    atk_: grandAccord_atk_,
  },
  teamBuff: {
    premod: {
      cryo_dmgInc: nodeSkill,
      hydro_dmgInc: quillHydro_dmgInc,
      cryo_enemyRes_: nodeBurstCryo_enemyRes_,
      physical_enemyRes_: nodeBurstPhysical_enemyRes_,
      cryo_dmg_: nodeAsc1,
      skill_dmg_: nodeAsc4Press_skill_dmg_,
      burst_dmg_: nodeAsc4Press_burst_dmg_,
      normal_dmg_: nodeAsc4Hold_normal_dmg_,
      charged_dmg_: nodeAsc4Hold_charged_dmg_,
      plunging_dmg_: nodeAsc4Hold_plunging_dmg_,
      cryo_critDMG_: sum(nodeC2, c6Quill_critDMG_),
      hydro_critDMG_: targetEnlightened(c6Quill_critDMG_),
      stellarswirlAnemo_critDMG_: nodeC2StellarSwirl,
    },
  },
  flags: en.flags,
})
