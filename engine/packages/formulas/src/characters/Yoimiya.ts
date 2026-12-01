import { range } from '@genshin-optimizer/common/util'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  compareEq,
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  one,
  percent,
  prod,
  subscript,
  sum,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { charNames, st } from '../names'
import { cond } from '../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Yoimiya' satisfies CharacterKey
const elementKey = 'pyro' satisfies ElementKey

const skillParam_gen = allStats.char.skillParam[key]
const ct = charNames(key)

export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[0], //x2
      skillParam_gen.auto[1],
      skillParam_gen.auto[2],
      skillParam_gen.auto[3], //x2
      skillParam_gen.auto[4],
    ],
  },
  charged: {
    hit: skillParam_gen.auto[5],
    full: skillParam_gen.auto[6],
    kindling: skillParam_gen.auto[7],
  },
  plunging: {
    dmg: skillParam_gen.auto[8],
    low: skillParam_gen.auto[9],
    high: skillParam_gen.auto[10],
  },
  skill: {
    dmg_: skillParam_gen.skill[3],
    duration: skillParam_gen.skill[1][0],
    cd: skillParam_gen.skill[2][0],
  },
  burst: {
    dmg: skillParam_gen.burst[0],
    exp: skillParam_gen.burst[1],
    duration: skillParam_gen.burst[3][0],
    cd: skillParam_gen.burst[4][0],
    cost: skillParam_gen.burst[5][0],
  },
  passive1: {
    pyro_dmg_: skillParam_gen.passive1[0][0],
    duration: skillParam_gen.passive1[1][0],
    maxStacks: 10,
  },
  passive2: {
    fixed_atk_: skillParam_gen.passive2[0][0],
    var_atk_: skillParam_gen.passive2[1][0],
    duration: skillParam_gen.passive2[2][0],
  },
  constellation1: {
    burst_durationInc: skillParam_gen.constellation1[0],
    atk_: skillParam_gen.constellation1[1],
    duration: skillParam_gen.constellation1[2],
  },
  constellation2: {
    pyro_dmg_: skillParam_gen.constellation2[0],
    duration: skillParam_gen.constellation2[1],
  },
  constellation3: {},
  constellation4: {
    cdRed: skillParam_gen.constellation4[0],
  },
  constellation5: {},
  constellation6: {
    chance: skillParam_gen.constellation6[0],
    dmg_: skillParam_gen.constellation6[1],
  },
}

export const [condSkillPath, condSkill] = cond(key, 'skill')
export const [condBurstPath, condBurst] = cond(key, 'burst')
export const [condA1Path, condA1] = cond(key, 'a1')
export const [condC1Path, condC1] = cond(key, 'c1')
export const [condC2Path, condC2] = cond(key, 'c2')
export const const3TalentInc = greaterEq(input.constellation, 3, 3)
export const const5TalentInc = greaterEq(input.constellation, 5, 3)
export const normal_dmgMult = compareEq(
  condSkill,
  'skill',
  infoMut(subscript(input.total.skillIndex, dm.skill.dmg_), {
    name: st('dmgMult.normal'),
    unit: '%',
  }),
  one
)
const a1Stacks = lookup(
  condA1,
  Object.fromEntries(
    range(1, dm.passive1.maxStacks).map((i) => [i, constant(i)])
  ),
  0
)
// The rotation simulator's timeline: A1's stacks last their 3 s past Niwabi Fire-Dance, and A4
// counts the stacks she had when the burst was used (its own condition)
const [, condTimeline] = cond(key, 'timeline')
const [, condA4Stacks] = cond(key, 'a4Stacks')
const a4Stacks = sum(
  equal(
    condTimeline,
    'on',
    lookup(
      condA4Stacks,
      Object.fromEntries(
        range(1, dm.passive1.maxStacks).map((i) => [i, constant(i)])
      ),
      0
    )
  ),
  unequal(condTimeline, 'on', a1Stacks)
)
const a1Pyro_dmg_ = prod(percent(dm.passive1.pyro_dmg_), a1Stacks)
export const pyro_dmg_ = greaterEq(
  input.asc,
  1,
  infoMut(
    sum(
      equal(condTimeline, 'on', a1Pyro_dmg_),
      unequal(condTimeline, 'on', equal(condSkill, 'skill', a1Pyro_dmg_))
    ),
    { path: 'pyro_dmg_' }
  )
)
export const atk_disp = greaterEq(
  input.asc,
  4,
  equal(
    condBurst,
    'on',
    sum(
      percent(dm.passive2.fixed_atk_),
      prod(percent(dm.passive2.var_atk_), a4Stacks)
    ),
    { path: 'atk_', isTeamBuff: true }
  )
)
// A4: the other party members (not Yoimiya)
const atk_ = unequal(target.charKey, key, atk_disp, {
  path: 'atk_',
  isTeamBuff: true,
})
const c1atk_ = greaterEq(
  input.constellation,
  1,
  equal(condC1, 'c1', percent(dm.constellation1.atk_))
)
export const c2pyro_dmg_ = greaterEq(
  input.constellation,
  2,
  equal(condC2, 'c2', percent(dm.constellation2.pyro_dmg_), {
    path: 'pyro_dmg_',
  })
)

const normalEntries = dm.normal.hitArr.map((arr, i) => [
  i,
  dmgNode(
    'atk',
    arr,
    'normal',
    { hit: { ele: compareEq(condSkill, 'skill', elementKey, 'physical') } },
    normal_dmgMult
  ),
])

// Yoimiya C6 will only trigger per NA action. For multi-hits, it will combine the MVs
// https://keqingmains.com/yoimiya/#Constellations
const kindlingArrs = dm.normal.hitArr.map((arr, i) =>
  i === 0 || i === 3 ? arr.map((val) => val * 2) : arr
)
const kindlingEntries = kindlingArrs.map((arr, i) => [
  i,
  greaterEq(
    input.constellation,
    6,
    equal(
      condSkill,
      'skill',
      customDmgNode(
        prod(
          subscript(input.total.autoIndex, arr, { unit: '%' }),
          infoMut(constant(dm.constellation6.dmg_), {
            name: ct.ch('c6Key_'),
            unit: '%',
          }),
          input.total.atk,
          normal_dmgMult
        ),
        'normal',
        {
          hit: {
            ele: compareEq(condSkill, 'skill', elementKey, 'physical'),
          },
        }
      )
    )
  ),
])

export const dmgFormulas = {
  normal: Object.fromEntries(normalEntries),
  charged: {
    hit: dmgNode('atk', dm.charged.hit, 'charged'),
    full: dmgNode('atk', dm.charged.full, 'charged', {
      hit: { ele: constant(elementKey) },
    }),
    kindling: dmgNode('atk', dm.charged.kindling, 'charged', {
      hit: { ele: constant(elementKey) },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {},
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst', {
      hit: { ele: constant(elementKey) },
    }),
    exp: dmgNode('atk', dm.burst.exp, 'burst', {
      hit: { ele: constant(elementKey) },
    }),
  },
  constellation6: Object.fromEntries(kindlingEntries),
}

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  teamBuff: {
    premod: {
      atk_,
    },
  },
  premod: {
    skillBoost: const3TalentInc,
    burstBoost: const5TalentInc,
    atk_: c1atk_,
    pyro_dmg_: sum(pyro_dmg_, c2pyro_dmg_),
  },
})
