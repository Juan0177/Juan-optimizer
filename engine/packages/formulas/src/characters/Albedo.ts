import { range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  min,
  naught,
  percent,
  prod,
  sum,
  tally,
  target,
} from '@genshin-optimizer/gi/wr'
import { enemyHpUptime } from '../runShares'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Albedo' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

export const [condLockHomeworkPath, condLockHomework] = cond(
  key,
  'lockHomework'
)
export const lockHomework_hexerei = equal(condLockHomework, 'on', 1)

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
      skillParam_gen.auto[a++], // 5
    ],
  },
  charged: {
    dmg1: skillParam_gen.auto[a++], // 1
    dmg2: skillParam_gen.auto[a++], // 2
    stamina: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    skillDmg: skillParam_gen.skill[s++],
    blossomDmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
    blossomCd: 2,
  },
  burst: {
    burstDmg: skillParam_gen.burst[b++],
    blossomDmg: skillParam_gen.burst[b++],
    blossomAmt: 7,
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    hpThresh: skillParam_gen.passive1[0][0] * 100,
    blossomDmg_: skillParam_gen.passive1[1][0],
    isotomaDmgInc: skillParam_gen.passive1[2][0],
  },
  passive2: {
    eleMasInc: skillParam_gen.passive2[0][0],
    duration: skillParam_gen.passive2[1][0],
  },
  lockedPassive: {
    teamDmg_: skillParam_gen.lockedPassive![0][0],
    maxTeamDmg_: skillParam_gen.lockedPassive![1][0],
    hexDmg_: skillParam_gen.lockedPassive![2][0],
    maxHexDmg_: skillParam_gen.lockedPassive![3][0],
    teamDuration: skillParam_gen.lockedPassive![4][0],
    hexDuration: skillParam_gen.lockedPassive![5][0],
  },
  constellation1: {
    blossomEner: skillParam_gen.constellation1[0],
    def_: skillParam_gen.constellation1[1],
    duration: skillParam_gen.constellation1[2],
  },
  constellation2: {
    blossomDmgInc: skillParam_gen.constellation2[0],
    maxStacks: 4,
    stackDuration: 30,
    dmg: skillParam_gen.constellation2[1],
    eleMas: 125,
    eleMasDuration: 10,
  },
  constellation4: {
    plunging_dmg_: skillParam_gen.constellation4[0],
    duration: skillParam_gen.constellation4[1],
    plunging_impact_dmg_: skillParam_gen.constellation4[2],
  },
  constellation6: {
    bonus_dmg_: 0.17,
    duration: skillParam_gen.constellation6[0],
    dmgInc: skillParam_gen.constellation6[1],
  },
} as const

export const [condBurstUsedPath, condBurstUsed] = cond(key, 'burstUsed')
export const p2Burst_eleMas = infoMut(
  equal(
    condBurstUsed,
    'burstUsed',
    greaterEq(input.asc, 4, dm.passive2.eleMasInc)
  ),
  { path: 'eleMas', isTeamBuff: true }
)

export const [condP1EnemyHpPath, condP1EnemyHp] = cond(key, 'p1EnemyHp')
export const p1_blossom_dmg_ = infoMut(
  greaterEq(
    input.asc,
    1,
    enemyHpUptime(condP1EnemyHp, 'belowHp', dm.passive1.blossomDmg_)
  ),
  { unit: '%' }
)

export const [condC2StacksPath, condC2Stacks] = cond(key, 'c2Stacks')
export const c2_burst_dmgInc = greaterEq(
  input.constellation,
  2,
  prod(
    lookup(
      condC2Stacks,
      Object.fromEntries(
        range(1, dm.constellation2.maxStacks).map((i) => [
          i,
          prod(i, percent(dm.constellation2.blossomDmgInc)),
        ])
      ),
      naught
    ),
    input.total.def
  )
)

export const [condSkillInFieldPath, condSkillInField] = cond(
  key,
  'skillInField'
)
export const c4_plunging_dmg_disp = infoMut(
  greaterEq(
    input.constellation,
    4,
    equal(condSkillInField, 'skillInField', dm.constellation4.plunging_dmg_)
  ),
  { path: 'plunging_dmg_', isTeamBuff: true }
)
const c4_plunging_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  c4_plunging_dmg_disp
)

