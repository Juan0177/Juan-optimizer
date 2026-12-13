import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allElementKeys } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  input,
  lookup,
  min,
  naught,
  percent,
  prod,
  subscript,
  target,
  threshold,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  healNode,
  healNodeTalent,
  plungingDmgNodes,
} from './dataUtil'
import { enlightened, targetEnlightened } from './enlightened'

export const key = 'Xianyun' satisfies CharacterKey
export const en = enlightened(key, 'yin')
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
      skillParam_gen.auto[a++], // 4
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
    trailDmg: skillParam_gen.skill[s++],
    firstLeapDmg: skillParam_gen.skill[s++],
    secondLeapDmg: skillParam_gen.skill[s++],
    thirdLeapDmg: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    instantDmg: skillParam_gen.burst[b++],
    coordinatedDmg: skillParam_gen.burst[b++],
    instantHealFlat: skillParam_gen.burst[b++],
    instantHealMult: skillParam_gen.burst[b++],
    deviceHealFlat: skillParam_gen.burst[b++],
    deviceHealMult: skillParam_gen.burst[b++],
    deviceHealInterval: skillParam_gen.burst[b++][0],
    dmgTriggers: skillParam_gen.burst[b++][0],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    critRate: [
      skillParam_gen.passive1[0][0],
      skillParam_gen.passive1[1][0],
      skillParam_gen.passive1[2][0],
      skillParam_gen.passive1[3][0],
    ],
    duration: skillParam_gen.passive1[4][0],
    critDMG: [
      skillParam_gen.passive1[5][0],
      skillParam_gen.passive1[6][0],
      skillParam_gen.passive1[7][0],
      skillParam_gen.passive1[8][0],
    ],
  },
  lockedPassive: {
    burstDurationInc: 4,
    grandAccordRes_: 0.4,
    grandAccordResDuration: 4.5,
  },
  constellation1: {
    extraStackCd: skillParam_gen.constellation1[0],
  },
  passive2: {
    plunging_dmg_inc: skillParam_gen.passive2[0][0],
    maxAtk: skillParam_gen.passive2[1][0],
    triggerInterval: skillParam_gen.passive2[2][0],
  },
  constellation2: {
    atk_: skillParam_gen.constellation2[0],
    duration: skillParam_gen.constellation2[1],
    plunging_dmg_inc_mult: skillParam_gen.constellation2[2],
    otherAtk_: skillParam_gen.constellation2[3],
  },
  constellation4: {
    heal1: skillParam_gen.constellation4[0],
    heal2: skillParam_gen.constellation4[1],
    heal3: skillParam_gen.constellation4[2],
    cd: skillParam_gen.constellation4[3],
  },
  constellation6: {
    skill_critDMG_: [
      skillParam_gen.constellation6[0],
      skillParam_gen.constellation6[1],
      skillParam_gen.constellation6[2],
    ],
    cd: skillParam_gen.constellation6[3],
    defRedDuration: skillParam_gen.constellation6[5],
    defRed_: skillParam_gen.constellation6[6],
  },
} as const

export const a1StacksArr = range(1, 4)
export const [condA1StacksPath, condA1Stacks] = cond(key, 'a1Stacks')
export const a1_plunging_critRate_ = greaterEq(
  input.asc,
  1,
  lookup(
    condA1Stacks,
    objKeyMap(a1StacksArr, (stack) => percent(dm.passive1.critRate[stack - 1])),
    naught
  )
)

/** Enlightened: Storm Pinion also gives Plunging CRIT DMG */
export const a1_plunging_critDMG_ = greaterEq(
  input.asc,
  1,
  equal(
    en.isEnlightened,
    1,
    lookup(
      condA1Stacks,
      objKeyMap(a1StacksArr, (stack) =>
        percent(dm.passive1.critDMG[stack - 1])
      ),
      naught
    )
  ),
  { path: 'plunging_critDMG_' }
)

export const [condA4HasStacksPath, condA4HasStacks] = cond(key, 'a4HasStacks')
const a4HasStacks_plunging_dmg_inc = greaterEq(
  input.asc,
  4,
  equal(
    condA4HasStacks,
    'on',
    prod(
      prod(
        threshold(
          input.constellation,
          2,
          percent(
            (1 + dm.constellation2.plunging_dmg_inc_mult) *
              dm.passive2.plunging_dmg_inc
          ),
          percent(dm.passive2.plunging_dmg_inc)
        ),
        min(input.total.atk, constant(dm.passive2.maxAtk))
      )
    )
  )
)

