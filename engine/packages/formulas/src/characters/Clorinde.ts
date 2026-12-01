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
  min,
  naught,
  percent,
  prod,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Clorinde' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
      skillParam_gen.auto[(a += 2)], // 3x2
      skillParam_gen.auto[(a += 3)], // 4x3
      skillParam_gen.auto[++a], // 5
    ],
  },
  charged: {
    dmg: skillParam_gen.auto[++a],
    stam: skillParam_gen.auto[++a][0],
  },
  plunging: {
    dmg: skillParam_gen.auto[++a],
    low: skillParam_gen.auto[++a],
    high: skillParam_gen.auto[++a],
  },
  skill: {
    normalDmg: skillParam_gen.skill[s++],
    piercingDmg: skillParam_gen.skill[s++],
    bond: skillParam_gen.skill[s++][0],
    thrust1Dmg: skillParam_gen.skill[s++],
    thrust2Dmg: skillParam_gen.skill[s++],
    thrust2Heal: skillParam_gen.skill[s++][0],
    thrust3Dmg: skillParam_gen.skill[s++],
    thrust3Heal: skillParam_gen.skill[s++][0],
    bondHealConvert: skillParam_gen.skill[s++][0],
    bladeDmg: skillParam_gen.skill[s++],
    bladeInterval: skillParam_gen.skill[s++][0],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    bond: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    duration: skillParam_gen.passive1[0][0],
    maxDmgInc: skillParam_gen.passive1[1][0],
    atkRatio: skillParam_gen.passive1[2][0],
    maxStacks: 3,
  },
  passive2: {
    bondThreshold: skillParam_gen.passive2[0][0],
    bondHealConvert: skillParam_gen.passive2[1][0],
    critRate_: skillParam_gen.passive2[2][0],
    duration: skillParam_gen.passive2[3][0],
    maxStacks: 2,
  },
  constellation1: {
    idk: skillParam_gen.constellation1[0],
    dmg: skillParam_gen.constellation1[1],
    cd: skillParam_gen.constellation1[2],
    multi: 2,
  },
  constellation2: {
    maxDmgInc: skillParam_gen.constellation2[0],
    atkRatio: skillParam_gen.constellation2[1],
  },
  constellation4: {
    burst_dmg_: skillParam_gen.constellation4[0],
    max_burst_dmg_: skillParam_gen.constellation4[1],
  },
  constellation6: {
    critRate_: skillParam_gen.constellation6[0],
    critDMG_: skillParam_gen.constellation6[1],
    dmgReducDuration: skillParam_gen.constellation6[2],
    dmgReduc: skillParam_gen.constellation6[3],
    dmg: skillParam_gen.constellation6[4],
    maxShades: skillParam_gen.constellation6[5],
    critDuration: skillParam_gen.constellation6[6],
  },
} as const

export const a1ReactionsArr = range(1, dm.passive1.maxStacks)
export const [condA1ReactionsPath, condA1Reactions] = cond(key, 'a1Reactions')
const a1AtkRatio = threshold(
  input.constellation,
  2,
  percent(dm.constellation2.atkRatio),
  percent(dm.passive1.atkRatio)
)
const a1MaxDmgInc = threshold(
  input.constellation,
  2,
  dm.constellation2.maxDmgInc,
  dm.passive1.maxDmgInc
)
export const a1Reactions_normal_dmgInc = greaterEq(
  input.asc,
  1,
  min(
    a1MaxDmgInc,
    lookup(
      condA1Reactions,
      objKeyMap(a1ReactionsArr, (stack) =>
        prod(a1AtkRatio, input.total.atk, stack)
      ),
      naught
    )
  ),
  { path: 'normal_dmgInc' }
)
export const a1Reactions_burst_dmgInc = { ...a1Reactions_normal_dmgInc }

