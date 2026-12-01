import { objKeyMap, objKeyValMap, range } from '@genshin-optimizer/common/util'
import { absorbableEle, type CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  active,
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  max,
  min,
  naught,
  percent,
  prod,
  sum,
  tally,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { any, cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Prune' satisfies CharacterKey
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
    ringDmg: skillParam_gen.skill[s++],
    clangDmg: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    bellDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    dmg: skillParam_gen.passive1[0][0],
  },
  passive2: {
    dmg_: skillParam_gen.passive2[0][0],
    duration: skillParam_gen.passive2[1][0],
    maxDmg_: skillParam_gen.passive2[2][0],
    atkThresh: skillParam_gen.passive2[3][0],
  },
  lockedPassive: {
    selfAtk_: skillParam_gen.lockedPassive![0][0],
    selfDuration: skillParam_gen.lockedPassive![1][0],
    teamAtk_: skillParam_gen.lockedPassive![2][0],
    teamDuration: skillParam_gen.lockedPassive![3][0],
  },
  constellation1: {
    energyRegen: skillParam_gen.constellation1[0],
  },
  constellation2: {
    atk_: skillParam_gen.constellation2[0],
    moreAtk_: skillParam_gen.constellation2[1],
    maxAtk_: skillParam_gen.constellation2[2],
  },
  constellation4: {
    dmg: skillParam_gen.constellation4[0],
  },
  constellation6: {
    durationInc: skillParam_gen.constellation6[0],
    atk: skillParam_gen.constellation6[1],
    duration: skillParam_gen.constellation6[2],
  },
} as const

export const [condLockHomeworkPath, condLockHomework] = cond(
  key,
  'lockHomework'
)
const lockHomework_hexerei = equal(condLockHomework, 'on', 1)

export const [condA4RallyPath, condA4Rally] = cond(key, 'a4Rally')
const rallyBuffs = [
  'normal_dmg_',
  'charged_dmg_',
  'plunging_dmg_',
  'skill_dmg_',
  'burst_dmg_',
]
export const a4Rally_dmg_dispObj = objKeyMap(rallyBuffs, (k) =>
  infoMut(
    greaterEq(
      input.asc,
      4,
      equal(
        condA4Rally,
        'on',
        max(
          min(
            prod(
              percent(dm.passive2.dmg_),
              sum(input.premod.atk, -dm.passive2.atkThresh)
            ),
            percent(dm.passive2.maxDmg_)
          ),
          naught
        )
      )
    ),
    { path: k, isTeamBuff: true }
  )
)
const a4Rally_dmg_obj = objKeyMap(rallyBuffs, (k) =>
  unequal(target.charKey, key, a4Rally_dmg_dispObj[k])
)

const [, condTimeline] = cond(key, 'timeline')
const [, condHexRecipient] = cond(key, 'hexRecipient')
const [, condC6Recipient] = cond(key, 'c6Recipient')

export const [condLockRallyReactionPath, condLockRallyReaction] = cond(
  key,
  'lockRallyReaction'
)
export const lockRallyReaction_selfAtk_ = greaterEq(
  tally.hexerei,
  2,
  equal(
    condLockHomework,
    'on',
    greaterEq(
      input.asc,
      4,
      unequal(condLockRallyReaction, undefined, dm.lockedPassive.selfAtk_)
    )
  )
)
export const lockRallyReaction_teamAtk_disp = infoMut(
  greaterEq(
    tally.hexerei,
    2,
    equal(
      condLockHomework,
      'on',
      greaterEq(
        input.asc,
        4,
        prod(
          sum(
            equal(condTimeline, 'on', equal(condHexRecipient, 'on', 1)),
            unequal(
              condTimeline,
              'on',
              equal(condLockRallyReaction, 'swirl', 1)
            )
          ),
          equal(target.flags.isHexerei, 1, dm.lockedPassive.teamAtk_)
        )
      )
    )
  ),
  { path: 'atk_', isTeamBuff: true }
)
// Technically non-anemo can trigger this, but it requires enemy with anemo aura, which is not really a thing
const lockRallyReaction_teamAtk_ = equal(
  target.charEle,
  'anemo',
  unequal(target.charKey, key, lockRallyReaction_teamAtk_disp)
)

export const [condC2StackPath, condC2Stack] = cond(key, 'c2Stack')
export const c2StackArr = range(
  0,
  (dm.constellation2.maxAtk_ - dm.constellation2.atk_) /
    dm.constellation2.moreAtk_
)
export const c2StackAtk_ = greaterEq(
  input.constellation,
  2,
  unequal(
    condC2Stack,
    undefined,
    sum(
      percent(dm.constellation2.atk_),
      prod(
        percent(dm.constellation2.moreAtk_),
        lookup(
          condC2Stack,
          objKeyMap(c2StackArr, (s) => constant(s)),
          naught
        )
      )
    )
  )
)

export const [condC6RallyReactionPath, condC6RallyReaction] = cond(
  key,
  'c6RallyReaction'
)
export const c6RallyReaction_atk = greaterEq(
  input.constellation,
  6,
  greaterEq(
    input.asc,
    4,
    sum(
      equal(
        condTimeline,
        'on',
        any(
          dm.constellation6.atk,
          equal(target.charKey, key, equal(condC6RallyReaction, 'on', 1)),
          unequal(target.charKey, key, equal(condC6Recipient, 'on', 1))
        )
      ),
      unequal(
        condTimeline,
        'on',
        equal(
          condC6RallyReaction,
          'on',
          any(
            dm.constellation6.atk,
            equal(target.charKey, key, 1),
            equal(active.charKey, target.charKey, 1)
          )
        )
      )
    )
  )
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
    ringDmg: dmgNode('atk', dm.skill.ringDmg, 'skill'),
    ...objKeyValMap(absorbableEle, (ele) => [
      `clang${ele}Dmg`,
      dmgNode('atk', dm.skill.clangDmg, 'skill', hitEle[ele]),
    ]),
  },
  burst: {
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
    bellDmg: dmgNode('atk', dm.burst.bellDmg, 'burst'),
  },
  passive1: objKeyValMap(absorbableEle, (ele) => [
    `${ele}Dmg`,
    greaterEq(
      input.asc,
      1,
      customDmgNode(
        prod(percent(dm.passive1.dmg), input.total.atk),
        'burst',
        hitEle[ele]
      )
    ),
  ]),
  passive2: a4Rally_dmg_dispObj,
  constellation4: objKeyValMap(absorbableEle, (ele) => [
    `${ele}Dmg`,
    greaterEq(
      input.constellation,
      4,
      customDmgNode(
        prod(percent(dm.constellation4.dmg), input.total.atk),
        'burst',
        hitEle[ele]
      )
    ),
  ]),
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(
  key,
  dmgFormulas,
  {
    premod: {
      skillBoost: skillC5,
      burstBoost: burstC3,
      atk_: lockRallyReaction_selfAtk_,
    },
    teamBuff: {
      premod: {
        ...a4Rally_dmg_obj,
        atk_: lockRallyReaction_teamAtk_,
        atk: c6RallyReaction_atk,
      },
    },
    flags: { isHexerei: lockHomework_hexerei },
  },
  {
    premod: {
      atk_: c2StackAtk_,
    },
  }
)