// Maybe we should just have a single conditional for "in field AND crystallize shield"?
// This is technically a nested conditional
export const [condC6CrystallizePath, condC6Crystallize] = cond(
  key,
  'c6Crystallize'
)
export const c6_Crystal_all_dmg_disp = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(
      condSkillInField,
      'skillInField',
      equal(condC6Crystallize, 'c6Crystallize', dm.constellation6.bonus_dmg_)
    )
  ),
  { path: 'all_dmg_' }
)
const c6_Crystal_all_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  c6_Crystal_all_dmg_disp
)

export const [condLockCreateSolarPath, condLockCreateSolar] = cond(
  key,
  'lockCreateSolar'
)
export const lockCreateSolar_normal_dmg_ = greaterEq(
  tally.hexerei,
  2,
  equal(
    condLockHomework,
    'on',
    equal(
      condLockCreateSolar,
      'on',
      min(
        prod(percent(dm.lockedPassive.teamDmg_), input.total.def, 1 / 1000),
        percent(dm.lockedPassive.maxTeamDmg_)
      )
    )
  )
)
export const lockCreateSolar_charged_dmg_ = infoMut(
  { ...lockCreateSolar_normal_dmg_ },
  { path: 'charged_dmg_', isTeamBuff: true }
)
export const lockCreateSolar_plunging_dmg_ = infoMut(
  { ...lockCreateSolar_normal_dmg_ },
  { path: 'plunging_dmg_', isTeamBuff: true }
)
export const lockCreateSolar_skill_dmg_ = infoMut(
  { ...lockCreateSolar_normal_dmg_ },
  { path: 'skill_dmg_', isTeamBuff: true }
)
export const lockCreateSolar_burst_dmg_ = infoMut(
  { ...lockCreateSolar_normal_dmg_ },
  { path: 'burst_dmg_', isTeamBuff: true }
)

export const [condLockCreateSilverPath, condLockCreateSilver] = cond(
  key,
  'lockCreateSilver'
)
export const lockCreateSilver_normal_dmg_ = greaterEq(
  tally.hexerei,
  2,
  equal(
    condLockHomework,
    'on',
    equal(
      condLockCreateSilver,
      'on',
      // Hexerei check works even for display since Albedo must also be Hexerei
      equal(
        target.flags.isHexerei,
        1,
        min(
          prod(percent(dm.lockedPassive.hexDmg_), input.total.def, 1 / 1000),
          percent(dm.lockedPassive.maxHexDmg_)
        )
      )
    )
  )
)
export const lockCreateSilver_charged_dmg_ = infoMut(
  { ...lockCreateSilver_normal_dmg_ },
  { path: 'charged_dmg_', isTeamBuff: true }
)
export const lockCreateSilver_plunging_dmg_ = infoMut(
  { ...lockCreateSilver_normal_dmg_ },
  { path: 'plunging_dmg_', isTeamBuff: true }
)
export const lockCreateSilver_skill_dmg_ = infoMut(
  { ...lockCreateSilver_normal_dmg_ },
  { path: 'skill_dmg_', isTeamBuff: true }
)
export const lockCreateSilver_burst_dmg_ = infoMut(
  { ...lockCreateSilver_normal_dmg_ },
  { path: 'burst_dmg_', isTeamBuff: true }
)

export const [condA1LockSilverPath, condA1LockSilver] = cond(
  key,
  'a1LockSilver'
)
export const a1LockSilver_blossom_dmgInc = greaterEq(
  input.asc,
  1,
  equal(
    condLockHomework,
    'on',
    greaterEq(
      tally.hexerei,
      2,
      equal(
        condA1LockSilver,
        'on',
        prod(percent(dm.passive1.isotomaDmgInc), input.total.def)
      )
    )
  )
)

