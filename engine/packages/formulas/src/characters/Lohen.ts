import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  type NumNode,
  naught,
  one,
  percent,
  prod,
  sum,
  tally,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Lohen' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
      skillParam_gen.auto[++a], // 3x3
      skillParam_gen.auto[++a], // 4
      skillParam_gen.auto[++a], // 5.1
      skillParam_gen.auto[++a], // 5.2
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[++a], // x2
    stam: skillParam_gen.auto[++a][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[++a],
    low: skillParam_gen.auto[++a],
    high: skillParam_gen.auto[++a],
  },
  skill: {
    hitArr: [
      skillParam_gen.skill[s++], // 1
      skillParam_gen.skill[s++], // 2
      skillParam_gen.skill[s++], // 3x3
      skillParam_gen.skill[s++], // 4
      skillParam_gen.skill[s++], // 5.1
      skillParam_gen.skill[s++], // 5.2
    ],
    ca: skillParam_gen.skill[s++],
    castam: skillParam_gen.skill[s++][0],
    plunging: {
      dmg: skillParam_gen.skill[s++],
      low: skillParam_gen.skill[s++],
      high: skillParam_gen.skill[s++],
    },
    msDuration: skillParam_gen.skill[s++][0],
    joyGain1: skillParam_gen.skill[s++][0],
    joyGain2: skillParam_gen.skill[s++][0],
    baseAtkThresh: skillParam_gen.skill[s++][0],
    willGain: skillParam_gen.skill[s++][0],
    etchDmg: skillParam_gen.skill[s++],
    willEtchMult: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
    maxWill: 100,
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    willDmgMult: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    dmgLimit: skillParam_gen.passive1[0][0],
    willGain: skillParam_gen.passive1[1][0],
  },
  passive2: {
    teammateAtk_: skillParam_gen.passive2[0][0],
    selfAtk_: skillParam_gen.passive2[1][0],
    duration: skillParam_gen.passive2[2][0],
  },
  passive3: {
    duration: skillParam_gen.passive3![0][0],
    durationInc: skillParam_gen.passive3![1][0],
    cd: skillParam_gen.passive3![2][0],
  },
  lockedPassive: {
    willThresh: skillParam_gen.lockedPassive![0][0],
    normalCharged_dmg_: skillParam_gen.lockedPassive![1][0],
    duration: skillParam_gen.lockedPassive![2][0],
  },
  constellation1: {
    addlWillGain: skillParam_gen.constellation1[0],
    addlWillLimit: skillParam_gen.constellation1[1],
  },
  constellation2: {
    dmg: skillParam_gen.constellation2[0],
    eleMas: skillParam_gen.constellation2[1],
    duration: skillParam_gen.constellation2[2],
    cd: skillParam_gen.constellation2[3],
  },
  constellation4: {
    energyRegen1: skillParam_gen.constellation4[0],
    energyRegen2: skillParam_gen.constellation4[1],
  },
  constellation6: {
    cd: skillParam_gen.constellation6[0],
    critDmg_: skillParam_gen.constellation6[1],
  },
} as const

export const [condLockHomeworkPath, condLockHomework] = cond(
  key,
  'lockHomework'
)
const lockHomework_hexerei = equal(condLockHomework, 'on', 1)

export const [condWillConsumedPath, condWillConsumed] = cond(
  key,
  'willConsumed'
)
const willConsumed = lookup(
  condWillConsumed,
  objKeyMap(
    range(1, dm.skill.maxWill * (1 + dm.constellation1.addlWillLimit)),
    (will) => {
      if (will <= dm.skill.maxWill) return constant(will)
      else return greaterEq(input.constellation, 1, will)
    }
  ),
  naught
)

export const willConsumed_etch_mult_ = sum(
  one,
  prod(percent(dm.skill.willEtchMult), willConsumed)
)
export const willConsumed_burst_mult_ = sum(
  one,
  prod(percent(dm.burst.willDmgMult), willConsumed)
)

