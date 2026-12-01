import { objKeyMap } from '@genshin-optimizer/common/util'
import { absorbableEle, type CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  percent,
  prod,
  sum,
  tally,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond, condReadNode } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'

export const key = 'Sucrose' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

export const [condLockHomeworkPath, condLockHomework] = cond(
  key,
  'lockHomework'
)
export const lockHomework_hexerei = equal(condLockHomework, 'on', 1)

let a = 0,
  s = 0,
  b = 0,
  p1 = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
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
    press: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dot: skillParam_gen.burst[b++],
    dmg_: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    eleMas: skillParam_gen.passive1[p1++][0],
    duration: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    eleMas_: skillParam_gen.passive2[p2++][0],
    duration: skillParam_gen.passive2[p2++][0],
  },
  lockedPassive: {
    smallDuration: skillParam_gen.lockedPassive![0][0],
    small_dmg_: skillParam_gen.lockedPassive![1][0],
    largeDuration: skillParam_gen.lockedPassive![2][0],
    large_dmg_: skillParam_gen.lockedPassive![3][0],
  },
  constellation2: {
    durationInc: skillParam_gen.constellation2[0],
  },
  constellation6: {
    ele_dmg_: skillParam_gen.constellation6[0],
    hex_dmg_: skillParam_gen.constellation6[1],
  },
} as const

export const [condAbsorptionPath, condAbsorption] = cond(key, 'absorption')
// A1 Swirl Reaction Element
export const condSwirlPaths = objKeyMap(absorbableEle, (ele) => [
  key,
  `swirl${ele}`,
])
export const condSwirls = objKeyMap(absorbableEle, (ele) =>
  condReadNode(condSwirlPaths[ele])
)
// Set to "hit" if skill hit opponents
export const [condSkillHitOpponentPath, condSkillHitOpponent] = cond(
  key,
  'skillHit'
)

// Conditional Output
export const asc1Disp = greaterEq(input.asc, 1, dm.passive1.eleMas)
const asc1 = objKeyMap(absorbableEle, (ele) =>
  unequal(
    target.charKey,
    key, // Not applying to Sucrose
    equal(target.charEle, condSwirls[ele], asc1Disp),
    { path: 'eleMas', isTeamBuff: true }
  )
) // And element matches the swirl
const asc4OptNode = infoMut(
  greaterEq(
    input.asc,
    4,
    prod(percent(dm.passive2.eleMas_), input.premod.eleMas)
  ),
  { path: 'eleMas', isTeamBuff: true }
)
export const asc4Disp = infoMut(
  equal('hit', condSkillHitOpponent, asc4OptNode),
  { path: 'eleMas' }
)
const asc4 = unequal(target.charKey, key, asc4Disp)

const c6Base = greaterEq(
  input.constellation,
  6,
  percent(dm.constellation6.ele_dmg_)
)
export const c6Bonus = objKeyMap(
  absorbableEle.map((ele) => `${ele}_dmg_` as const),
  (key) => equal(condAbsorption, key.slice(0, -5), c6Base)
)

export const [condLockAfterSkillPath, condLockAfterSkill] = cond(
  key,
  'lockAfterSkill'
)
export const lockAfterSkill_normal_dmg_ = greaterEq(
  tally.hexerei,
  2,
  equal(
    condLockHomework,
    'on',
    equal(condLockAfterSkill, 'on', dm.lockedPassive.small_dmg_)
  )
)
export const lockAfterSkill_charged_dmg_ = infoMut(
  { ...lockAfterSkill_normal_dmg_ },
  { path: 'charged_dmg_', isTeamBuff: true }
)
export const lockAfterSkill_plunging_dmg_ = infoMut(
  { ...lockAfterSkill_normal_dmg_ },
  { path: 'plunging_dmg_', isTeamBuff: true }
)
export const lockAfterSkill_skill_dmg_ = infoMut(
  { ...lockAfterSkill_normal_dmg_ },
  { path: 'skill_dmg_', isTeamBuff: true }
)
export const lockAfterSkill_burst_dmg_ = infoMut(
  { ...lockAfterSkill_normal_dmg_ },
  { path: 'burst_dmg_', isTeamBuff: true }
)

export const [condLockAfterBurstPath, condLockAfterBurst] = cond(
  key,
  'lockAfterBurst'
)
export const lockAfterBurst_normal_dmg_ = greaterEq(
  tally.hexerei,
  2,
  equal(
    condLockHomework,
    'on',
    equal(condLockAfterBurst, 'on', dm.lockedPassive.large_dmg_)
  )
)
export const lockAfterBurst_charged_dmg_ = infoMut(
  { ...lockAfterBurst_normal_dmg_ },
  { path: 'charged_dmg_', isTeamBuff: true }
)
export const lockAfterBurst_plunging_dmg_ = infoMut(
  { ...lockAfterBurst_normal_dmg_ },
  { path: 'plunging_dmg_', isTeamBuff: true }
)
export const lockAfterBurst_skill_dmg_ = infoMut(
  { ...lockAfterBurst_normal_dmg_ },
  { path: 'skill_dmg_', isTeamBuff: true }
)
export const lockAfterBurst_burst_dmg_ = infoMut(
  { ...lockAfterBurst_normal_dmg_ },
  { path: 'burst_dmg_', isTeamBuff: true }
)

const c6LockBase = greaterEq(
  input.constellation,
  6,
  equal(
    condLockHomework,
    'on',
    equal(target.flags.isHexerei, 1, percent(dm.constellation6.hex_dmg_))
  )
)
export const c6LockBonus = objKeyMap(
  absorbableEle.map((ele) => `${ele}_dmg_` as const),
  (key) => equal(condAbsorption, key.slice(0, -5), c6LockBase)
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
    press: dmgNode('atk', dm.skill.press, 'skill'),
  },
  burst: {
    dot: dmgNode('atk', dm.burst.dot, 'burst'),
    ...Object.fromEntries(
      absorbableEle.map((key) => [
        key,
        equal(
          condAbsorption,
          key,
          dmgNode('atk', dm.burst.dmg_, 'burst', {
            hit: { ele: constant(key) },
          })
        ),
      ])
    ),
  },
  passive2: {
    asc4OptNode,
  },
}

export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)
export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC3,
    burstBoost: nodeC5,
  },
  teamBuff: {
    total: { eleMas: asc4 },
    premod: {
      ...objKeyMap(Object.keys(c6Bonus), (k) =>
        sum(c6Bonus[k], c6LockBonus[k])
      ),
      eleMas: sum(...Object.values(asc1)),
      normal_dmg_: sum(lockAfterSkill_normal_dmg_, lockAfterBurst_normal_dmg_),
      charged_dmg_: sum(
        lockAfterSkill_charged_dmg_,
        lockAfterBurst_charged_dmg_
      ),
      plunging_dmg_: sum(
        lockAfterSkill_plunging_dmg_,
        lockAfterBurst_plunging_dmg_
      ),
      skill_dmg_: sum(lockAfterSkill_skill_dmg_, lockAfterBurst_skill_dmg_),
      burst_dmg_: sum(lockAfterSkill_burst_dmg_, lockAfterBurst_burst_dmg_),
    },
  },
  flags: { isHexerei: lockHomework_hexerei },
})
infoMut(lockAfterSkill_normal_dmg_, { path: 'normal_dmg_', isTeamBuff: true })
infoMut(lockAfterBurst_normal_dmg_, { path: 'normal_dmg_', isTeamBuff: true })
