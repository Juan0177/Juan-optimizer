import { objKeyValMap } from '@genshin-optimizer/common/util'
import { allElementKeys, type CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  active,
  equal,
  greaterEq,
  inactive1,
  inactive2,
  inactive3,
  input,
  min,
  percent,
  prod,
  subscript,
  sum,
  tally,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { any, cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
  shieldElement,
  shieldNodeTalent,
} from './dataUtil'

export const key = 'Nicole' satisfies CharacterKey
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
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[a++],
    stam: skillParam_gen.auto[a++][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    skillDmg: skillParam_gen.skill[s++],
    shieldMult: skillParam_gen.skill[s++],
    shieldFlat: skillParam_gen.skill[s++],
    shieldDuration: skillParam_gen.skill[s++][0],
    atkRatio: skillParam_gen.skill[s++],
    maxAtk: skillParam_gen.skill[s++],
    graceDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    projectionDmg: skillParam_gen.burst[b++],
    projectionCount: skillParam_gen.burst[b++][0],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    duration: skillParam_gen.passive1[0][0],
    fieldTime: skillParam_gen.passive1[1][0],
    atk: skillParam_gen.passive1[2][0],
  },
  passive2: {
    duration: skillParam_gen.passive2[0][0],
  },
  passive3: {
    cd: skillParam_gen.passive3![0][0],
  },
  lockedPassive: {
    projection_dmgInc: skillParam_gen.lockedPassive![0][0],
  },
  constellation1: {
    dmg: skillParam_gen.constellation1[0],
    cd: skillParam_gen.constellation1[1],
  },
  constellation2: {
    atk: skillParam_gen.constellation2[0],
    ele_enemyRes_: -skillParam_gen.constellation2[1],
  },
  constellation4: {
    duration: skillParam_gen.constellation4[0],
    cd: skillParam_gen.constellation4[1],
    dmgInc: skillParam_gen.constellation4[2],
    triggerQuota: skillParam_gen.constellation4[3],
  },
  constellation6: {
    enemyDefIgn_: skillParam_gen.constellation6[0],
  },
} as const

export const [condLockHomeworkPath, condLockHomework] = cond(
  key,
  'lockHomework'
)
const lockHomework_hexerei = equal(condLockHomework, 'on', 1)

const skillShield = shieldNodeTalent(
  'atk',
  dm.skill.shieldMult,
  dm.skill.shieldFlat,
  'skill'
)

export const [condSkillGraceActivePath, condSkillGraceActive] = cond(
  key,
  'skillGraceActive'
)
export const [condA1GuidanceActivePath, condA1GuidanceActive] = cond(
  key,
  'a1GuidanceActive'
)
export const [condA4NicoleGuidancePath, condA4NicoleGuidance] = cond(
  key,
  'a4NicoleGuidance'
)
export const a4NicoleGuidanceActive_atk = greaterEq(
  input.asc,
  4,
  equal(
    condSkillGraceActive,
    'on',
    equal(condA4NicoleGuidance, 'on', dm.passive1.atk)
  )
)
export const c2GraceActive_atk = greaterEq(
  input.constellation,
  2,
  equal(condSkillGraceActive, 'on', dm.constellation2.atk)
)
// Skill cast removes Nicole's own A4/C2 premod ATK buffs before snapshotting FIGHT_PROP_NONEXTRA_ATTACK
export const skillGraceActive_atk = equal(
  condSkillGraceActive,
  'on',
  min(
    prod(
      subscript(input.total.skillIndex, dm.skill.atkRatio, { unit: '%' }),
      sum(
        input.premod.atk,
        prod(-1, c2GraceActive_atk),
        prod(-1, a4NicoleGuidanceActive_atk)
      )
    ),
    subscript(input.total.skillIndex, dm.skill.maxAtk)
  )
)
const a1GuidanceActive_atk = unequal(
  target.charKey,
  key,
  equal(
    condSkillGraceActive,
    'on',
    any(
      dm.passive1.atk,
      greaterEq(
        input.asc,
        1,
        equal(
          condA1GuidanceActive,
          'on',
          equal(active.charKey, target.charKey, 1)
        )
      ),
      greaterEq(
        input.constellation,
        6,
        greaterEq(input.asc, 4, equal(condA4NicoleGuidance, 'on', 1))
      )
    )
  )
)