export const [condA4MasterCryoPath, condA4MasterCryo] = cond(
  key,
  'a4MasterCryo'
)
export const a4MasterCryo_team_atk_disp = infoMut(
  greaterEq(
    input.asc,
    4,
    equal(condA4MasterCryo, 'on', dm.passive2.teammateAtk_)
  ),
  { path: 'atk_', isTeamBuff: true }
)
const a4MasterCryo_team_atk_ = unequal(
  target.charKey,
  key,
  a4MasterCryo_team_atk_disp
)
export const a4MasterCryo_self_atk_ = greaterEq(
  input.asc,
  4,
  equal(condA4MasterCryo, 'on', dm.passive2.selfAtk_)
)

export const [condA0HighSpiritsPath, condA0HighSpirits] = cond(
  key,
  'a0HighSpirits'
)
export const a0HighSpirits_skillBoost = equal(condA0HighSpirits, 'on', 1)

export const [condLockBuffPath, condLockBuff] = cond(key, 'lockBuff')
export const lockBuff_normal_dmg_ = equal(
  condLockHomework,
  'on',
  greaterEq(
    tally.hexerei,
    2,
    equal(condLockBuff, 'on', dm.lockedPassive.normalCharged_dmg_)
  )
)
export const lockBuff_charged_dmg_ = { ...lockBuff_normal_dmg_ }

export const [condC2BladePath, condC2Blade] = cond(key, 'c2Blade')
export const c2Blade_eleMasDisp = infoMut(
  greaterEq(
    input.constellation,
    2,
    equal(condC2Blade, 'on', dm.constellation2.eleMas)
  ),
  { path: 'eleMas', isTeamBuff: true }
)
const c2Blade_eleMas = unequal(target.charKey, key, c2Blade_eleMasDisp)

export const c6Etch_critDMG_ = infoMut(
  greaterEq(input.constellation, 6, dm.constellation6.critDmg_),
  { unit: '%' }
)
export const [condC6BurstMasterPath, condC6BurstMaster] = cond(
  key,
  'c6BurstMaster'
)
export const c6BurstMaster_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(condC6BurstMaster, 'on', dm.constellation6.critDmg_)
)

export const dmgFormulas = {
  normal: {
    ...Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
  },
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    // The stance cast is a real zero-damage hit (e.g. Primordial Jade Winged-Spear).
    castDmg: constant(0),
    ...(Object.fromEntries(
      dm.skill.hitArr.map((arr, i) => [
        i,
        dmgNode('atk', arr, 'normal', hitEle.cryo, undefined, 'skill'),
      ])
    ) as Record<0 | 1 | 2 | 3 | 4 | 5, NumNode>),
    chargedDmg: dmgNode(
      'atk',
      dm.skill.ca,
      'charged',
      hitEle.cryo,
      undefined,
      'skill'
    ),
    ...plungingDmgNodes(
      'atk',
      dm.skill.plunging,
      hitEle.cryo,
      undefined,
      'skill'
    ),
    etchDmg: dmgNode(
      'atk',
      dm.skill.etchDmg,
      'skill',
      {
        premod: {
          critDMG_: c6Etch_critDMG_,
        },
      },
      willConsumed_etch_mult_
    ),
  },
  burst: {
    burstDmg: dmgNode(
      'atk',
      dm.burst.skillDmg,
      'burst',
      undefined,
      willConsumed_burst_mult_
    ),
  },
  constellation2: {
    dmg: greaterEq(
      input.constellation,
      2,
      customDmgNode(
        prod(input.total.atk, percent(dm.constellation2.dmg)),
        'elemental',
        hitEle.cryo
      )
    ),
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(
  key,
  dmgFormulas,
  {
    premod: {
      skillBoost: skillC3,
      burstBoost: burstC5,
      atk_: a4MasterCryo_self_atk_,
      normal_dmg_: lockBuff_normal_dmg_,
      charged_dmg_: lockBuff_charged_dmg_,
      burst_critDMG_: c6BurstMaster_critDMG_,
    },
    teamBuff: {
      premod: {
        atk_: a4MasterCryo_team_atk_,
        eleMas: c2Blade_eleMas,
      },
    },
    flags: { isHexerei: lockHomework_hexerei },
  },
  {
    premod: {
      skillBoost: a0HighSpirits_skillBoost,
    },
  }
)
infoMut(dmgFormulas.charged.dmg, { multi: 2 })
infoMut(dmgFormulas.skill.chargedDmg, { multi: 2 })
infoMut(dmgFormulas.skill.etchDmg, { multi: 4 })
infoMut(dmgFormulas.burst.burstDmg, { multi: 6 })
