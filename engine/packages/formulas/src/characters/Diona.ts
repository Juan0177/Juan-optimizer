import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  compareEq,
  constant,
  equal,
  equalStr,
  greaterEq,
  infoMut,
  input,
  percent,
  prod,
  sum,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
  shieldElement,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'Diona' satisfies CharacterKey
const elementKey = 'cryo' satisfies ElementKey
const skillParam_gen = allStats.char.skillParam[key]

export const [condLockRevelationPath, condLockRevelation] = cond(
  key,
  'lockRevelation'
)

let a = 0,
  s = 0,
  b = 0,
  p1 = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
      skillParam_gen.auto[a++],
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
    icyPawDmg: skillParam_gen.skill[s++],
    shieldHp_: skillParam_gen.skill[s++],
    shieldFlat: skillParam_gen.skill[s++],
    cdPress: skillParam_gen.skill[s++][0],
    cdHold: skillParam_gen.skill[s++][0],
    duration: skillParam_gen.skill[s++],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    fieldDmg: skillParam_gen.burst[b++],
    healHp_: skillParam_gen.burst[b++],
    healBase: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
    duration: skillParam_gen.burst[b++][0],
  },
  passive1: {
    moveSpeed_: skillParam_gen.passive1[p1++][0], //+10% move speed
    stamRed_: skillParam_gen.passive1[p1++][0], //Stamina consumption reduced by 10%
  },
  passive2: {
    atkRed_: skillParam_gen.passive1[p2++][0], //Opponents inside burst -10% attack
    duration: skillParam_gen.passive1[p2++][0],
  },
  constellation1: {
    energyRegen: skillParam_gen.constellation1[0],
  },
  constellation2: {
    icyPawDmg_: skillParam_gen.constellation2[0], //Icy Paws +15% dmg
    icyPawShield_: skillParam_gen.constellation2[1], //Icy paws +15% shield
    coopShield_: skillParam_gen.constellation2[2], //Coop shield 50% of total shield
    coopShieldDuration_: skillParam_gen.constellation2[3], //Coop shield lasts for 5s
  },
  constellation6: {
    healingBonus_: skillParam_gen.constellation6[0],
    emBonus: skillParam_gen.constellation6[1],
    hp_: skillParam_gen.constellation6[2],
    sc_dmg_: skillParam_gen.constellation6[3],
  },
} as const

export const [condC6Path, condC6] = cond(key, 'Constellation6')
export const [condA1Path, condA1] = cond(key, 'Ascension1')

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const nodeC2skillDmg_ = greaterEq(
  input.constellation,
  2,
  percent(dm.constellation2.icyPawDmg_)
)
// Hold shield bonus is a separate multiplier
const holdSkillShieldStr_ = percent(1.75)
// C2 Shield bonus modifies everything at the very end, it's not a shield strength bonus
// 100% if not C2, 175% if C2 or higher
const nodeC2shieldStr_ = sum(
  percent(1),
  greaterEq(input.constellation, 2, percent(dm.constellation2.icyPawShield_))
)
const nodeSkillShieldPress = prod(
  nodeC2shieldStr_,
  shieldNodeTalent('hp', dm.skill.shieldHp_, dm.skill.shieldFlat, 'skill')
)
const nodeSkillShieldHold = prod(
  nodeC2shieldStr_,
  holdSkillShieldStr_,
  shieldNodeTalent('hp', dm.skill.shieldHp_, dm.skill.shieldFlat, 'skill')
)
const nodeC2ShieldPress = prod(
  percent(dm.constellation2.coopShield_),
  nodeSkillShieldPress
)
const nodeC2ShieldHold = prod(
  percent(dm.constellation2.coopShield_),
  nodeSkillShieldHold
)
export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    aimedCharged: dmgNode('atk', dm.charged.aimedCharged, 'charged', {
      hit: { ele: constant('cryo') },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    pressShield: nodeSkillShieldPress,
    pressCryoShield: shieldElement(elementKey, nodeSkillShieldPress),
    holdShield: nodeSkillShieldHold,
    holdCryoShield: shieldElement(elementKey, nodeSkillShieldHold),
    skillDmg: dmgNode('atk', dm.skill.icyPawDmg, 'skill', {}),
  },
  burst: {
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
    fieldDmg: dmgNode('atk', dm.burst.fieldDmg, 'burst'),
    healDot: healNodeTalent('hp', dm.burst.healHp_, dm.burst.healBase, 'burst'),
  },
  constellation2: {
    pressShield: greaterEq(input.constellation, 2, nodeC2ShieldPress),
    pressCryoShield: greaterEq(
      input.constellation,
      2,
      shieldElement(elementKey, nodeC2ShieldPress)
    ),
    holdShield: greaterEq(input.constellation, 2, nodeC2ShieldHold),
    holdCryoShield: greaterEq(
      input.constellation,
      2,
      shieldElement(elementKey, nodeC2ShieldHold)
    ),
  },
}

