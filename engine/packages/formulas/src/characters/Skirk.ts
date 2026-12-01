import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { allElementKeys, type CharacterKey } from '@genshin-optimizer/gi/consts'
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
  subscript,
  sum,
  tally,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Skirk' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = -1,
  s = -1,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[++a], // 1
      skillParam_gen.auto[++a], // 2
      skillParam_gen.auto[(a += 2)], // 3x2
      skillParam_gen.auto[++a], // 4
      skillParam_gen.auto[++a], // 5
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
      skillParam_gen.skill[++s], // 1
      skillParam_gen.skill[++s], // 2
      skillParam_gen.skill[(s += 2)], // 3x2
      skillParam_gen.skill[(s += 2)], // 4x2
      skillParam_gen.skill[++s], // 5
    ],
    charged: {
      dmg: skillParam_gen.skill[++s], // x3
      stam: skillParam_gen.skill[++s][0],
    },
    plunging: {
      dmg: skillParam_gen.skill[++s],
      low: skillParam_gen.skill[++s],
      high: skillParam_gen.skill[++s],
    },
    duration: skillParam_gen.skill[++s][0],
    maxSerpent: skillParam_gen.skill[++s][0],
    cd: skillParam_gen.skill[++s][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    finalDmg: skillParam_gen.burst[b++],
    serpentBonus: skillParam_gen.burst[b++],
    maxSerpentFactor: 12,
    void_dmg_: [
      skillParam_gen.burst[b++],
      skillParam_gen.burst[b++],
      skillParam_gen.burst[b++],
      skillParam_gen.burst[b++],
    ],
    cd: skillParam_gen.burst[b++][0],
    maxTriggers: 10,
    triggerCd: 0.1,
  },
  passive1: {
    serpentGain: skillParam_gen.passive1[0][0],
  },
  passive2: {
    duration: skillParam_gen.passive2[0][0],
    normal_mult_: [
      skillParam_gen.passive2[1][0],
      skillParam_gen.passive2[2][0],
      skillParam_gen.passive2[3][0],
    ],
    burst_mult_: [
      skillParam_gen.passive2[4][0],
      skillParam_gen.passive2[5][0],
      skillParam_gen.passive2[6][0],
    ],
  },
  constellation1: {
    dmg: skillParam_gen.constellation1[0],
  },
  constellation2: {
    addlSerpentFactor: skillParam_gen.constellation2[0],
    duration: skillParam_gen.constellation2[1],
    atk_: skillParam_gen.constellation2[2],
  },
  constellation4: {
    atk_: [
      skillParam_gen.constellation4[0],
      skillParam_gen.constellation4[1],
      skillParam_gen.constellation4[2],
    ],
  },
  constellation6: {
    duration: skillParam_gen.constellation6[0],
    burstDmg: skillParam_gen.constellation6[1],
    normalDmg: skillParam_gen.constellation6[2],
    dmgDecrease: skillParam_gen.constellation6[3],
    chargedDmg: skillParam_gen.constellation6[4],
  },
} as const

export const [condBurstSerpentOverPath, condBurstSerpentOver] = cond(
  key,
  'burstSerpentOver'
)
const burstSerpentOverArr = range(
  1,
  dm.burst.maxSerpentFactor + dm.constellation2.addlSerpentFactor
)
export const burstSerpentOver = lookup(
  condBurstSerpentOver,
  objKeyMap(burstSerpentOverArr, (s) =>
    s > dm.burst.maxSerpentFactor
      ? greaterEq(input.constellation, 2, s)
      : constant(s)
  ),
  naught
)

export const [condBurstVoidAbsorbPath, condBurstVoidAbsorb] = cond(
  key,
  'burstVoidAbsorb'
)
export const burstVoidAbsorb_normal_dmg_ = lookup(
  condBurstVoidAbsorb,
  Object.fromEntries(
    dm.burst.void_dmg_.map((s, i) => [i, subscript(input.total.burstIndex, s)])
  ),
  naught
)

export const [condA4DeathStacksPath, condA4DeathStacks] = cond(
  key,
  'a4DeathStacks'
)
export const a4DeathStacksArr = range(1, dm.passive2.normal_mult_.length)
export const a4DeathStacks_skillNormal_mult_ = threshold(
  input.asc,
  4,
  lookup(
    condA4DeathStacks,
    objKeyMap(a4DeathStacksArr, (s) =>
      percent(1 + dm.passive2.normal_mult_[s - 1])
    ),
    one
  ),
  one
)
export const a4DeathStacks_burst_mult_ = threshold(
  input.asc,
  4,
  lookup(
    condA4DeathStacks,
    objKeyMap(a4DeathStacksArr, (s) =>
      percent(1 + dm.passive2.burst_mult_[s - 1])
    ),
    one
  ),
  one
)

