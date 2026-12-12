import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  compareEq,
  equal,
  equalStr,
  greaterEq,
  infoMut,
  input,
  percent,
  prod,
  stellarDmgNode,
  subscript,
  sum,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Qiqi' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

export const [condLockRevelationPath, condLockRevelation] = cond(
  key,
  'lockRevelation'
)

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3x2
      skillParam_gen.auto[a++], // 4x2
      skillParam_gen.auto[a++], // 5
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
    hitRegenPercent: skillParam_gen.skill[s++],
    hitRegenFlat: skillParam_gen.skill[s++],
    contRegenPercent: skillParam_gen.skill[s++],
    contRegenFlat: skillParam_gen.skill[s++],
    tickDmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
    castDmg: skillParam_gen.skill[s++],
    frostCoordDmg: skillParam_gen.skill[s++],
    frostCoordCd: skillParam_gen.skill[s++][0],
    newCd: skillParam_gen.skill[s++][0],
  },
  burst: {
    healPercent: skillParam_gen.burst[b++],
    healFlat: skillParam_gen.burst[b++],
    dmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    cost: skillParam_gen.burst[b++][0],
    stellarDmg: skillParam_gen.burst[b++],
  },
  passive2: {
    addlChance: skillParam_gen.passive2[0][0],
    cdReduce: skillParam_gen.passive2[1][0],
  },
  lockedPassive: {
    newCd: skillParam_gen.lockedPassive![0][0],
    sc_dmg_: skillParam_gen.lockedPassive![1][0],
  },
  constellation1: {
    energyRestore: skillParam_gen.constellation1[0],
    cd: skillParam_gen.constellation1[1],
  },
  constellation2: {
    atk_: skillParam_gen.constellation2[0],
  },
  constellation4: {
    heal: skillParam_gen.constellation4[0],
  },
  constellation6: {
    duration: skillParam_gen.constellation6[0],
    stellar_dmgInc: skillParam_gen.constellation6[1],
    stacks: skillParam_gen.constellation6[2],
  },
} as const

export const [condLockStellarRadiancePath, condLockStellarRadiance] = cond(
  key,
  'lockStellarRadianceSc'
)

export const [condLkPath, condLk] = cond(key, 'QiqiLk')
export const [condA1Path, condA1] = cond(key, 'QiqiA1')
// The rotation engine gives A1 to the member that triggered the reaction, who keeps it off the
// field too (the switch above is the active member's)
const [, condA1Recipient] = cond(key, 'a1Recipient')
export const [condC2Path, condC2] = cond(key, 'QiqiC2')
export const [condC6Path, condC6] = cond(key, 'QiqiC6')

export const nodeLkSuperconduct_dmg_ = equal(
  condLockRevelation,
  'on',
  equal(
    condLockStellarRadiance,
    'on',
    equal(condLk, 'on', dm.lockedPassive.sc_dmg_)
  )
)
export const nodeLkStellarconduct_dmg_ = { ...nodeLkSuperconduct_dmg_ }
export const nodeLkSwirl_dmg_ = equal(
  condLockRevelation,
  'on',
  equal(
    condLockStellarRadiance,
    'ss',
    equal(condLk, 'on', dm.lockedPassive.sc_dmg_)
  )
)
export const nodeLkStellarswirl_dmg_ = { ...nodeLkSwirl_dmg_ }
// Values here doesn't exist in skillParam_gen
export const nodeA1HealingBonus_disp = greaterEq(
  input.asc,
  1,
  equal(condA1, 'on', 0.2, { path: 'incHeal_' })
)
const nodeA1HealingBonus = sum(
  equal(input.activeCharKey, target.charKey, nodeA1HealingBonus_disp),
  greaterEq(input.asc, 1, equal(condA1Recipient, 'on', 0.2))
)
export const nodeC2ChargedDmgInc = equal(
  condC2,
  'on',
  greaterEq(input.constellation, 2, 0.15)
)
export const nodeC2NormalDmgInc = equal(
  condC2,
  'on',
  greaterEq(input.constellation, 2, 0.15)
)
export const nodeC2Atk_ = greaterEq(
  input.constellation,
  2,
  equal(
    condLockRevelation,
    'on',
    unequal(condLockStellarRadiance, undefined, dm.constellation2.atk_)
  )
)

export const nodeC6Stellarconduct_dmgIncDisp = greaterEq(
  input.constellation,
  6,
  equal(
    condLockRevelation,
    'on',
    equal(
      condC6,
      'on',
      prod(percent(dm.constellation6.stellar_dmgInc), input.total.atk)
    )
  )
)
export const nodeC6Stellarswirl_dmgIncDisp = infoMut(
  { ...nodeC6Stellarconduct_dmgIncDisp },
  { path: 'stellarswirl_dmgInc', isTeamBuff: true }
)
const nodeC6Stellarconduct_dmgInc = equal(
  input.activeCharKey,
  target.charKey,
  unequal(input.activeCharKey, key, nodeC6Stellarconduct_dmgIncDisp)
)
const nodeC6Stellarswirl_dmgInc = { ...nodeC6Stellarconduct_dmgInc }

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    castDmg: dmgNode('atk', dm.skill.castDmg, 'skill'),
    tickDmg: dmgNode('atk', dm.skill.tickDmg, 'skill'),
    hitRegen: healNodeTalent(
      'atk',
      dm.skill.hitRegenPercent,
      dm.skill.hitRegenFlat,
      'skill'
    ),
    contRegen: healNodeTalent(
      'atk',
      dm.skill.contRegenPercent,
      dm.skill.contRegenFlat,
      'skill'
    ),
    frostCoordDmg: equal(
      condLockRevelation,
      'on',
      dmgNode('atk', dm.skill.frostCoordDmg, 'skill')
    ),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
    heal: healNodeTalent(
      'atk',
      dm.burst.healPercent,
      dm.burst.healFlat,
      'burst'
    ),
    stellarDmg: equal(
      condLockRevelation,
      'on',
      equal(
        condLockStellarRadiance,
        'on',
        stellarDmgNode(
          subscript(input.total.burstIndex, dm.burst.stellarDmg, { unit: '%' }),
          'atk',
          'stellarconduct',
          'cryo'
        )
      )
    ),
  },
  constellation4: {
    heal: greaterEq(
      input.constellation,
      4,
      equal(
        condLockRevelation,
        'on',
        customHealNode(prod(percent(dm.constellation4.heal), input.total.atk))
      )
    ),
  },
  constellation6: {
    nodeC6Stellarconduct_dmgIncDisp,
    nodeC6Stellarswirl_dmgIncDisp,
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: nodeC3,
    skillBoost: nodeC5,
    normal_dmg_: nodeC2NormalDmgInc,
    charged_dmg_: nodeC2ChargedDmgInc,
    atk_: nodeC2Atk_,
  },
  teamBuff: {
    premod: {
      incHeal_: nodeA1HealingBonus,
      superconduct_dmg_: nodeLkSuperconduct_dmg_,
      stellarconduct_dmg_: nodeLkStellarconduct_dmg_,
      swirl_dmg_: nodeLkSwirl_dmg_,
      stellarswirl_dmg_: nodeLkStellarswirl_dmg_,
      stellarconduct_dmgInc: nodeC6Stellarconduct_dmgInc,
      stellarswirl_dmgInc: nodeC6Stellarswirl_dmgInc,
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
infoMut(dmgFormulas.charged.dmg, { multi: 2 })
infoMut(nodeC6Stellarconduct_dmgIncDisp, {
  path: 'stellarconduct_dmgInc',
  isTeamBuff: true,
})