export const [condC1LockAfterSkillPath, condC1LockAfterSkill] = cond(
  key,
  'c1LockAfterSkill'
)
export const c1LockAfterSkill_def_ = greaterEq(
  input.constellation,
  1,
  equal(
    condLockHomework,
    'on',
    equal(condC1LockAfterSkill, 'on', dm.constellation1.def_)
  )
)

export const c2LockFatalStacks_eleMas = greaterEq(
  input.constellation,
  2,
  greaterEq(
    input.asc,
    4,
    equal(
      condLockHomework,
      'on',
      equal(condC2Stacks, '4', dm.constellation2.eleMas)
    )
  )
)

export const [condC4LockAfterJumpPath, condC4LockAfterJump] = cond(
  key,
  'c4LockAfterJump'
)
export const c4LockAfterJump_plunging_impact_dmg_disp = infoMut(
  greaterEq(
    input.constellation,
    4,
    equal(
      condLockHomework,
      'on',
      equal(condC4LockAfterJump, 'on', dm.constellation4.plunging_impact_dmg_)
    )
  ),
  { path: 'plunging_impact_dmg_', isTeamBuff: true }
)
const c4LockAfterJump_plunging_impact_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  c4LockAfterJump_plunging_impact_dmg_disp
)

export const [condC6LockAfterDestroyPath, condC6LockAfterDestroy] = cond(
  key,
  'c6LockAfterDestroy'
)
export const c6LockAfterDestroy_fatal_dmgInc = greaterEq(
  input.constellation,
  6,
  equal(
    condLockHomework,
    'on',
    equal(
      condC6LockAfterDestroy,
      'on',
      prod(percent(dm.constellation6.dmgInc), input.total.def)
    )
  )
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    dmg1: dmgNode('atk', dm.charged.dmg1, 'charged'),
    dmg2: dmgNode('atk', dm.charged.dmg2, 'charged'),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    dmg: dmgNode('atk', dm.skill.skillDmg, 'skill'),
    blossom: dmgNode('def', dm.skill.blossomDmg, 'skill', {
      premod: {
        skill_dmg_: p1_blossom_dmg_,
        skill_dmgInc: a1LockSilver_blossom_dmgInc,
      },
    }),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.burstDmg, 'burst'),
    blossom: dmgNode('atk', dm.burst.blossomDmg, 'burst', {
      premod: {
        burst_dmgInc: c6LockAfterDestroy_fatal_dmgInc,
      },
    }),
  },
  constellation2: {
    dmg: greaterEq(
      input.constellation,
      2,
      equal(
        condLockHomework,
        'on',
        customDmgNode(
          prod(percent(dm.constellation2.dmg), input.total.def),
          'burst'
        )
      )
    ),
  },
}

export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  teamBuff: {
    premod: {
      eleMas: sum(p2Burst_eleMas, c2LockFatalStacks_eleMas),
      normal_dmg_: sum(
        lockCreateSolar_normal_dmg_,
        lockCreateSilver_normal_dmg_
      ),
      charged_dmg_: sum(
        lockCreateSolar_charged_dmg_,
        lockCreateSilver_charged_dmg_
      ),
      plunging_dmg_: sum(
        lockCreateSolar_plunging_dmg_,
        lockCreateSilver_plunging_dmg_,
        c4_plunging_dmg_
      ),
      plunging_impact_dmg_: c4LockAfterJump_plunging_impact_dmg_,
      skill_dmg_: sum(lockCreateSolar_skill_dmg_, lockCreateSilver_skill_dmg_),
      burst_dmg_: sum(lockCreateSolar_burst_dmg_, lockCreateSilver_burst_dmg_),
      all_dmg_: c6_Crystal_all_dmg_,
    },
  },
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    burst_dmgInc: c2_burst_dmgInc,
    def_: c1LockAfterSkill_def_,
  },
  flags: { isHexerei: lockHomework_hexerei },
})
infoMut(dmgFormulas.burst.blossom, { multi: dm.burst.blossomAmt })
infoMut(lockCreateSolar_normal_dmg_, { path: 'normal_dmg_', isTeamBuff: true })
infoMut(lockCreateSilver_normal_dmg_, { path: 'normal_dmg_', isTeamBuff: true })