const burstSerpentOver_burst_dmgInc = infoMut(
  prod(
    burstSerpentOver,
    subscript(input.total.burstIndex, dm.burst.serpentBonus, { unit: '%' }),
    a4DeathStacks_burst_mult_,
    input.total.atk
  ),
  { path: 'burst_dmgInc' }
)

export const a0SkillBoost = greaterEq(
  tally.cryo,
  1,
  greaterEq(
    tally.hydro,
    1,
    equal(
      sum(tally.cryo, tally.hydro),
      sum(...allElementKeys.map((k) => tally[k])),
      1
    )
  )
)

export const [condC2AfterBurstPath, condC2AfterBurst] = cond(
  key,
  'c2AfterBurst'
)
export const c2_atk_ = greaterEq(
  input.constellation,
  2,
  equal(condC2AfterBurst, 'on', dm.constellation2.atk_),
  { path: 'atk_' }
)
export const c2_inverted_atk_ = infoMut(prod(c2_atk_, -1), { path: 'atk_' })
const c2_inverted_atk_data = { premod: { atk_: c2_inverted_atk_ } }
const burstData = {
  premod: {
    atk_: c2_inverted_atk_,
    burst_dmgInc: burstSerpentOver_burst_dmgInc,
  },
}

export const c4DeathStacks_atk_ = greaterEq(
  input.constellation,
  4,
  greaterEq(
    input.asc,
    4,
    lookup(
      condA4DeathStacks,
      objKeyMap(a4DeathStacksArr, (s) =>
        percent(dm.constellation4.atk_[s - 1])
      ),
      naught
    )
  ),
  { path: 'atk_' }
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [
      i,
      dmgNode('atk', arr, 'normal', c2_inverted_atk_data),
    ])
  ),
  charged: {
    dmg: dmgNode('atk', dm.charged.dmg, 'charged', c2_inverted_atk_data),
  },
  plunging: plungingDmgNodes('atk', dm.plunging, c2_inverted_atk_data),
  skill: {
    ...(Object.fromEntries(
      dm.skill.hitArr.map((arr, i) => [
        i,
        dmgNode(
          'atk',
          arr,
          'normal',
          hitEle.cryo,
          a4DeathStacks_skillNormal_mult_,
          'skill'
        ),
      ])
    ) as Record<0 | 1 | 2 | 3 | 4, NumNode>),
    chargedDmg: dmgNode(
      'atk',
      dm.skill.charged.dmg,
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
  },
  burst: {
    skillDmg: dmgNode(
      'atk',
      dm.burst.skillDmg,
      'burst',
      burstData,
      a4DeathStacks_burst_mult_
    ),
    finalDmg: dmgNode(
      'atk',
      dm.burst.finalDmg,
      'burst',
      burstData,
      a4DeathStacks_burst_mult_
    ),
  },
  constellation1: {
    dmg: greaterEq(
      input.constellation,
      1,
      greaterEq(
        input.asc,
        1,
        customDmgNode(
          prod(percent(dm.constellation1.dmg), input.total.atk),
          'charged',
          hitEle.cryo
        )
      )
    ),
  },
  constellation6: {
    burstDmg: greaterEq(
      input.constellation,
      6,
      greaterEq(
        input.asc,
        1,
        customDmgNode(
          prod(
            percent(dm.constellation6.burstDmg),
            input.total.atk,
            a4DeathStacks_burst_mult_
          ),
          'burst',
          {
            ...hitEle.cryo,
            ...c2_inverted_atk_data,
          }
        )
      )
    ),
    normalDmg: greaterEq(
      input.constellation,
      6,
      greaterEq(
        input.asc,
        1,
        customDmgNode(
          prod(
            percent(dm.constellation6.normalDmg),
            input.total.atk,
            a4DeathStacks_skillNormal_mult_
          ),
          'normal',
          hitEle.cryo
        )
      )
    ),
    chargedDmg: greaterEq(
      input.constellation,
      6,
      greaterEq(
        input.asc,
        1,
        customDmgNode(
          prod(percent(dm.constellation6.chargedDmg), input.total.atk),
          'charged',
          hitEle.cryo
        )
      )
    ),
  },
}
export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: skillC5,
    burstBoost: burstC3,
    normal_dmg_: burstVoidAbsorb_normal_dmg_,
    atk_: sum(c2_atk_, c4DeathStacks_atk_),
  },
  teamBuff: {
    premod: {
      skillBoost: a0SkillBoost,
    },
  },
})
infoMut(dmgFormulas.charged.dmg, { multi: 2 })
infoMut(dmgFormulas.skill.chargedDmg, { multi: 3 })
infoMut(dmgFormulas.burst.skillDmg, { multi: 5 })
infoMut(dmgFormulas.constellation6.normalDmg, { multi: 3 })
infoMut(dmgFormulas.constellation6.chargedDmg, { multi: 3 })