export const c2GuidanceActive_eleRes_obj = objKeyValMap(
  allElementKeys,
  (ele) =>
    [
      `${ele}_enemyRes_`,
      greaterEq(
        input.constellation,
        2,
        equal(
          condSkillGraceActive,
          'on',
          any(
            dm.constellation2.ele_enemyRes_,
            greaterEq(
              input.asc,
              1,
              equal(
                condA1GuidanceActive,
                'on',
                unequal(active.charKey, key, equal(active.charEle, ele, 1))
              )
            ),
            greaterEq(
              input.constellation,
              6,
              greaterEq(
                input.asc,
                4,
                equal(
                  condA4NicoleGuidance,
                  'on',
                  any(
                    1,
                    equal(active.charEle, ele, 1),
                    equal(inactive1.charEle, ele, 1),
                    equal(inactive2.charEle, ele, 1),
                    equal(inactive3.charEle, ele, 1)
                  )
                )
              )
            ),
            greaterEq(
              input.asc,
              4,
              equal(condA4NicoleGuidance, 'on', equal(ele, 'pyro', 1))
            )
          )
        )
      ),
    ] as const
)

export const [condC4PathfinderPath, condC4Pathfinder] = cond(
  key,
  'c4Pathfinder'
)
export const c4Pathfinder_normal_dmgInc = greaterEq(
  input.constellation,
  4,
  equal(
    condC4Pathfinder,
    'on',
    prod(percent(dm.constellation4.dmgInc), input.total.atk)
  )
)
export const c4Pathfinder_charged_dmgInc = { ...c4Pathfinder_normal_dmgInc }
export const c4Pathfinder_plunging_dmgInc = { ...c4Pathfinder_normal_dmgInc }
export const c4Pathfinder_skill_dmgInc = { ...c4Pathfinder_normal_dmgInc }
export const c4Pathfinder_burst_dmgInc = { ...c4Pathfinder_normal_dmgInc }

const c6Guidance_enemyDefIgn_disp = greaterEq(
  input.constellation,
  6,
  equal(
    condSkillGraceActive,
    'on',
    any(
      dm.constellation6.enemyDefIgn_,
      greaterEq(input.asc, 1, equal(condA1GuidanceActive, 'on', 1)),
      greaterEq(input.asc, 4, equal(condA4NicoleGuidance, 'on', 1))
    )
  )
)
export const c6Guidance_enemyDefIgn_ = any(
  c6Guidance_enemyDefIgn_disp,
  greaterEq(
    input.asc,
    1,
    equal(
      condA1GuidanceActive,
      'on',
      unequal(target.charKey, key, equal(active.charKey, target.charKey, 1))
    )
  ),
  greaterEq(input.asc, 4, equal(condA4NicoleGuidance, 'on', 1))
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
    skillDmg: dmgNode('atk', dm.skill.skillDmg, 'skill'),
    shield: skillShield,
    shieldPyro: shieldElement('pyro', skillShield),
    skillGraceActive_atk,
  },
  burst: {
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
    // Projection DMG is handled on each individual character in dataUtil.tsx
  },
  lockedPassive: {
    projectionDmgInc: equal(
      condLockHomework,
      'on',
      greaterEq(
        tally.hexerei,
        2,
        prod(percent(dm.lockedPassive.projection_dmgInc), input.total.atk)
      )
    ),
  },
  // Constellation 1 Projection DMG is handled same as above
  constellation4: {
    c4Pathfinder_normal_dmgInc,
    c4Pathfinder_charged_dmgInc,
    c4Pathfinder_plunging_dmgInc,
    c4Pathfinder_skill_dmgInc,
    c4Pathfinder_burst_dmgInc,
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
      atk: a4NicoleGuidanceActive_atk,
    },
    teamBuff: {
      premod: {
        ...c2GuidanceActive_eleRes_obj,
        normal_dmgInc: c4Pathfinder_normal_dmgInc,
        charged_dmgInc: c4Pathfinder_charged_dmgInc,
        plunging_dmgInc: c4Pathfinder_plunging_dmgInc,
        skill_dmgInc: c4Pathfinder_skill_dmgInc,
        burst_dmgInc: c4Pathfinder_burst_dmgInc,
        enemyDefIgn_: c6Guidance_enemyDefIgn_,
      },
      total: {
        atk: skillGraceActive_atk,
      },
    },
    flags: { isHexerei: lockHomework_hexerei },
  },
  {
    teamBuff: {
      premod: {
        atk: a1GuidanceActive_atk,
      },
    },
  },
  {
    teamBuff: {
      premod: {
        atk: c2GraceActive_atk,
      },
    },
  }
)