export const a4BondChangesArr = range(1, dm.passive2.maxStacks)
export const [condA4BondChangesPath, condA4BondChanges] = cond(
  key,
  'a4BondChanges'
)
export const a4BondChanges_critRate_ = infoMut(
  greaterEq(
    input.asc,
    4,
    lookup(
      condA4BondChanges,
      objKeyMap(a4BondChangesArr, (stack) =>
        percent(stack * dm.passive2.critRate_)
      ),
      naught
    )
  ),
  { path: 'critRate_' }
)

export const c4BondPercentArr = range(
  10,
  dm.constellation4.max_burst_dmg_ / dm.constellation4.burst_dmg_,
  5
)
export const [condC4BondPercentPath, condC4BondPercent] = cond(
  key,
  'c4BondPercent'
)
const c4BondPercentValue = lookup(
  condC4BondPercent,
  objKeyMap(c4BondPercentArr, (per) => constant(per)),
  naught
)
export const c4_burst_dmg_ = greaterEq(
  input.constellation,
  4,
  prod(percent(dm.constellation4.burst_dmg_), c4BondPercentValue)
)

export const [condC6AfterSkillPath, condC6AfterSkill] = cond(
  key,
  'c6AfterSkill'
)
export const c6AfterSkill_critRate_ = infoMut(
  greaterEq(
    input.constellation,
    6,
    equal(condC6AfterSkill, 'on', dm.constellation6.critRate_)
  ),
  { path: 'critRate_' }
)
export const c6AfterSkill_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(condC6AfterSkill, 'on', dm.constellation6.critDMG_)
)

const electroNormalHit = {
  hit: { ele: constant('electro') },
  premod: { normal_dmgInc: a1Reactions_normal_dmgInc },
}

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
    normalDmg: dmgNode(
      'atk',
      dm.skill.normalDmg,
      'normal',
      electroNormalHit,
      undefined,
      'skill'
    ),
    piercingDmg: dmgNode(
      'atk',
      dm.skill.piercingDmg,
      'normal',
      electroNormalHit,
      undefined,
      'skill'
    ),
    thrust1Dmg: dmgNode(
      'atk',
      dm.skill.thrust1Dmg,
      'normal',
      electroNormalHit,
      undefined,
      'skill'
    ),
    thrust2Dmg: dmgNode(
      'atk',
      dm.skill.thrust2Dmg,
      'normal',
      electroNormalHit,
      undefined,
      'skill'
    ),
    thrust3Dmg: dmgNode(
      'atk',
      dm.skill.thrust3Dmg,
      'normal',
      electroNormalHit,
      undefined,
      'skill'
    ),
    bladeDmg: dmgNode('atk', dm.skill.bladeDmg, 'skill', {
      hit: { reaction: constant('') },
    }),
  },
  burst: {
    skillDmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
  },
  passive1: {
    a1Reactions_normal_dmgInc,
    a1Reactions_burst_dmgInc,
  },
  constellation1: {
    dmg: greaterEq(
      input.constellation,
      1,
      customDmgNode(
        prod(percent(dm.constellation1.dmg), input.total.atk),
        'normal',
        electroNormalHit
      )
    ),
  },
  constellation6: {
    dmg: greaterEq(
      input.constellation,
      6,
      customDmgNode(
        prod(percent(dm.constellation6.dmg), input.total.atk),
        'normal',
        electroNormalHit
      )
    ),
  },
}
export const skillC3 = greaterEq(input.constellation, 3, 3)
export const burstC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC3,
    burstBoost: burstC5,
    burst_dmgInc: a1Reactions_burst_dmgInc,
    critRate_: sum(a4BondChanges_critRate_, c6AfterSkill_critRate_),
    burst_dmg_: c4_burst_dmg_,
    critDMG_: c6AfterSkill_critDMG_,
  },
})
infoMut(dmgFormulas.skill.thrust3Dmg, { multi: 3 })
infoMut(dmgFormulas.burst.skillDmg, { multi: 5 })
infoMut(dmgFormulas.constellation1.dmg, { multi: dm.constellation1.multi })