export const [condLockStellarRadiancePath, condLockStellarRadiance] = cond(
  key,
  'lockStellarRadianceSc'
)

export const nodeA1MoveSpeed = greaterEq(
  input.asc,
  1,
  equal(condA1, 'on', percent(dm.passive1.moveSpeed_))
)
export const nodeA1Stamina = greaterEq(
  input.asc,
  1,
  equal(condA1, 'on', percent(dm.passive1.stamRed_))
)

export const nodeC6healing_Disp = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(condC6, 'lower', percent(dm.constellation6.healingBonus_))
  ),
  { path: 'incHeal_', isTeamBuff: true }
)
const nodeC6healing_ = equal(
  input.activeCharKey,
  target.charKey,
  nodeC6healing_Disp
)
export const nodeC6emDisp = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(condC6, 'higher', dm.constellation6.emBonus)
  ),
  { path: 'eleMas', isTeamBuff: true }
)
const nodeC6em = equal(input.activeCharKey, target.charKey, nodeC6emDisp)
export const nodeC6hp_ = greaterEq(
  input.constellation,
  6,
  equal(condLockRevelation, 'on', dm.constellation6.hp_)
)
export const nodeC6superconduct_dmg_disp = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(
      condLockRevelation,
      'on',
      equal(
        condLockStellarRadiance,
        'on',
        unequal(condC6, undefined, dm.constellation6.sc_dmg_)
      )
    )
  ),
  { path: 'superconduct_dmg_', isTeamBuff: true }
)
const nodeC6superconduct_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  nodeC6superconduct_dmg_disp
)
export const nodeC6stellarconduct_dmg_disp = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(
      condLockRevelation,
      'on',
      equal(
        condLockStellarRadiance,
        'on',
        unequal(condC6, undefined, dm.constellation6.sc_dmg_)
      )
    )
  ),
  { path: 'stellarconduct_dmg_', isTeamBuff: true }
)
const nodeC6stellarconduct_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  nodeC6stellarconduct_dmg_disp
)

export const nodeC6swirl_dmg_disp = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(
      condLockRevelation,
      'on',
      equal(
        condLockStellarRadiance,
        'ss',
        unequal(condC6, undefined, dm.constellation6.sc_dmg_)
      )
    )
  ),
  { path: 'swirl_dmg_', isTeamBuff: true }
)
const nodeC6swirl_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  nodeC6swirl_dmg_disp
)
export const nodeC6stellarswirl_dmg_disp = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(
      condLockRevelation,
      'on',
      equal(
        condLockStellarRadiance,
        'ss',
        unequal(condC6, undefined, dm.constellation6.sc_dmg_)
      )
    )
  ),
  { path: 'stellarswirl_dmg_', isTeamBuff: true }
)
const nodeC6stellarswirl_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  nodeC6stellarswirl_dmg_disp
)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
    skill_dmg_: nodeC2skillDmg_,
    hp_: nodeC6hp_,
  },
  teamBuff: {
    premod: {
      staminaDec_: nodeA1Stamina,
      moveSPD_: nodeA1MoveSpeed,
      eleMas: nodeC6em,
      incHeal_: nodeC6healing_,
      superconduct_dmg_: nodeC6superconduct_dmg_,
      stellarconduct_dmg_: nodeC6stellarconduct_dmg_,
      swirl_dmg_: nodeC6swirl_dmg_,
      stellarswirl_dmg_: nodeC6stellarswirl_dmg_,
    },
  },
  flags: {
    radiance: compareEq(
      condLockStellarRadiance,
      'on',
      'sc',
      equalStr(condLockStellarRadiance, 'ss', 'ss')
    ),
  },
})