export const [condC2AfterSkillPath, condC2AfterSkill] = cond(
  key,
  'c2AfterSkill'
)
export const c2AfterSkill_atk_ = greaterEq(
  input.constellation,
  2,
  equal(condC2AfterSkill, 'on', dm.constellation2.atk_)
)
/** C2 Accord: the other Enlightened members' ATK +50% for its duration */
export const c2Other_atk_disp = greaterEq(
  input.constellation,
  2,
  equal(
    en.accord,
    1,
    equal(condC2AfterSkill, 'on', percent(dm.constellation2.otherAtk_))
  ),
  { path: 'atk_', isTeamBuff: true }
)
const c2Other_atk_ = unequal(
  target.charKey,
  key,
  targetEnlightened(c2Other_atk_disp)
)

export const [condC6DefRedPath, condC6DefRed] = cond(key, 'c6DefRed')
export const c6_enemyDefRed_ = greaterEq(
  input.constellation,
  6,
  equal(
    en.accord,
    1,
    equal(condC6DefRed, 'on', percent(dm.constellation6.defRed_))
  )
)

/** Grand Accord: Starwicker's hits shred the active member's element's RES by 40% (4.5 s) */
export const [condGrandAccordResPath, condGrandAccordRes] = cond(
  key,
  'grandAccordRes'
)
export const grandAccord_enemyRes_ = objKeyMap(
  allElementKeys.map((ele) => `${ele}_enemyRes_` as const),
  (stat) =>
    equal(
      en.isEnlightened,
      1,
      equal(
        en.grandAccord,
        1,
        equal(
          condGrandAccordRes,
          stat.replace('_enemyRes_', ''),
          percent(-dm.lockedPassive.grandAccordRes_)
        )
      )
    )
)

export const c6SkyladderUsesArr = range(1, 3)
export const [condC6SkyladderUsesPath, condC6SkyladderUses] = cond(
  key,
  'c6SkyladderUses'
)
export const c6Wave_critDMG_ = greaterEq(
  input.constellation,
  6,
  lookup(
    condC6SkyladderUses,
    objKeyMap(c6SkyladderUsesArr, (uses) =>
      percent(dm.constellation6.skill_critDMG_[uses - 1])
    ),
    naught
  )
)

const leapDmg = (lvlMultiplier: number[]) =>
  customDmgNode(
    prod(
      subscript(input.total.skillIndex, lvlMultiplier, { unit: '%' }),
      input.total.atk
    ),
    'plunging_impact',
    {
      premod: {
        plunging_critDMG_: c6Wave_critDMG_,
      },
    }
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
    trailDmg: dmgNode('atk', dm.skill.trailDmg, 'skill'),
    firstLeapDmg: leapDmg(dm.skill.firstLeapDmg),
    secondLeapDmg: leapDmg(dm.skill.secondLeapDmg),
    thirdLeapDmg: leapDmg(dm.skill.thirdLeapDmg),
  },
  burst: {
    instantDmg: dmgNode('atk', dm.burst.instantDmg, 'burst'),
    coordinatedDmg: dmgNode('atk', dm.burst.coordinatedDmg, 'burst'),
    instantHeal: healNodeTalent(
      'atk',
      dm.burst.instantHealMult,
      dm.burst.instantHealFlat,
      'burst'
    ),
    deviceHeal: healNodeTalent(
      'atk',
      dm.burst.deviceHealMult,
      dm.burst.deviceHealFlat,
      'burst'
    ),
  },
  passive2: {
    a4HasStacks_plunging_dmg_inc,
  },
  constellation4: {
    heal1: greaterEq(
      input.constellation,
      4,
      healNode('atk', percent(dm.constellation4.heal1), 0)
    ),
    heal2: greaterEq(
      input.constellation,
      4,
      healNode('atk', percent(dm.constellation4.heal2), 0)
    ),
    heal3: greaterEq(
      input.constellation,
      4,
      healNode('atk', percent(dm.constellation4.heal3), 0)
    ),
  },
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC5,
    burstBoost: burstC3,
    atk_: c2AfterSkill_atk_,
  },
  teamBuff: {
    premod: {
      plunging_impact_dmgInc: a4HasStacks_plunging_dmg_inc,
      plunging_critRate_: a1_plunging_critRate_,
      plunging_critDMG_: a1_plunging_critDMG_,
      atk_: c2Other_atk_,
      enemyDefRed_: c6_enemyDefRed_,
      ...grandAccord_enemyRes_,
    },
  },
  flags: en.flags,
})
